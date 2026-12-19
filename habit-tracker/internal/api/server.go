// Package api serves the tracker's JSON API and, optionally, the built web app.
package api

import (
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log/slog"
	"mime"
	"net/http"
	"path"
	"strings"
	"time"

	"habittracker/internal/store"
)

// Config holds what the server needs besides the store.
type Config struct {
	Password string
	Secret   string
	// Static is the built web app; nil serves only the API.
	Static fs.FS
	// Now is used only for cookie expiry and rate limiting, never to decide the user's day.
	Now func() time.Time
}

type server struct {
	store   *store.Store
	cfg     Config
	limiter *limiter
}

const (
	maxBody = 1 << 20
	// An export grows with history (about 55 bytes an entry), so imports get far more room.
	maxImport = 64 << 20
)

// New returns the HTTP handler for the whole app.
func New(s *store.Store, cfg Config) http.Handler {
	if cfg.Now == nil {
		cfg.Now = time.Now
	}
	srv := &server{store: s, cfg: cfg, limiter: newLimiter(5, time.Minute)}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/login", srv.login)
	mux.HandleFunc("POST /api/logout", srv.logout)
	mux.Handle("GET /api/session", srv.auth(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	})))
	protected := map[string]http.HandlerFunc{
		"GET /api/habits":                     srv.listHabits,
		"POST /api/habits":                    srv.createHabit,
		"PUT /api/habits/{id}":                srv.updateHabit,
		"DELETE /api/habits/{id}":             srv.deleteHabit,
		"POST /api/habits/reorder":            srv.reorder,
		"PUT /api/habits/{id}/entries/{date}": srv.putEntry,
		"GET /api/today":                      srv.today,
		"GET /api/habits/{id}/stats":          srv.stats,
		"GET /api/export":                     srv.export,
		"POST /api/import":                    srv.importData,
	}
	for pattern, h := range protected {
		mux.Handle(pattern, srv.auth(h))
	}
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeError(w, http.StatusNotFound, "no such endpoint")
	})
	if cfg.Static != nil {
		mux.Handle("/", spa(cfg.Static))
	}
	return guard(mux)
}

// guard stops cross-site request forgery. A browser sends Sec-Fetch-Site on every request; a
// mutation coming from any other origin, including another port on the same host, is refused.
// Requiring a JSON content type means a plain HTML form can never reach a handler.
func guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			if site := r.Header.Get("Sec-Fetch-Site"); site != "" && site != "same-origin" && site != "none" {
				writeError(w, http.StatusForbidden, "cross-site requests are not allowed")
				return
			}
			if r.ContentLength != 0 {
				if mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || mt != "application/json" {
					writeError(w, http.StatusUnsupportedMediaType, "send the body as application/json")
					return
				}
			}
		}
		next.ServeHTTP(w, r)
	})
}

// spa serves files from the build and falls back to index.html for app routes.
func spa(files fs.FS) http.Handler {
	fileServer := http.FileServerFS(files)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		if name == "" {
			name = "index.html"
		}
		if _, err := fs.Stat(files, name); err != nil {
			r = r.Clone(r.Context())
			r.URL.Path = "/"
		}
		if strings.HasPrefix(name, "assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		}
		fileServer.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

// fail maps store errors to responses; anything unexpected is logged and hidden as a 500.
func fail(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "habit not found")
		return
	}
	slog.Error("request failed", "method", r.Method, "path", r.URL.Path, "err", err)
	writeError(w, http.StatusInternalServerError, "something went wrong")
}

// readJSON decodes a body of at most limit bytes into v.
func readJSON(w http.ResponseWriter, r *http.Request, v any, limit int64) bool {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
	if err != nil {
		writeError(w, http.StatusBadRequest, "request body too large")
		return false
	}
	if err := json.Unmarshal(body, v); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON: "+err.Error())
		return false
	}
	return true
}
