// Package web holds the built web app so the server binary can serve it.
package web

import (
	"embed"
	"io/fs"
)

//go:embed all:dist
var dist embed.FS

// Dist is the contents of web/dist. Before `npm run build` it holds only a placeholder.
func Dist() fs.FS {
	sub, err := fs.Sub(dist, "dist")
	if err != nil {
		panic(err) // the embed directive guarantees the directory exists
	}
	return sub
}

// Built reports whether a real build (with index.html) is embedded.
func Built() bool {
	_, err := fs.Stat(Dist(), "index.html")
	return err == nil
}
