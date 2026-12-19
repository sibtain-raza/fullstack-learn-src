// Package habit holds the domain rules of the tracker: habits, schedules, streaks and stats.
// It does no I/O and never reads the clock: "today" is always passed in by the caller.
package habit

import (
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"
)

// Kind says how a habit is ticked.
type Kind string

const (
	KindCheck Kind = "check" // done or not done
	KindCount Kind = "count" // reach Target units in a day
)

// ScheduleType says on which days a habit is expected.
type ScheduleType string

const (
	Daily    ScheduleType = "daily"
	Weekdays ScheduleType = "weekdays"
	Weekly   ScheduleType = "weekly"
)

// MaxValue is the largest value an entry or a target may hold.
const MaxValue = 10000

// Schedule describes when a habit is due.
type Schedule struct {
	Type         ScheduleType `json:"type"`
	Weekdays     []int        `json:"weekdays,omitempty"`       // 0=Mon..6=Sun, for Weekdays
	TimesPerWeek int          `json:"times_per_week,omitempty"` // 1..7, for Weekly
}

// Habit is one thing the user wants to do regularly.
type Habit struct {
	ID        int64    `json:"id"`
	Name      string   `json:"name"`
	Emoji     string   `json:"emoji"`
	Color     string   `json:"color"`
	Kind      Kind     `json:"kind"`
	Target    int      `json:"target"`
	Unit      string   `json:"unit"`
	Schedule  Schedule `json:"schedule"`
	StartDate string   `json:"start_date"`
	Archived  bool     `json:"archived"`
	Position  int      `json:"position"`
}

// Entry is what was logged for one habit on one day.
type Entry struct {
	HabitID int64  `json:"habit_id"`
	Date    string `json:"date"`
	Value   int    `json:"value"`
	Note    string `json:"note"`
}

// Validate reports the first rule the habit breaks, in words fit to show the user.
func (h Habit) Validate() error {
	name := strings.TrimSpace(h.Name)
	if name == "" {
		return errors.New("name is required")
	}
	if utf8.RuneCountInString(name) > 80 {
		return errors.New("name must be at most 80 characters")
	}
	switch h.Kind {
	case KindCheck:
	case KindCount:
		if h.Target < 1 || h.Target > MaxValue {
			return fmt.Errorf("target must be between 1 and %d", MaxValue)
		}
	default:
		return errors.New(`kind must be "check" or "count"`)
	}
	switch h.Schedule.Type {
	case Daily:
	case Weekdays:
		if len(h.Schedule.Weekdays) == 0 {
			return errors.New("pick at least one weekday")
		}
		for _, d := range h.Schedule.Weekdays {
			if d < 0 || d > 6 {
				return errors.New("weekdays must be between 0 (Monday) and 6 (Sunday)")
			}
		}
	case Weekly:
		if h.Schedule.TimesPerWeek < 1 || h.Schedule.TimesPerWeek > 7 {
			return errors.New("times per week must be between 1 and 7")
		}
	default:
		return errors.New(`schedule must be "daily", "weekdays" or "weekly"`)
	}
	if _, err := ParseDate(h.StartDate); err != nil {
		return fmt.Errorf("start date: %w", err)
	}
	return nil
}

// target is the value that counts as done: 1 for check habits.
func (h Habit) target() int {
	if h.Kind == KindCount && h.Target > 0 {
		return h.Target
	}
	return 1
}

// IsDone reports whether a day's value meets the habit.
func (h Habit) IsDone(value int) bool { return value >= h.target() }
