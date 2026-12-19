package api

import (
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	cookieName = "ht_session"
	sessionTTL = 30 * 24 * time.Hour
)

func (s *server) sign(payload string) string {
	mac := hmac.New(sha256.New, []byte(s.cfg.Secret))
	mac.Write([]byte(payload))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

// sessionValue is base64(expiry unix seconds) + "." + base64(HMAC(secret, expiry)).
func (s *server) sessionValue(expiry time.Time) string {
	exp := strconv.FormatInt(expiry.Unix(), 10)
	return base64.RawURLEncoding.EncodeToString([]byte(exp)) + "." + s.sign(exp)
}

func (s *server) validSession(value string) bool {
	encExp, sig, ok := strings.Cut(value, ".")
	if !ok {
		return false
	}
	raw, err := base64.RawURLEncoding.DecodeString(encExp)
	if err != nil {
		return false
	}
	if !hmac.Equal([]byte(sig), []byte(s.sign(string(raw)))) {
		return false
	}
	exp, err := strconv.ParseInt(string(raw), 10, 64)
	return err == nil && s.cfg.Now().Unix() < exp
}

func (s *server) auth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := r.Cookie(cookieName)
		if err != nil || !s.validSession(c.Value) {
			writeError(w, http.StatusUnauthorized, "please log in")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func isTLS(r *http.Request) bool {
	return r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https"
}

func (s *server) login(w http.ResponseWriter, r *http.Request) {
	ip, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		ip = r.RemoteAddr
	}
	now := s.cfg.Now()
	// Count the attempt before doing anything else, so parallel guesses cannot all slip in
	// before the first failure is recorded. A successful login gives its slot back.
	if !s.limiter.reserve(ip, now) {
		writeError(w, http.StatusTooManyRequests, "too many attempts, wait a minute")
		return
	}
	var body struct {
		Password string `json:"password"`
	}
	if !readJSON(w, r, &body, maxBody) {
		return
	}
	// Compare hashes so the comparison takes the same time whatever the lengths.
	got, want := sha256.Sum256([]byte(body.Password)), sha256.Sum256([]byte(s.cfg.Password))
	if subtle.ConstantTimeCompare(got[:], want[:]) != 1 {
		writeError(w, http.StatusUnauthorized, "wrong password")
		return
	}
	s.limiter.refund(ip, now)
	http.SetCookie(w, &http.Cookie{
		Name: cookieName, Value: s.sessionValue(now.Add(sessionTTL)), Path: "/",
		MaxAge: int(sessionTTL.Seconds()), HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: isTLS(r),
	})
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) logout(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: "", Path: "/", MaxAge: -1, HttpOnly: true,
		SameSite: http.SameSiteLaxMode, Secure: isTLS(r)})
	w.WriteHeader(http.StatusNoContent)
}

// limiter allows each IP address `max` unsuccessful login attempts within `window`.
type limiter struct {
	mu       sync.Mutex
	max      int
	window   time.Duration
	failures map[string][]time.Time
}

func newLimiter(max int, window time.Duration) *limiter {
	return &limiter{max: max, window: window, failures: map[string][]time.Time{}}
}

func (l *limiter) recent(ip string, now time.Time) []time.Time {
	kept := l.failures[ip][:0]
	for _, t := range l.failures[ip] {
		if now.Sub(t) < l.window {
			kept = append(kept, t)
		}
	}
	if len(kept) == 0 {
		delete(l.failures, ip)
		return nil
	}
	l.failures[ip] = kept
	return kept
}

// reserve records an attempt and reports whether it is allowed. Attempts that are still in flight
// count, which is what stops a burst of parallel guesses.
func (l *limiter) reserve(ip string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if len(l.recent(ip, now)) >= l.max {
		return false
	}
	l.failures[ip] = append(l.failures[ip], now)
	return true
}

// refund removes one attempt, for a login that succeeded.
func (l *limiter) refund(ip string, now time.Time) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if kept := l.recent(ip, now); len(kept) > 0 {
		l.failures[ip] = kept[:len(kept)-1]
	}
}
