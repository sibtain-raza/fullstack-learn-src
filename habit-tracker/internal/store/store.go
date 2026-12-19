// Package store keeps habits and entries in a SQLite file.
package store

import (
	"context"
	"database/sql"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"sort"
	"strconv"
	"strings"

	_ "modernc.org/sqlite"

	"habittracker/internal/habit"
)

// ErrNotFound is returned when a habit id does not exist.
var ErrNotFound = errors.New("not found")

//go:embed migrations/*.sql
var migrations embed.FS

// Store is safe for concurrent use. It holds one connection: SQLite has a single writer anyway,
// and one connection keeps ":memory:" databases whole.
type Store struct{ db *sql.DB }

// Open opens (or creates) the database at path and brings its schema up to date.
func Open(path string) (*Store, error) {
	dsn := path + "?_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)"
	if path != ":memory:" {
		dsn = "file:" + dsn + "&_pragma=journal_mode(WAL)"
	}
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	s := &Store{db}
	if err := s.migrate(); err != nil {
		db.Close()
		return nil, fmt.Errorf("migrate: %w", err)
	}
	return s, nil
}

func (s *Store) Close() error { return s.db.Close() }

func (s *Store) migrate() error {
	if _, err := s.db.Exec(`CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)`); err != nil {
		return err
	}
	var current int
	if err := s.db.QueryRow(`SELECT COALESCE(MAX(version), 0) FROM schema_version`).Scan(&current); err != nil {
		return err
	}
	names, err := fs.Glob(migrations, "migrations/*.sql")
	if err != nil {
		return err
	}
	sort.Strings(names)
	for _, name := range names {
		base := strings.TrimPrefix(name, "migrations/")
		version, err := strconv.Atoi(strings.SplitN(base, "_", 2)[0])
		if err != nil {
			return fmt.Errorf("migration %s: bad name", name)
		}
		if version <= current {
			continue
		}
		body, err := migrations.ReadFile(name)
		if err != nil {
			return err
		}
		tx, err := s.db.Begin()
		if err != nil {
			return err
		}
		if _, err := tx.Exec(string(body)); err != nil {
			tx.Rollback()
			return fmt.Errorf("%s: %w", name, err)
		}
		if _, err := tx.Exec(`INSERT INTO schema_version (version) VALUES (?)`, version); err != nil {
			tx.Rollback()
			return err
		}
		if err := tx.Commit(); err != nil {
			return err
		}
	}
	return nil
}

const habitCols = `id, name, emoji, color, kind, target, unit, schedule_json, start_date, archived, position`

type scanner interface{ Scan(...any) error }

func scanHabit(r scanner) (habit.Habit, error) {
	var h habit.Habit
	var sched string
	if err := r.Scan(&h.ID, &h.Name, &h.Emoji, &h.Color, &h.Kind, &h.Target, &h.Unit, &sched, &h.StartDate, &h.Archived, &h.Position); err != nil {
		return h, err
	}
	return h, json.Unmarshal([]byte(sched), &h.Schedule)
}

func scheduleJSON(h habit.Habit) string {
	b, _ := json.Marshal(h.Schedule) // a struct of strings and ints cannot fail to marshal
	return string(b)
}

