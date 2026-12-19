package habit

// window returns the first and last day of the `days` days ending today, clipped to the start date.
// ok is false when no day of the window falls on or after the start date.
func window(h Habit, today string, days int) (from, to Date, ok bool, err error) {
	to, err = ParseDate(today)
	if err != nil {
		return
	}
	from = to.AddDays(-(days - 1))
	if s, has := h.start(); has && from.Before(s) {
		from = s
	}
	return from, to, days > 0 && !from.After(to), nil
}

// Rate is the share of the habit that was done over the `days` days ending today, from 0 to 1.
// Daily and weekday habits: done scheduled days ÷ scheduled days. Weekly habits: each week expects
// TimesPerWeek × (its days inside the window) ÷ 7, and earns at most that much.
func Rate(h Habit, values map[string]int, today string, days int) (float64, error) {
	from, to, ok, err := window(h, today, days)
	if err != nil || !ok {
		return 0, err
	}
	if h.Schedule.Type == Weekly {
		var expected, earned float64
		for w := WeekStart(from); !w.After(to); w = w.AddDays(7) {
			inside, doneDays := 0, 0
			for d := w; d.Before(w.AddDays(7)); d = d.AddDays(1) {
				if d.Before(from) || d.After(to) {
					continue
				}
				inside++
				if h.IsDone(values[d.String()]) {
					doneDays++
				}
			}
			want := float64(h.Schedule.TimesPerWeek) * float64(inside) / 7
			expected += want
			earned += min(float64(doneDays), want)
		}
		if expected == 0 {
			return 0, nil
		}
		return earned / expected, nil
	}
	scheduled, doneDays := 0, 0
	for d := from; !d.After(to); d = d.AddDays(1) {
		if h.IsScheduled(d) {
			scheduled++
			if h.IsDone(values[d.String()]) {
				doneDays++
			}
		}
	}
	if scheduled == 0 {
		return 0, nil
	}
	return float64(doneDays) / float64(scheduled), nil
}

// HeatCell is one day of the heatmap. Level runs from 0 (nothing) to 4 (target reached).
type HeatCell struct {
	Date  string `json:"date"`
	Value int    `json:"value"`
	Level int    `json:"level"`
}

// Heatmap returns the `days` days ending today, oldest first, whatever the start date.
func Heatmap(h Habit, values map[string]int, today string, days int) ([]HeatCell, error) {
	end, err := ParseDate(today)
	if err != nil {
		return nil, err
	}
	target := h.target()
	cells := make([]HeatCell, 0, max(days, 0))
	for d := end.AddDays(-(days - 1)); !d.After(end); d = d.AddDays(1) {
		v := values[d.String()]
		level := 0
		if v > 0 {
			level = (4*min(v, target) + target - 1) / target // ceil(4 × min(v, target) ÷ target)
		}
		cells = append(cells, HeatCell{Date: d.String(), Value: v, Level: level})
	}
	return cells, nil
}

// MissedByWeekday counts scheduled days that were not done, by weekday (0 = Monday), over the
// `days` days ending today. Today is still open and is never a miss. Weekly habits have no
// fixed days, so they always get zeros.
func MissedByWeekday(h Habit, values map[string]int, today string, days int) ([7]int, error) {
	var out [7]int
	from, to, ok, err := window(h, today, days)
	if err != nil || !ok || h.Schedule.Type == Weekly {
		return out, err
	}
	for d := from; d.Before(to); d = d.AddDays(1) {
		if h.IsScheduled(d) && !h.IsDone(values[d.String()]) {
			out[Weekday(d)]++
		}
	}
	return out, nil
}
