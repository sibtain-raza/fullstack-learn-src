package api

import (
	"fmt"
	"net/http"
	"time"

	"habittracker/internal/habit"
)

type note struct {
	Date string `json:"date"`
	Note string `json:"note"`
}

type statsBody struct {
	CurrentStreak   int              `json:"current_streak"`
	BestStreak      int              `json:"best_streak"`
	Rate7           float64          `json:"rate_7"`
	Rate30          float64          `json:"rate_30"`
	Rate90          float64          `json:"rate_90"`
	Heatmap         []habit.HeatCell `json:"heatmap"`
	MissedByWeekday [7]int           `json:"missed_by_weekday"`
	Notes           []note           `json:"notes"`
}

func (s *server) stats(w http.ResponseWriter, r *http.Request) {
	id, ok := habitID(w, r)
	if !ok {
		return
	}
	date, ok := queryDate(w, r)
	if !ok {
		return
	}
	h, err := s.store.GetHabit(r.Context(), id)
	if err != nil {
		fail(w, r, err)
		return
	}
	values, es, err := history(r, s.store, h, date)
	if err != nil {
		fail(w, r, err)
		return
	}
	// date has been validated, so none of these can fail.
	var b statsBody
	b.CurrentStreak, _ = habit.CurrentStreak(h, values, date)
	b.BestStreak, _ = habit.BestStreak(h, values, date)
	b.Rate7, _ = habit.Rate(h, values, date, 7)
	b.Rate30, _ = habit.Rate(h, values, date, 30)
	b.Rate90, _ = habit.Rate(h, values, date, 90)
	b.Heatmap, _ = habit.Heatmap(h, values, date, 365)
	b.MissedByWeekday, _ = habit.MissedByWeekday(h, values, date, 90)
	b.Notes = []note{}
	for i := len(es) - 1; i >= 0 && len(b.Notes) < 20; i-- {
		if es[i].Note != "" {
			b.Notes = append(b.Notes, note{es[i].Date, es[i].Note})
		}
	}
	writeJSON(w, http.StatusOK, b)
}

const exportVersion = 1

type dump struct {
	Version    int           `json:"version"`
	ExportedAt string        `json:"exported_at,omitempty"`
	Habits     []habit.Habit `json:"habits"`
	Entries    []habit.Entry `json:"entries"`
}

func (s *server) export(w http.ResponseWriter, r *http.Request) {
	hs, es, err := s.store.Export(r.Context())
	if err != nil {
		fail(w, r, err)
		return
	}
	now := s.cfg.Now().UTC()
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="habits-%s.json"`, now.Format("2006-01-02")))
	writeJSON(w, http.StatusOK, dump{Version: exportVersion, ExportedAt: now.Format(time.RFC3339), Habits: hs, Entries: es})
}

// validateDump checks the whole file before anything is written, so a bad file changes nothing.
func validateDump(d dump) error {
	if d.Version != exportVersion {
		return fmt.Errorf("unsupported export version %d (expected %d)", d.Version, exportVersion)
	}
	ids := map[int64]bool{}
	for i, h := range d.Habits {
		if h.ID <= 0 {
			return fmt.Errorf("habit %d: id must be a positive number", i+1)
		}
		if ids[h.ID] {
			return fmt.Errorf("habit id %d appears twice", h.ID)
		}
		ids[h.ID] = true
		if err := h.Validate(); err != nil {
			return fmt.Errorf("habit %q: %w", h.Name, err)
		}
	}
	seen := map[string]bool{}
	for _, e := range d.Entries {
		if !ids[e.HabitID] {
			return fmt.Errorf("entry on %s refers to habit %d, which is not in the file", e.Date, e.HabitID)
		}
		if _, err := habit.ParseDate(e.Date); err != nil {
			return fmt.Errorf("entry for habit %d: %w", e.HabitID, err)
		}
		if msg := validEntry(e.Value, e.Note); msg != "" {
			return fmt.Errorf("entry for habit %d on %s: %s", e.HabitID, e.Date, msg)
		}
		key := fmt.Sprintf("%d/%s", e.HabitID, e.Date)
		if seen[key] {
			return fmt.Errorf("habit %d has two entries on %s", e.HabitID, e.Date)
		}
		seen[key] = true
	}
	return nil
}

func (s *server) importData(w http.ResponseWriter, r *http.Request) {
	var d dump
	if !readJSON(w, r, &d, maxImport) {
		return
	}
	if err := validateDump(d); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	// Entries that carry nothing would be deleted by PutEntry; keep the stored data consistent.
	entries := d.Entries[:0:0]
	for _, e := range d.Entries {
		if e.Value != 0 || e.Note != "" {
			entries = append(entries, e)
		}
	}
	if err := s.store.Replace(r.Context(), d.Habits, entries); err != nil {
		fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
