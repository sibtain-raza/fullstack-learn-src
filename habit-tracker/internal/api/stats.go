package api

import "net/http"

func (s *server) stats(w http.ResponseWriter, r *http.Request) {
	writeError(w, http.StatusNotImplemented, "todo")
}
func (s *server) export(w http.ResponseWriter, r *http.Request) {
	writeError(w, http.StatusNotImplemented, "todo")
}
func (s *server) importData(w http.ResponseWriter, r *http.Request) {
	writeError(w, http.StatusNotImplemented, "todo")
}
