package api

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// Attempts still in flight must count against the limit, or parallel guesses bypass it.
func TestLimiterCountsAttemptsInFlight(t *testing.T) {
	l := newLimiter(5, time.Minute)
	now := time.Now()
	for i := 0; i < 5; i++ {
		if !l.reserve("1.2.3.4", now) {
			t.Fatalf("attempt %d refused", i+1)
		}
	}
	if l.reserve("1.2.3.4", now) {
		t.Fatal("6th concurrent attempt allowed")
	}
	l.refund("1.2.3.4", now)
	if !l.reserve("1.2.3.4", now) {
		t.Fatal("a refunded (successful) attempt still counted")
	}
	if !l.reserve("5.6.7.8", now) {
		t.Fatal("another IP was blocked")
	}
}

func TestSuccessfulLoginDoesNotCount(t *testing.T) {
	e := newEnv(t)
	for i := 0; i < 10; i++ {
		e.login()
	}
}

func TestMutationsRequireJSONContentType(t *testing.T) {
	e := newEnv(t).login()
	h := e.create(water())
	for _, c := range []struct{ method, path, body string }{
		{"POST", "/api/import", `{"version":1,"habits":[],"entries":[]}`},
		{"POST", "/api/habits", `{"name":"x"}`},
		{"PUT", fmt.Sprintf("/api/habits/%d/entries/2026-12-19", h.ID), `{"value":1}`},
		{"POST", "/api/login", `{"password":"` + testPassword + `"}`},
	} {
		req := httptest.NewRequest(c.method, c.path, strings.NewReader(c.body))
		req.Header.Set("Content-Type", "text/plain")
		req.AddCookie(e.cookie)
		rec := httptest.NewRecorder()
		e.h.ServeHTTP(rec, req)
		expectError(t, rec, http.StatusUnsupportedMediaType)
	}
	if list := e.do("GET", "/api/habits", nil); !strings.Contains(list.Body.String(), "Water") {
		t.Fatal("data changed by a rejected request")
	}
}

func TestCrossSiteMutationRejected(t *testing.T) {
	e := newEnv(t).login()
	for _, site := range []string{"cross-site", "same-site"} {
		req := httptest.NewRequest("POST", "/api/import", strings.NewReader(`{"version":1,"habits":[],"entries":[]}`))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Sec-Fetch-Site", site)
		req.AddCookie(e.cookie)
		rec := httptest.NewRecorder()
		e.h.ServeHTTP(rec, req)
		expectError(t, rec, http.StatusForbidden)
	}
	req := httptest.NewRequest("POST", "/api/logout", nil)
	req.Header.Set("Sec-Fetch-Site", "same-origin")
	rec := httptest.NewRecorder()
	e.h.ServeHTTP(rec, req)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("same-origin logout: %d", rec.Code)
	}
}

func TestImportLargerThanOneMiB(t *testing.T) {
	e := newEnv(t).login()
	var b strings.Builder
	b.WriteString(`{"version":1,"habits":[{"id":1,"name":"Steps","kind":"count","target":10000,"schedule":{"type":"daily"},"start_date":"1990-01-01"}],"entries":[`)
	d := time.Date(1990, 1, 1, 0, 0, 0, 0, time.UTC)
	for i := 0; i < 25000; i++ {
		if i > 0 {
			b.WriteByte(',')
		}
		fmt.Fprintf(&b, `{"habit_id":1,"date":"%s","value":9000,"note":"a short note here"}`, d.AddDate(0, 0, i).Format("2006-01-02"))
	}
	b.WriteString(`]}`)
	if b.Len() <= 1<<20 {
		t.Fatalf("test file only %d bytes", b.Len())
	}
	if rec := e.do("POST", "/api/import", b.String()); rec.Code != http.StatusNoContent {
		t.Fatalf("import of %d bytes: %d %s", b.Len(), rec.Code, rec.Body)
	}
}