// ListHabits returns habits in display order.
func (s *Store) ListHabits(ctx context.Context, includeArchived bool) ([]habit.Habit, error) {
	q := `SELECT ` + habitCols + ` FROM habits`
	if !includeArchived {
		q += ` WHERE archived = 0`
	}
	rows, err := s.db.QueryContext(ctx, q+` ORDER BY position, id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []habit.Habit{}
	for rows.Next() {
		h, err := scanHabit(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, h)
	}
	return out, rows.Err()
}

func (s *Store) GetHabit(ctx context.Context, id int64) (habit.Habit, error) {
	h, err := scanHabit(s.db.QueryRowContext(ctx, `SELECT `+habitCols+` FROM habits WHERE id = ?`, id))
	if errors.Is(err, sql.ErrNoRows) {
		return h, ErrNotFound
	}
	return h, err
}

// CreateHabit stores a new habit at the end of the list and returns it with its ID and position.
func (s *Store) CreateHabit(ctx context.Context, h habit.Habit) (habit.Habit, error) {
	err := s.db.QueryRowContext(ctx, `
		INSERT INTO habits (name, emoji, color, kind, target, unit, schedule_json, start_date, archived, position)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(position), -1) + 1 FROM habits))
		RETURNING id, position`,
		h.Name, h.Emoji, h.Color, h.Kind, h.Target, h.Unit, scheduleJSON(h), h.StartDate, h.Archived,
	).Scan(&h.ID, &h.Position)
	return h, err
}

// UpdateHabit saves every field except the position, which only Reorder changes.
func (s *Store) UpdateHabit(ctx context.Context, h habit.Habit) error {
	res, err := s.db.ExecContext(ctx, `
		UPDATE habits SET name = ?, emoji = ?, color = ?, kind = ?, target = ?, unit = ?, schedule_json = ?,
		start_date = ?, archived = ? WHERE id = ?`,
		h.Name, h.Emoji, h.Color, h.Kind, h.Target, h.Unit, scheduleJSON(h), h.StartDate, h.Archived, h.ID)
	return mustAffect(res, err)
}

// DeleteHabit removes a habit and all its entries.
func (s *Store) DeleteHabit(ctx context.Context, id int64) error {
	return mustAffect(s.db.ExecContext(ctx, `DELETE FROM habits WHERE id = ?`, id))
}

func mustAffect(res sql.Result, err error) error {
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil {
		return err
	} else if n == 0 {
		return ErrNotFound
	}
	return nil
}

// Reorder sets each listed habit's position to its index in ids.
func (s *Store) Reorder(ctx context.Context, ids []int64) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for i, id := range ids {
		if _, err := tx.ExecContext(ctx, `UPDATE habits SET position = ? WHERE id = ?`, i, id); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// PutEntry saves the day's value and note. A value of 0 with no note removes the entry.
func (s *Store) PutEntry(ctx context.Context, e habit.Entry) error {
	if _, err := s.GetHabit(ctx, e.HabitID); err != nil {
		return err
	}
	if e.Value == 0 && e.Note == "" {
		_, err := s.db.ExecContext(ctx, `DELETE FROM entries WHERE habit_id = ? AND date = ?`, e.HabitID, e.Date)
		return err
	}
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO entries (habit_id, date, value, note) VALUES (?, ?, ?, ?)
		ON CONFLICT (habit_id, date) DO UPDATE SET value = excluded.value, note = excluded.note`,
		e.HabitID, e.Date, e.Value, e.Note)
	return err
}

func (s *Store) queryEntries(ctx context.Context, q string, args ...any) ([]habit.Entry, error) {
	rows, err := s.db.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []habit.Entry{}
	for rows.Next() {
		var e habit.Entry
		if err := rows.Scan(&e.HabitID, &e.Date, &e.Value, &e.Note); err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

// Entries returns one habit's entries from `from` to `to` inclusive, oldest first.
func (s *Store) Entries(ctx context.Context, habitID int64, from, to string) ([]habit.Entry, error) {
	return s.queryEntries(ctx, `SELECT habit_id, date, value, note FROM entries
		WHERE habit_id = ? AND date BETWEEN ? AND ? ORDER BY date`, habitID, from, to)
}

// EntriesOn returns every habit's entry for one day.
func (s *Store) EntriesOn(ctx context.Context, date string) ([]habit.Entry, error) {
	return s.queryEntries(ctx, `SELECT habit_id, date, value, note FROM entries WHERE date = ? ORDER BY habit_id`, date)
}

// Export returns all habits (archived included) and all entries.
func (s *Store) Export(ctx context.Context) ([]habit.Habit, []habit.Entry, error) {
	hs, err := s.ListHabits(ctx, true)
	if err != nil {
		return nil, nil, err
	}
	es, err := s.queryEntries(ctx, `SELECT habit_id, date, value, note FROM entries ORDER BY habit_id, date`)
	return hs, es, err
}

// Replace swaps all data for the given habits and entries in one transaction, keeping their IDs.
// On any error nothing changes.
func (s *Store) Replace(ctx context.Context, hs []habit.Habit, es []habit.Entry) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `DELETE FROM entries; DELETE FROM habits;`); err != nil {
		return err
	}
	for _, h := range hs {
		if _, err := tx.ExecContext(ctx, `INSERT INTO habits (`+habitCols+`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			h.ID, h.Name, h.Emoji, h.Color, h.Kind, h.Target, h.Unit, scheduleJSON(h), h.StartDate, h.Archived, h.Position); err != nil {
			return fmt.Errorf("habit %d: %w", h.ID, err)
		}
	}
	for _, e := range es {
		if _, err := tx.ExecContext(ctx, `INSERT INTO entries (habit_id, date, value, note) VALUES (?, ?, ?, ?)`,
			e.HabitID, e.Date, e.Value, e.Note); err != nil {
			return fmt.Errorf("entry %d/%s: %w", e.HabitID, e.Date, err)
		}
	}
	return tx.Commit()
}
