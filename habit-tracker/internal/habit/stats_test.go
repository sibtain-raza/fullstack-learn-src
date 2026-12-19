package habit

import (
	"math"
	"testing"
)

func approx(a, b float64) bool { return math.Abs(a-b) < 1e-9 }

func TestRateDaily(t *testing.T) {
	r, err := Rate(daily(), done("2026-12-13", "2026-12-14", "2026-12-15", "2026-12-17", "2026-12-19"), today, 7)
	if err != nil || !approx(r, 5.0/7) {
		t.Errorf("Rate = %v, %v, want 5/7", r, err)
	}
}

func TestRateClippedToStart(t *testing.T) {
	h := daily()
	h.StartDate = "2026-12-18"
	if r, _ := Rate(h, done("2026-12-18", "2026-12-19"), today, 30); !approx(r, 1) {
		t.Errorf("Rate = %v, want 1", r)
	}
}

func TestRateWeekly(t *testing.T) {
	h := daily()
	h.Schedule = Schedule{Type: Weekly, TimesPerWeek: 2}
	v := done("2026-12-07", "2026-12-08", "2026-12-09", "2026-12-16")
	if r, _ := Rate(h, v, "2026-12-20", 14); !approx(r, 0.75) {
		t.Errorf("Rate = %v, want 0.75", r)
	}
}

func TestRateNothingScheduled(t *testing.T) {
	h := daily()
	h.StartDate = "2027-01-01"
	if r, err := Rate(h, nil, today, 30); err != nil || r != 0 {
		t.Errorf("Rate = %v, %v, want 0", r, err)
	}
}

func TestHeatmapLevels(t *testing.T) {
	h := daily()
	h.Kind, h.Target = KindCount, 8
	v := map[string]int{"2026-12-15": 0, "2026-12-16": 2, "2026-12-17": 4, "2026-12-18": 8, "2026-12-19": 12}
	cells, err := Heatmap(h, v, today, 5)
	if err != nil || len(cells) != 5 {
		t.Fatalf("Heatmap: %v, len %d", err, len(cells))
	}
	want := []int{0, 1, 2, 4, 4}
	for i, c := range cells {
		if c.Level != want[i] {
			t.Errorf("cell %s level %d, want %d", c.Date, c.Level, want[i])
		}
	}
	if cells[0].Date != "2026-12-15" || cells[4].Date != today || cells[4].Value != 12 {
		t.Errorf("cells out of order: %+v", cells)
	}
	check, _ := Heatmap(daily(), done(today), today, 1)
	if check[0].Level != 4 {
		t.Errorf("check habit done: level %d, want 4", check[0].Level)
	}
}

func TestMissedByWeekday(t *testing.T) {
	var v = map[string]int{}
	for d := mustDate(t, "2026-12-06"); !d.After(mustDate(t, today)); d = d.AddDays(1) {
		if Weekday(d) != 0 {
			v[d.String()] = 1
		}
	}
	got, err := MissedByWeekday(daily(), v, today, 14)
	if err != nil || got != [7]int{2, 0, 0, 0, 0, 0, 0} {
		t.Errorf("MissedByWeekday = %v, %v", got, err)
	}
	// today is open, so it is not a miss
	if got, _ := MissedByWeekday(daily(), nil, today, 1); got != [7]int{} {
		t.Errorf("today counted as a miss: %v", got)
	}
}
