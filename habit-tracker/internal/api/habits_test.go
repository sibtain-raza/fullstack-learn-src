package api

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"habittracker/internal/habit"
)

func water() map[string]any {
	return map[string]any{"name": "Water", "emoji": "💧", "color": "#3b82f6", "kind": "count", "target": 8, "unit": "glasses",
		"schedule": map[string]any{"type": "daily"}, "start_date": "2026-12-01"}
}

func (e *env) create(body map[string]any) habit.Habit {
	e.t.Helper()
	rec := e.do("POST", "/api/habits", body)
	if rec.Code != http.StatusCreated {
		e.t.Fatalf("create: %d %s", rec.Code, rec.Body)
	}
	return decode[habit.Habit](e.t, rec)
}

func TestCreateAndListHabits(t *testing.T) {
	e := newEnv(t).login()
	h := e.create(water())
	if h.ID == 0 || h.Name != "Water" || h.Target != 8 {
		t.Fatalf("created %+v", h)
	}
	list := decode[[]habit.Habit](t, e.do("GET", "/api/habits", nil))
	if len(list) != 1 || list[0].ID != h.ID {
		t.Fatalf("list %+v", list)
	}
	h.Archived = true
	if rec := e.do("PUT", fmt.Sprintf("/api/habits/%d", h.ID), h); rec.Code != http.StatusOK {
		t.Fatalf("update: %d %s", rec.Code, rec.Body)
	}
	if list := decode[[]habit.Habit](t, e.do("GET", "/api/habits", nil)); len(list) != 0 {
		t.Fatalf("archived habit listed: %+v", list)
	}
	if list := decode[[]habit.Habit](t, e.do("GET", "/api/habits?archived=1", nil)); len(list) != 1 {
		t.Fatalf("archived=1: %+v", list)
	}
	if rec := e.do("DELETE", fmt.Sprintf("/api/habits/%d", h.ID), nil); rec.Code != http.StatusNoContent {
		t.Fatalf("delete: %d", rec.Code)
	}
}

func TestCreateInvalidHabit400(t *testing.T) {
	e := newEnv(t).login()
	cases := map[string]func(m map[string]any){
		"empty name":     func(m map[string]any) { m["name"] = "" },
		"target 0":       func(m map[string]any) { m["target"] = 0 },
		"empty weekdays": func(m map[string]any) { m["schedule"] = map[string]any{"type": "weekdays", "weekdays": []int{}} },
		"weekday 7":      func(m map[string]any) { m["schedule"] = map[string]any{"type": "weekdays", "weekdays": []int{7}} },
		"weekly 0":       func(m map[string]any) { m["schedule"] = map[string]any{"type": "weekly", "times_per_week": 0} },
		"weekly 8":       func(m map[string]any) { m["schedule"] = map[string]any{"type": "weekly", "times_per_week": 8} },
		"bad start":      func(m map[string]any) { m["start_date"] = "2026-13-01" },
	}
	for name, mutate := range cases {
		m := water()
		mutate(m)
		t.Run(name, func(t *testing.T) { expectError(t, e.do("POST", "/api/habits", m), http.StatusBadRequest) })
	}
	t.Run("malformed json", func(t *testing.T) { expectError(t, e.do("POST", "/api/habits", "{"), http.StatusBadRequest) })
	t.Run("huge body", func(t *testing.T) {
		expectError(t, e.do("POST", "/api/habits", `{"name":"`+strings.Repeat("a", 2<<20)+`"}`), http.StatusBadRequest)
	})
}

func TestUnknownHabit404(t *testing.T) {
	e := newEnv(t).login()
	expectError(t, e.do("PUT", "/api/habits/999", water()), http.StatusNotFound)
	expectError(t, e.do("DELETE", "/api/habits/999", nil), http.StatusNotFound)
	expectError(t, e.do("PUT", "/api/habits/999/entries/2026-12-19", map[string]any{"value": 1}), http.StatusNotFound)
	expectError(t, e.do("DELETE", "/api/habits/abc", nil), http.StatusNotFound)
}

