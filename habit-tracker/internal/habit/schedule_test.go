package habit

import "testing"

func mustDate(t *testing.T, s string) Date {
	t.Helper()
	d, err := ParseDate(s)
	if err != nil {
		t.Fatalf("ParseDate(%q): %v", s, err)
	}
	return d
}

func daily() Habit {
	return Habit{Name: "Read", Kind: KindCheck, Target: 1, Schedule: Schedule{Type: Daily}, StartDate: "2026-01-01"}
}

func TestIsScheduled(t *testing.T) {
	mwf := daily()
	mwf.Schedule = Schedule{Type: Weekdays, Weekdays: []int{0, 2, 4}}
	weekly := daily()
	weekly.Schedule = Schedule{Type: Weekly, TimesPerWeek: 3}
	late := daily()
	late.StartDate = "2026-12-21"

	cases := []struct {
		name string
		h    Habit
		date string
		want bool
	}{
		{"daily any day", daily(), "2026-12-22", true},
		{"weekdays monday", mwf, "2026-12-21", true},
		{"weekdays tuesday", mwf, "2026-12-22", false},
		{"weekly every day", weekly, "2026-12-22", true},
		{"before start", late, "2026-12-20", false},
		{"on start", late, "2026-12-21", true},
	}
	for _, c := range cases {
		if got := c.h.IsScheduled(mustDate(t, c.date)); got != c.want {
			t.Errorf("%s: IsScheduled(%s) = %v, want %v", c.name, c.date, got, c.want)
		}
	}
}

func TestIsDone(t *testing.T) {
	check := daily()
	if check.IsDone(0) || !check.IsDone(1) {
		t.Errorf("check habit: IsDone(0)=%v IsDone(1)=%v", check.IsDone(0), check.IsDone(1))
	}
	count := daily()
	count.Kind, count.Target, count.Unit = KindCount, 8, "glasses"
	if count.IsDone(7) || !count.IsDone(8) {
		t.Errorf("count habit: IsDone(7)=%v IsDone(8)=%v", count.IsDone(7), count.IsDone(8))
	}
}

func TestValidate(t *testing.T) {
	if err := daily().Validate(); err != nil {
		t.Fatalf("valid habit rejected: %v", err)
	}
	bad := map[string]func(h *Habit){
		"empty name":       func(h *Habit) { h.Name = "  " },
		"long name":        func(h *Habit) { h.Name = string(make([]rune, 81)) },
		"bad kind":         func(h *Habit) { h.Kind = "maybe" },
		"count target 0":   func(h *Habit) { h.Kind, h.Target = KindCount, 0 },
		"empty weekdays":   func(h *Habit) { h.Schedule = Schedule{Type: Weekdays} },
		"weekday 7":        func(h *Habit) { h.Schedule = Schedule{Type: Weekdays, Weekdays: []int{7}} },
		"weekly 0":         func(h *Habit) { h.Schedule = Schedule{Type: Weekly, TimesPerWeek: 0} },
		"weekly 8":         func(h *Habit) { h.Schedule = Schedule{Type: Weekly, TimesPerWeek: 8} },
		"bad schedule":     func(h *Habit) { h.Schedule = Schedule{Type: "monthly"} },
		"bad start date":   func(h *Habit) { h.StartDate = "2026-13-01" },
		"count target big": func(h *Habit) { h.Kind, h.Target = KindCount, 10001 },
	}
	for name, mutate := range bad {
		h := daily()
		mutate(&h)
		if err := h.Validate(); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
}

func TestParseDateStrict(t *testing.T) {
	for _, s := range []string{"2026-02-30", "today", "2026-1-05", ""} {
		if _, err := ParseDate(s); err == nil {
			t.Errorf("ParseDate(%q) accepted", s)
		}
	}
}

func TestWeekStartAndWeekday(t *testing.T) {
	sun := mustDate(t, "2026-12-20")
	if got := WeekStart(sun).String(); got != "2026-12-14" {
		t.Errorf("WeekStart(2026-12-20) = %s, want 2026-12-14", got)
	}
	if Weekday(sun) != 6 || Weekday(mustDate(t, "2026-12-14")) != 0 {
		t.Errorf("Weekday: sun=%d mon=%d", Weekday(sun), Weekday(mustDate(t, "2026-12-14")))
	}
	if got := mustDate(t, "2026-12-31").AddDays(1).String(); got != "2027-01-01" {
		t.Errorf("AddDays across year = %s", got)
	}
}
