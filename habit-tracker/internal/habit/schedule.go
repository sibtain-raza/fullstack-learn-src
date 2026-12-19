package habit

import (
	"fmt"
	"time"
)

// Date is a calendar day with no time of day and no zone. It is stored as UTC midnight so that
// adding days never meets a daylight-saving jump.
type Date struct{ t time.Time }

const dateLayout = "2006-01-02"

// ParseDate accepts only YYYY-MM-DD and rejects days that do not exist, such as 2026-02-30.
func ParseDate(s string) (Date, error) {
	t, err := time.Parse(dateLayout, s)
	if err != nil || t.Format(dateLayout) != s {
		return Date{}, fmt.Errorf("%q is not a date in the form YYYY-MM-DD", s)
	}
	return Date{t}, nil
}

func (d Date) String() string       { return d.t.Format(dateLayout) }
func (d Date) AddDays(n int) Date   { return Date{d.t.AddDate(0, 0, n)} }
func (d Date) Before(o Date) bool   { return d.t.Before(o.t) }
func (d Date) After(o Date) bool    { return d.t.After(o.t) }
func (d Date) DaysUntil(o Date) int { return int(o.t.Sub(d.t).Hours() / 24) }

// Weekday returns 0 for Monday through 6 for Sunday.
func Weekday(d Date) int { return (int(d.t.Weekday()) + 6) % 7 }

// WeekStart returns the Monday of d's week.
func WeekStart(d Date) Date { return d.AddDays(-Weekday(d)) }

// start returns the habit's first day; an unparseable StartDate counts as no limit.
func (h Habit) start() (Date, bool) {
	d, err := ParseDate(h.StartDate)
	return d, err == nil
}

// IsScheduled reports whether the habit is expected on d. Weekly habits may be done on any day.
func (h Habit) IsScheduled(d Date) bool {
	if s, ok := h.start(); ok && d.Before(s) {
		return false
	}
	if h.Schedule.Type == Weekdays {
		wd := Weekday(d)
		for _, x := range h.Schedule.Weekdays {
			if x == wd {
				return true
			}
		}
		return false
	}
	return true
}
