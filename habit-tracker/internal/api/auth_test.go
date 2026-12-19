package api

import (
	"net/http"
	"testing"
	"time"
)

func TestLoginWrongPassword401(t *testing.T) {
	e := newEnv(t)
	expectError(t, e.do("POST", "/api/login", map[string]string{"password": "nope"}), http.StatusUnauthorized)
}

func TestLoginSetsCookie(t *testing.T) {
	e := newEnv(t).login()
	c := e.cookie
	if !c.HttpOnly || c.SameSite != http.SameSiteLaxMode || c.Path != "/" || c.MaxAge != 30*24*3600 {
		t.Errorf("cookie attributes: %+v", c)
	}
	if rec := e.do("GET", "/api/session", nil); rec.Code != http.StatusNoContent {
		t.Fatalf("session: %d", rec.Code)
	}
}

func TestTamperedCookie401(t *testing.T) {
	e := newEnv(t).login()
	e.cookie.Value = "9" + e.cookie.Value[1:]
	expectError(t, e.do("GET", "/api/session", nil), http.StatusUnauthorized)
	e.cookie.Value = "garbage"
	expectError(t, e.do("GET", "/api/session", nil), http.StatusUnauthorized)
}

func TestExpiredCookie401(t *testing.T) {
	e := newEnv(t).login()
	e.now = e.now.Add(31 * 24 * time.Hour)
	expectError(t, e.do("GET", "/api/session", nil), http.StatusUnauthorized)
}

func TestLogoutClearsCookie(t *testing.T) {
	e := newEnv(t).login()
	rec := e.do("POST", "/api/logout", nil)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("logout: %d", rec.Code)
	}
	cs := rec.Result().Cookies()
	if len(cs) != 1 || cs[0].MaxAge >= 0 {
		t.Fatalf("logout did not clear the cookie: %+v", cs)
	}
}

func TestLoginRateLimit(t *testing.T) {
	e := newEnv(t)
	for i := 0; i < 5; i++ {
		expectError(t, e.do("POST", "/api/login", map[string]string{"password": "nope"}), http.StatusUnauthorized)
	}
	expectError(t, e.do("POST", "/api/login", map[string]string{"password": testPassword}), http.StatusTooManyRequests)
	e.now = e.now.Add(61 * time.Second)
	e.login()
}

func TestProtectedRouteWithoutCookie401(t *testing.T) {
	e := newEnv(t)
	for _, path := range []string{"/api/session", "/api/habits", "/api/today?date=2026-12-19"} {
		expectError(t, e.do("GET", path, nil), http.StatusUnauthorized)
	}
	expectError(t, e.do("POST", "/api/habits", map[string]string{}), http.StatusUnauthorized)
}
