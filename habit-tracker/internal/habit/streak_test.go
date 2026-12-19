package habit

import "testing"

const today = "2026-12-19" // a Saturday

func done(dates ...string) map[string]int {
	m := map[string]int{}
	for _, d := range dates {
		m[d] = 1
	}
	return m
}

func streaks(t *testing.T, h Habit, v map[string]int, day string) (int, int) {
	t.Helper()
	cur, err := CurrentStreak(h, v, day)
	if err != nil {
		t.Fatal(err)
	}
	best, err := BestStreak(h, v, day)
	if err != nil {
		t.Fatal(err)
	}
	return cur, best
}

func TestStreakDailyTodayOpen(t *testing.T) {
	if cur, _ := streaks(t, daily(), done("2026-12-16", "2026-12-17", "2026-12-18"), today); cur != 3 {
		t.Errorf("current = %d, want 3", cur)
	}
}

func TestStreakDailyTodayDone(t *testing.T) {
	if cur, _ := streaks(t, daily(), done("2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"), today); cur != 4 {
		t.Errorf("current = %d, want 4", cur)
	}
}

func TestStreakDailyGap(t *testing.T) {
	cur, best := streaks(t, daily(), done("2026-12-15", "2026-12-17", "2026-12-18"), today)
	if cur != 2 || best != 2 {
		t.Errorf("current, best = %d, %d, want 2, 2", cur, best)
	}
}

func TestStreakWeekdaysSkipsUnscheduled(t *testing.T) {
	h := daily()
	h.Schedule = Schedule{Type: Weekdays, Weekdays: []int{0, 2, 4}}
	if cur, _ := streaks(t, h, done("2026-12-14", "2026-12-16", "2026-12-18"), today); cur != 3 {
		t.Errorf("current = %d, want 3", cur)
	}
}

func TestStreakWeeklyCurrentWeekInProgress(t *testing.T) {
	h := daily()
	h.StartDate = "2026-11-30"
	h.Schedule = Schedule{Type: Weekly, TimesPerWeek: 3}
	v := done("2026-11-30", "2026-12-02", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-13", "2026-12-15")
	cur, best := streaks(t, h, v, today)
	if cur != 2 || best != 2 {
		t.Errorf("current, best = %d, %d, want 2, 2", cur, best)
	}
	v["2026-12-16"], v["2026-12-17"] = 1, 1
	if cur, _ := streaks(t, h, v, today); cur != 3 {
		t.Errorf("after reaching 3 this week: current = %d, want 3", cur)
	}
}

func TestStreakWeeklyBrokenByMissedWeek(t *testing.T) {
	h := daily()
	h.StartDate = "2026-11-30"
	h.Schedule = Schedule{Type: Weekly, TimesPerWeek: 1}
	if cur, _ := streaks(t, h, done("2026-11-30", "2026-12-15"), today); cur != 1 {
		t.Errorf("current = %d, want 1 (the week of 12-07 was missed)", cur)
	}
}

func TestStreakRespectsStartDate(t *testing.T) {
	h := daily()
	h.StartDate = "2026-12-18"
	if cur, _ := streaks(t, h, done("2026-12-18", "2026-12-19"), today); cur != 2 {
		t.Errorf("current = %d, want 2", cur)
	}
}

func TestStreakTargetRaised(t *testing.T) {
	h := daily()
	h.Kind, h.Target = KindCount, 10
	v := map[string]int{"2026-12-17": 8, "2026-12-18": 8}
	cur, best := streaks(t, h, v, today)
	if cur != 0 || best != 0 {
		t.Errorf("current, best = %d, %d, want 0, 0", cur, best)
	}
}

func TestBestStreak(t *testing.T) {
	cur, best := streaks(t, daily(), done("2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-18"), today)
	if cur != 1 || best != 5 {
		t.Errorf("current, best = %d, %d, want 1, 5", cur, best)
	}
}

func TestStreakBadToday(t *testing.T) {
	if _, err := CurrentStreak(daily(), nil, "nope"); err == nil {
		t.Error("expected an error for an unparseable today")
	}
}
