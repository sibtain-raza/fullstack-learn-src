import { useEffect, useState } from 'react';
import { useProgress } from '../lib/progress';

/** Free-form notes for one lesson, saved on this device shortly after you stop typing. */
export function Notes({ lessonId }: { lessonId: string }) {
  const { getNote, saveNote } = useProgress();
  const [draft, setDraft] = useState(() => getNote(lessonId));
  const [saved, setSaved] = useState(true);

  useEffect(() => {
    if (draft === getNote(lessonId)) return;
    setSaved(false);
    const timer = window.setTimeout(() => {
      saveNote(lessonId, draft);
      setSaved(true);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [draft, lessonId, getNote, saveNote]);

  return (
    <section className="notes" aria-labelledby="notes-heading">
      <p className="eyebrow">In your own words</p>
      <h2 id="notes-heading">My notes</h2>
      <textarea
        value={draft}
        rows={Math.min(14, Math.max(4, draft.split('\n').length + 1))}
        placeholder="What clicked? What is still unclear? Write a summary as if explaining it to a friend."
        onChange={(event) => setDraft(event.target.value)}
        aria-label="Notes for this lesson"
      />
      <p className="exercise-attempt-note">
        {saved ? (draft ? 'Saved on this device. Searchable from the Study page.' : '') : 'Saving…'}
      </p>
    </section>
  );
}
