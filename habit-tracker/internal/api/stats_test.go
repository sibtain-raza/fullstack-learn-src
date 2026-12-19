package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"

	"habittracker/internal/habit"
)

func TestStatsShape(t *testing.T) {
	e := newEnv(t).login()
	h := e.create(water())
	values := map[string]int{}
	for i, d := range []string{"2026-12-10", "2026-12-11", "2026-12-12", "2026-12-17", "2026-12-18"} {
		v := 8
		if i == 1 {
			v = 3
		}
		values[d] = v
		e.do("PUT", fmt.Sprintf("/api/habits/%d/entries/%s", h.ID, d), map[string]any{"value": v, "note": "n" + d})
	}
	rec := e.do("GET", fmt.Sprintf("/api/habits/%d/stats?date=2026-12-19", h.ID), nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("stats: %d %s", rec.Code, rec.Body)
	}
	got := decode[statsBody](t, rec)
	cur, _ := habit.CurrentStreak(h, values, "2026-12-19")
	best, _ := habit.BestStreak(h, values, "2026-12-19")
	r7, _ := habit.Rate(h, values, "2026-12-19", 7)
	r30, _ := habit.Rate(h, values, "2026-12-19", 30)
	missed, _ := habit.MissedByWeekday(h, values, "2026-12-19", 90)
	if got.CurrentStreak != cur || got.BestStreak != best || got.Rate7 != r7 || got.Rate30 != r30 {
		t.Errorf("stats %+v; want cur %d best %d r7 %v r30 %v", got, cur, best, r7, r30)
	}
	if len(got.Heatmap) != 365 || got.Heatmap[364].Date != "2026-12-19" {
		t.Errorf("heatmap len %d last %+v", len(got.Heatmap), got.Heatmap[len(got.Heatmap)-1])
	}
	if got.MissedByWeekday != missed {
		t.Errorf("missed %v, want %v", got.MissedByWeekday, missed)
	}
	if len(got.Notes) != 5 || got.Notes[0].Date != "2026-12-18" {
		t.Errorf("notes %+v (want newest first)", got.Notes)
	}
	expectError(t, e.do("GET", "/api/habits/999/stats?date=2026-12-19", nil), http.StatusNotFound)
	expectError(t, e.do("GET", fmt.Sprintf("/api/habits/%d/stats", h.ID), nil), http.StatusBadRequest)
}

func TestExportImportRoundTrip(t *testing.T) {
	e := newEnv(t).login()
	a, b := e.create(water()), e.create(water())
	e.do("PUT", fmt.Sprintf("/api/habits/%d/entries/2026-12-18", a.ID), map[string]any{"value": 2, "note": "x"})
	e.do("PUT", fmt.Sprintf("/api/habits/%d/entries/2026-12-19", b.ID), map[string]any{"value": 8})

	rec := e.do("GET", "/api/export", nil)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Header().Get("Content-Disposition"), `filename="habits-`) {
		t.Fatalf("export: %d %v", rec.Code, rec.Header())
	}
	exported := rec.Body.String()

	e.do("DELETE", fmt.Sprintf("/api/habits/%d", a.ID), nil)
	e.create(water())
	if rec := e.do("POST", "/api/import", exported); rec.Code != http.StatusNoContent {
		t.Fatalf("import: %d %s", rec.Code, rec.Body)
	}
	type dump struct {
		Habits  []habit.Habit `json:"habits"`
		Entries []habit.Entry `json:"entries"`
	}
	var before dump
	if err := json.Unmarshal([]byte(exported), &before); err != nil {
		t.Fatal(err)
	}
	after := decode[dump](t, e.do("GET", "/api/export", nil))
	if !reflect.DeepEqual(before, after) {
		t.Fatalf("round trip changed data:\nbefore %+v\nafter  %+v", before, after)
	}
}

func TestImportInvalidLeavesDataUntouched(t *testing.T) {
	e := newEnv(t).login()
	kept := e.create(water())
	bad := []string{
		`{"version":1,"habits":[{"id":5,"name":"","kind":"check","schedule":{"type":"daily"},"start_date":"2026-12-01"}],"entries":[]}`,
		`{"version":1,"habits":[{"id":5,"name":"A","kind":"check","schedule":{"type":"daily"},"start_date":"2026-12-01"}],"entries":[{"habit_id":6,"date":"2026-12-01","value":1}]}`,
		`{"version":1,"habits":[{"id":5,"name":"A","kind":"check","schedule":{"type":"daily"},"start_date":"2026-12-01"}],"entries":[{"habit_id":5,"date":"2026-02-30","value":1}]}`,
		`{"version":1,"habits":[{"id":5,"name":"A","kind":"check","schedule":{"type":"daily"},"start_date":"2026-12-01"}],"entries":[{"habit_id":5,"date":"2026-12-01","value":10001}]}`,
		`{"version":1,"habits":[{"id":5,"name":"A","kind":"check","schedule":{"type":"daily"},"start_date":"2026-12-01"},{"id":5,"name":"B","kind":"check","schedule":{"type":"daily"},"start_date":"2026-12-01"}],"entries":[]}`,
		`{"version":1,"habits":[{"id":0,"name":"A","kind":"check","schedule":{"type":"daily"},"start_date":"2026-12-01"}],"entries":[]}`,
		`{"version":1,"habits":[{"id":5,"name":"A","kind":"check","schedule":{"type":"daily"},"start_date":"2026-12-01"}],"entries":[{"habit_id":5,"date":"2026-12-01","value":1},{"habit_id":5,"date":"2026-12-01","value":2}]}`,
		`not json`,
	}
	for i, body := range bad {
		expectError(t, e.do("POST", "/api/import", body), http.StatusBadRequest)
		list := decode[[]habit.Habit](t, e.do("GET", "/api/habits", nil))
		if len(list) != 1 || list[0].ID != kept.ID {
			t.Fatalf("case %d changed data: %+v", i, list)
		}
	}
}

func TestImportWrongVersion400(t *testing.T) {
	e := newEnv(t).login()
	expectError(t, e.do("POST", "/api/import", `{"version":2,"habits":[],"entries":[]}`), http.StatusBadRequest)
	expectError(t, e.do("POST", "/api/import", `{"habits":[],"entries":[]}`), http.StatusBadRequest)
}
