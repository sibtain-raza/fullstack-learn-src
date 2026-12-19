package api

import (
	"net/http"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"

	"habittracker/internal/habit"
	"habittracker/internal/store"
)

const maxNote = 280

// habitID reads {id}; a non-numeric id is answered as not found.
func habitID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		writeError(w, http.StatusNotFound, "habit not found")
		return 0, false
	}
	return id, true
}

// readHabit decodes and validates a habit body.
func readHabit(w http.ResponseWriter, r *http.Request) (habit.Habit, bool) {
	var h habit.Habit
	if !readJSON(w, r, &h, maxBody) {
		return h, false
	}
	h.Name = strings.TrimSpace(h.Name)
	if h.Kind == habit.KindCheck {
		h.Target, h.Unit = 1, ""
	}
	if err := h.Validate(); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return h, false
	}
	return h, true
}

func (s *server) listHabits(w http.ResponseWriter, r *http.Request) {
	hs, err := s.store.ListHabits(r.Context(), r.URL.Query().Get("archived") == "1")
	if err != nil {
		fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, hs)
}

func (s *server) createHabit(w http.ResponseWriter, r *http.Request) {
	h, ok := readHabit(w, r)
	if !ok {
		return
	}
	created, err := s.store.CreateHabit(r.Context(), h)
	if err != nil {
		fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

func (s *server) updateHabit(w http.ResponseWriter, r *http.Request) {
	id, ok := habitID(w, r)
	if !ok {
		return
	}
	h, ok := readHabit(w, r)
	if !ok {
		return
	}
	h.ID = id
	if err := s.store.UpdateHabit(r.Context(), h); err != nil {
		fail(w, r, err)
		return
	}
	saved, err := s.store.GetHabit(r.Context(), id)
	if err != nil {
		fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, saved)
}

func (s *server) deleteHabit(w http.ResponseWriter, r *http.Request) {
	id, ok := habitID(w, r)
	if !ok {
		return
	}
	if err := s.store.DeleteHabit(r.Context(), id); err != nil {
		fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) reorder(w http.ResponseWriter, r *http.Request) {
	var body struct {
		IDs []int64 `json:"ids"`
	}
	if !readJSON(w, r, &body, maxBody) {
		return
	}
	if err := s.store.Reorder(r.Context(), body.IDs); err != nil {
		fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// validEntry checks a value and note against the limits shared by entries and imports.
func validEntry(value int, note string) string {
	if value < 0 || value > habit.MaxValue {
		return "value must be between 0 and " + strconv.Itoa(habit.MaxValue)
	}
	if utf8.RuneCountInString(note) > maxNote {
		return "note must be at most " + strconv.Itoa(maxNote) + " characters"
	}
	return ""
}

func (s *server) putEntry(w http.ResponseWriter, r *http.Request) {
	id, ok := habitID(w, r)
	if !ok {
		return
	}
	date := r.PathValue("date")
	if _, err := habit.ParseDate(date); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	var body struct {
		Value int    `json:"value"`
		Note  string `json:"note"`
	}
	if !readJSON(w, r, &body, maxBody) {
		return
	}
	body.Note = strings.TrimSpace(body.Note)
	if msg := validEntry(body.Value, body.Note); msg != "" {
		writeError(w, http.StatusBadRequest, msg)
		return
	}
	e := habit.Entry{HabitID: id, Date: date, Value: body.Value, Note: body.Note}
	if err := s.store.PutEntry(r.Context(), e); err != nil {
		fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, e)
}

// queryDate reads ?date=, the user's local day.
func queryDate(w http.ResponseWriter, r *http.Request) (string, bool) {
	date := r.URL.Query().Get("date")
	if _, err := habit.ParseDate(date); err != nil {
		writeError(w, http.StatusBadRequest, "date: "+err.Error())
		return "", false
	}
	return date, true
}

// history returns a habit's values from its start date up to date.
func history(r *http.Request, s *store.Store, h habit.Habit, date string) (map[string]int, []habit.Entry, error) {
	es, err := s.Entries(r.Context(), h.ID, "0000-01-01", date)
	if err != nil {
		return nil, nil, err
	}
	values := make(map[string]int, len(es))
	for _, e := range es {
		values[e.Date] = e.Value
	}
	return values, es, nil
}

type todayRow struct {
	Habit     habit.Habit `json:"habit"`
	Value     int         `json:"value"`
	Note      string      `json:"note"`
	Done      bool        `json:"done"`
	Scheduled bool        `json:"scheduled"`
	Streak    int         `json:"streak"`
}

func (s *server) today(w http.ResponseWriter, r *http.Request) {
	date, ok := queryDate(w, r)
	if !ok {
		return
	}
	day, _ := habit.ParseDate(date)
	hs, err := s.store.ListHabits(r.Context(), false)
	if err != nil {
		fail(w, r, err)
		return
	}
	rows := make([]todayRow, 0, len(hs))
	for _, h := range hs {
		values, es, err := history(r, s.store, h, date)
		if err != nil {
			fail(w, r, err)
			return
		}
		streak, _ := habit.CurrentStreak(h, values, date)
		row := todayRow{Habit: h, Value: values[date], Done: h.IsDone(values[date]), Scheduled: h.IsScheduled(day), Streak: streak}
		if n := len(es); n > 0 && es[n-1].Date == date {
			row.Note = es[n-1].Note
		}
		rows = append(rows, row)
	}
	sort.SliceStable(rows, func(i, j int) bool { return rows[i].Scheduled && !rows[j].Scheduled })
	writeJSON(w, http.StatusOK, rows)
}
