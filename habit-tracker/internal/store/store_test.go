package store

import (
	"context"
	"errors"
	"path/filepath"
	"reflect"
	"testing"

	"habittracker/internal/habit"
)

var ctx = context.Background()

func open(t *testing.T) *Store {
	t.Helper()
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })
	return s
}

func sample(name string) habit.Habit {
	return habit.Habit{Name: name, Emoji: "💧", Color: "#3b82f6", Kind: habit.KindCount, Target: 8, Unit: "glasses",
		Schedule: habit.Schedule{Type: habit.Weekdays, Weekdays: []int{0, 2, 4}}, StartDate: "2026-12-01"}
}

func mustCreate(t *testing.T, s *Store, h habit.Habit) habit.Habit {
	t.Helper()
	got, err := s.CreateHabit(ctx, h)
	if err != nil {
		t.Fatal(err)
	}
	return got
}

func TestHabitCRUD(t *testing.T) {
	s := open(t)
	in := sample("Water")
	created := mustCreate(t, s, in)
	if created.ID == 0 {
		t.Fatal("no ID assigned")
	}
	got, err := s.GetHabit(ctx, created.ID)
	in.ID, in.Position = created.ID, created.Position
	if err != nil || !reflect.DeepEqual(got, in) {
		t.Fatalf("GetHabit = %+v, %v; want %+v", got, err, in)
	}
	got.Name, got.Archived = "More water", true
	if err := s.UpdateHabit(ctx, got); err != nil {
		t.Fatal(err)
	}
	active, _ := s.ListHabits(ctx, false)
	all, _ := s.ListHabits(ctx, true)
	if len(active) != 0 || len(all) != 1 || all[0].Name != "More water" {
		t.Fatalf("list: active=%v all=%v", active, all)
	}
	if err := s.DeleteHabit(ctx, got.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.GetHabit(ctx, got.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("after delete: %v", err)
	}
	if err := s.UpdateHabit(ctx, got); !errors.Is(err, ErrNotFound) {
		t.Fatalf("update missing: %v", err)
	}
	if err := s.DeleteHabit(ctx, got.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("delete missing: %v", err)
	}
}

func TestPutEntryUpsertAndDelete(t *testing.T) {
	s := open(t)
	h := mustCreate(t, s, sample("Water"))
	put := func(v int, note string) {
		if err := s.PutEntry(ctx, habit.Entry{HabitID: h.ID, Date: "2026-12-19", Value: v, Note: note}); err != nil {
			t.Fatal(err)
		}
	}
	rows := func() []habit.Entry {
		es, err := s.Entries(ctx, h.ID, "2026-12-01", "2026-12-31")
		if err != nil {
			t.Fatal(err)
		}
		return es
	}
	put(3, "")
	put(5, "")
	if es := rows(); len(es) != 1 || es[0].Value != 5 {
		t.Fatalf("after upsert: %+v", es)
	}
	put(0, "")
	if es := rows(); len(es) != 0 {
		t.Fatalf("value 0 without note kept: %+v", es)
	}
	put(0, "sick")
	if es := rows(); len(es) != 1 || es[0].Note != "sick" {
		t.Fatalf("note lost: %+v", es)
	}
	if err := s.PutEntry(ctx, habit.Entry{HabitID: 999, Date: "2026-12-19", Value: 1}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("entry for missing habit: %v", err)
	}
}

func TestEntriesRange(t *testing.T) {
	s := open(t)
	h := mustCreate(t, s, sample("Water"))
	other := mustCreate(t, s, sample("Read"))
	for _, d := range []string{"2026-11-30", "2026-12-01", "2026-12-15", "2026-12-31", "2027-01-01"} {
		s.PutEntry(ctx, habit.Entry{HabitID: h.ID, Date: d, Value: 1})
	}
	s.PutEntry(ctx, habit.Entry{HabitID: other.ID, Date: "2026-12-15", Value: 2})
	es, _ := s.Entries(ctx, h.ID, "2026-12-01", "2026-12-31")
	if len(es) != 3 || es[0].Date != "2026-12-01" || es[2].Date != "2026-12-31" {
		t.Fatalf("Entries = %+v", es)
	}
	on, _ := s.EntriesOn(ctx, "2026-12-15")
	if len(on) != 2 {
		t.Fatalf("EntriesOn = %+v", on)
	}
}

func TestDeleteCascades(t *testing.T) {
	s := open(t)
	h := mustCreate(t, s, sample("Water"))
	s.PutEntry(ctx, habit.Entry{HabitID: h.ID, Date: "2026-12-19", Value: 1})
	s.DeleteHabit(ctx, h.ID)
	if on, _ := s.EntriesOn(ctx, "2026-12-19"); len(on) != 0 {
		t.Fatalf("entries survived delete: %+v", on)
	}
}

func TestReorder(t *testing.T) {
	s := open(t)
	a, b, c := mustCreate(t, s, sample("A")), mustCreate(t, s, sample("B")), mustCreate(t, s, sample("C"))
	if err := s.Reorder(ctx, []int64{c.ID, a.ID, b.ID}); err != nil {
		t.Fatal(err)
	}
	list, _ := s.ListHabits(ctx, true)
	if list[0].Name != "C" || list[1].Name != "A" || list[2].Name != "B" {
		t.Fatalf("order = %s %s %s", list[0].Name, list[1].Name, list[2].Name)
	}
}

func TestReplaceRollsBackOnError(t *testing.T) {
	s := open(t)
	h := mustCreate(t, s, sample("Keep me"))
	s.PutEntry(ctx, habit.Entry{HabitID: h.ID, Date: "2026-12-19", Value: 3})
	newH := sample("New")
	newH.ID = 50
	err := s.Replace(ctx, []habit.Habit{newH}, []habit.Entry{{HabitID: 77, Date: "2026-12-19", Value: 1}})
	if err == nil {
		t.Fatal("Replace accepted an entry for a missing habit")
	}
	hs, es, _ := s.Export(ctx)
	if len(hs) != 1 || hs[0].Name != "Keep me" || len(es) != 1 {
		t.Fatalf("data changed after failed Replace: %+v %+v", hs, es)
	}
	if err := s.Replace(ctx, []habit.Habit{newH}, []habit.Entry{{HabitID: 50, Date: "2026-12-18", Value: 2}}); err != nil {
		t.Fatal(err)
	}
	hs, es, _ = s.Export(ctx)
	if len(hs) != 1 || hs[0].ID != 50 || len(es) != 1 || es[0].HabitID != 50 {
		t.Fatalf("after Replace: %+v %+v", hs, es)
	}
	if next := mustCreate(t, s, sample("After")); next.ID <= 50 {
		t.Fatalf("new id %d collides with imported ids", next.ID)
	}
}

func TestReopenKeepsData(t *testing.T) {
	path := filepath.Join(t.TempDir(), "h.db")
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	h, _ := s.CreateHabit(ctx, sample("Water"))
	s.PutEntry(ctx, habit.Entry{HabitID: h.ID, Date: "2026-12-19", Value: 4, Note: "ok"})
	s.Close()
	s, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	got, err := s.GetHabit(ctx, h.ID)
	es, _ := s.Entries(ctx, h.ID, "2026-12-19", "2026-12-19")
	if err != nil || got.Name != "Water" || len(es) != 1 || es[0].Note != "ok" {
		t.Fatalf("after reopen: %+v %v %+v", got, err, es)
	}
}
