package api

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"habittracker/internal/store"
)

const testPassword = "correct horse"

type env struct {
	t      *testing.T
	h      http.Handler
	now    time.Time
	cookie *http.Cookie
	store  *store.Store
}

func newEnv(t *testing.T) *env {
	t.Helper()
	s, err := store.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })
	e := &env{t: t, store: s, now: time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)}
	e.h = New(s, Config{Password: testPassword, Secret: "0123456789abcdef0123456789abcdef", Now: func() time.Time { return e.now }})
	return e
}

// do sends a request with the session cookie (if any). body may be nil, a string, or a value to encode as JSON.
func (e *env) do(method, path string, body any) *httptest.ResponseRecorder {
	e.t.Helper()
	var buf bytes.Buffer
	switch b := body.(type) {
	case nil:
	case string:
		buf.WriteString(b)
	default:
		json.NewEncoder(&buf).Encode(b)
	}
	req := httptest.NewRequest(method, path, &buf)
	req.Header.Set("Content-Type", "application/json")
	if e.cookie != nil {
		req.AddCookie(e.cookie)
	}
	rec := httptest.NewRecorder()
	e.h.ServeHTTP(rec, req)
	return rec
}

func (e *env) login() *env {
	e.t.Helper()
	rec := e.do("POST", "/api/login", map[string]string{"password": testPassword})
	if rec.Code != http.StatusNoContent {
		e.t.Fatalf("login: %d %s", rec.Code, rec.Body)
	}
	for _, c := range rec.Result().Cookies() {
		if c.Name == "ht_session" {
			e.cookie = c
		}
	}
	if e.cookie == nil {
		e.t.Fatal("login set no ht_session cookie")
	}
	return e
}

func decode[T any](t *testing.T, rec *httptest.ResponseRecorder) T {
	t.Helper()
	var v T
	if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil {
		t.Fatalf("decode %q: %v", rec.Body, err)
	}
	return v
}

func expectError(t *testing.T, rec *httptest.ResponseRecorder, code int) {
	t.Helper()
	if rec.Code != code {
		t.Fatalf("status %d, want %d: %s", rec.Code, code, rec.Body)
	}
	if body := decode[map[string]string](t, rec); body["error"] == "" {
		t.Fatalf("no error message in %s", rec.Body)
	}
}
