package habit

// CurrentStreak counts the habit's unbroken run up to today. Today never breaks a streak: if it is
// still open, the count runs from the day (or week) before.
func CurrentStreak(h Habit, values map[string]int, today string) (int, error) {
	end, err := ParseDate(today)
	if err != nil {
		return 0, err
	}
	if h.Schedule.Type == Weekly {
		met := weeksMet(h, values, end)
		n := 0
		for i := len(met) - 1; i >= 0; i-- {
			if met[i] {
				n++
			} else if !isOpenWeek(i, len(met)) {
				break
			}
		}
		return n, nil
	}
	first := firstDay(h, values, end)
	n := 0
	for d := end; !d.Before(first); d = d.AddDays(-1) {
		if !h.IsScheduled(d) {
			continue
		}
		if h.IsDone(values[d.String()]) {
			n++
		} else if d.String() != today {
			break
		}
	}
	return n, nil
}

// BestStreak is the longest run the habit has had from its start date up to today.
func BestStreak(h Habit, values map[string]int, today string) (int, error) {
	end, err := ParseDate(today)
	if err != nil {
		return 0, err
	}
	best, run := 0, 0
	if h.Schedule.Type == Weekly {
		met := weeksMet(h, values, end)
		for i, ok := range met {
			if ok {
				run++
			} else if !isOpenWeek(i, len(met)) {
				run = 0
			}
			best = max(best, run)
		}
		return best, nil
	}
	for d := firstDay(h, values, end); !d.After(end); d = d.AddDays(1) {
		if !h.IsScheduled(d) {
			continue
		}
		if h.IsDone(values[d.String()]) {
			run++
		} else if d.String() != today {
			run = 0
		}
		best = max(best, run)
	}
	return best, nil
}

// firstDay is the habit's start date, or failing that its earliest entry, or failing that end.
func firstDay(h Habit, values map[string]int, end Date) Date {
	if s, ok := h.start(); ok {
		return s
	}
	first := end
	for k := range values {
		if d, err := ParseDate(k); err == nil && d.Before(first) {
			first = d
		}
	}
	return first
}

// weeksMet returns, oldest first, whether each Monday-to-Sunday week from the start week to the
// week holding end reached TimesPerWeek done days. Days after end are ignored.
func weeksMet(h Habit, values map[string]int, end Date) []bool {
	first := firstDay(h, values, end)
	if first.After(end) {
		return nil
	}
	var met []bool
	for w := WeekStart(first); !w.After(end); w = w.AddDays(7) {
		count := 0
		for d := w; d.Before(w.AddDays(7)) && !d.After(end); d = d.AddDays(1) {
			if !d.Before(first) && h.IsDone(values[d.String()]) {
				count++
			}
		}
		met = append(met, count >= h.Schedule.TimesPerWeek)
	}
	return met
}

// isOpenWeek says whether week i may still be unmet without breaking the run: the current week is
// still in progress, and the first week may have started part way through.
func isOpenWeek(i, n int) bool { return i == n-1 || i == 0 }