func TestPutEntryBadDate400(t *testing.T) {
	e := newEnv(t).login()
	h := e.create(water())
	for _, d := range []string{"2026-02-30", "today"} {
		expectError(t, e.do("PUT", fmt.Sprintf("/api/habits/%d/entries/%s", h.ID, d), map[string]any{"value": 1}), http.StatusBadRequest)
	}
	expectError(t, e.do("GET", "/api/today?date=nope", nil), http.StatusBadRequest)
	expectError(t, e.do("GET", "/api/today", nil), http.StatusBadRequest)
}

func TestPutEntryValueOutOfRange400(t *testing.T) {
	e := newEnv(t).login()
	h := e.create(water())
	path := fmt.Sprintf("/api/habits/%d/entries/2026-12-19", h.ID)
	expectError(t, e.do("PUT", path, map[string]any{"value": 10001}), http.StatusBadRequest)
	expectError(t, e.do("PUT", path, map[string]any{"value": -1}), http.StatusBadRequest)
	expectError(t, e.do("PUT", path, map[string]any{"value": 1, "note": strings.Repeat("x", 281)}), http.StatusBadRequest)
}

func TestEntryDateComesFromURL(t *testing.T) {
	e := newEnv(t).login()
	e.now = time.Date(2026, 12, 20, 0, 30, 0, 0, time.UTC) // already the 20th on the server
	h := e.create(water())
	rec := e.do("PUT", fmt.Sprintf("/api/habits/%d/entries/2026-12-19", h.ID), map[string]any{"value": 3, "note": "late"})
	if rec.Code != http.StatusOK {
		t.Fatalf("put: %d %s", rec.Code, rec.Body)
	}
	if got := decode[habit.Entry](t, rec); got.Date != "2026-12-19" || got.Value != 3 || got.Note != "late" {
		t.Fatalf("entry %+v", got)
	}
	es, _ := e.store.Entries(t.Context(), h.ID, "2026-12-19", "2026-12-20")
	if len(es) != 1 || es[0].Date != "2026-12-19" {
		t.Fatalf("stored %+v", es)
	}
}

func TestReorderEndpoint(t *testing.T) {
	e := newEnv(t).login()
	a, b := e.create(water()), e.create(water())
	if rec := e.do("POST", "/api/habits/reorder", map[string]any{"ids": []int64{b.ID, a.ID}}); rec.Code != http.StatusNoContent {
		t.Fatalf("reorder: %d %s", rec.Code, rec.Body)
	}
	list := decode[[]habit.Habit](t, e.do("GET", "/api/habits", nil))
	if list[0].ID != b.ID {
		t.Fatalf("order %+v", list)
	}
}

func TestTodayEndpoint(t *testing.T) {
	e := newEnv(t).login()
	mwf := water()
	mwf["name"], mwf["kind"], mwf["target"] = "Gym", "check", 1
	mwf["schedule"] = map[string]any{"type": "weekdays", "weekdays": []int{0, 2, 4}}
	gym := e.create(mwf) // created first, so it sorts first by position
	w := e.create(water())
	for _, d := range []string{"2026-12-17", "2026-12-18"} {
		e.do("PUT", fmt.Sprintf("/api/habits/%d/entries/%s", w.ID, d), map[string]any{"value": 8})
	}
	e.do("PUT", fmt.Sprintf("/api/habits/%d/entries/2026-12-19", w.ID), map[string]any{"value": 8, "note": "easy"})

	rows := decode[[]todayRow](t, e.do("GET", "/api/today?date=2026-12-19", nil)) // a Saturday
	if len(rows) != 2 {
		t.Fatalf("rows %+v", rows)
	}
	if rows[0].Habit.ID != w.ID || !rows[0].Scheduled || !rows[0].Done || rows[0].Value != 8 || rows[0].Note != "easy" || rows[0].Streak != 3 {
		t.Errorf("water row %+v", rows[0])
	}
	if rows[1].Habit.ID != gym.ID || rows[1].Scheduled || rows[1].Done {
		t.Errorf("gym row %+v", rows[1])
	}
}
