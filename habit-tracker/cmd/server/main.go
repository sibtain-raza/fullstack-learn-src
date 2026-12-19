// Command server runs the habit tracker: the JSON API and the web app on one port.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"habittracker/internal/api"
	"habittracker/internal/store"
	"habittracker/web"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "habit-tracker:", err)
		os.Exit(1)
	}
}

func run() error {
	addr := flag.String("addr", ":8080", "address to listen on")
	dbPath := flag.String("db", "habits.db", "path to the SQLite database file")
	flag.Parse()

	password, secret := os.Getenv("HABIT_PASSWORD"), os.Getenv("HABIT_SECRET")
	if password == "" {
		return errors.New("set HABIT_PASSWORD to the password you will log in with")
	}
	if len(secret) < 32 {
		return errors.New("set HABIT_SECRET to at least 32 random characters, e.g. HABIT_SECRET=$(openssl rand -hex 32)")
	}

	s, err := store.Open(*dbPath)
	if err != nil {
		return fmt.Errorf("open %s: %w", *dbPath, err)
	}
	defer s.Close()

	if !web.Built() {
		slog.Warn("the web app is not built into this binary; run `make build` (serving the API only)")
	}
	srv := &http.Server{
		Addr:              *addr,
		Handler:           api.New(s, api.Config{Password: password, Secret: secret, Static: web.Dist()}),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       2 * time.Minute,
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	errc := make(chan error, 1)
	go func() {
		slog.Info("listening", "addr", *addr, "db", *dbPath)
		errc <- srv.ListenAndServe()
	}()
	select {
	case err := <-errc:
		return err
	case <-ctx.Done():
	}
	shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return srv.Shutdown(shutdown)
}
