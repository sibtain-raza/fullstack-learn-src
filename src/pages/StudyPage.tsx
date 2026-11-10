import { useRef, useState } from 'react';
import { findLesson } from '../content';
import { useProgress } from '../lib/progress';
import { lessonHref } from '../lib/router';

export function StudyPage() {
  const { state, toggleBookmark, dueKeys, exportJson, importJson } = useProgress();
  const [noteQuery, setNoteQuery] = useState('');
  const [backupMessage, setBackupMessage] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const due = dueKeys().length;
  const scheduled = Object.keys(state.srs).length;
  const mastered = Object.values(state.srs).filter((slot) => slot.box >= 4).length;

  const saved = Object.entries(state.bookmarks)
    .sort((a, b) => b[1].localeCompare(a[1]))
    .map(([id]) => findLesson(id))
    .filter((found): found is NonNullable<typeof found> => Boolean(found));

  const needle = noteQuery.trim().toLowerCase();
  const notes = Object.entries(state.notes)
    .map(([id, text]) => ({ id, text, found: findLesson(id) }))
    .filter((item) => item.found)
    .filter(
      (item) =>
        !needle ||
        item.text.toLowerCase().includes(needle) ||
        item.found!.lesson.title.toLowerCase().includes(needle),
    );

  function download() {
    const blob = new Blob([exportJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `jvm-path-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setBackupMessage('Backup downloaded.');
  }

  async function restore(file: File | undefined) {
    if (!file) return;
    if (!window.confirm('Replace the progress on this device with the backup?')) return;
    const error = importJson(await file.text());
    setBackupMessage(error ?? 'Backup restored.');
    if (fileInput.current) fileInput.current.value = '';
  }

  return (
    <div className="study-page">
      <header className="lesson-header">
        <p className="eyebrow">Study list</p>
        <h1 className="lesson-title">Saved lessons and review</h1>
        <p className="lesson-summary">
          Bookmark lessons you want to come back to. Quiz questions you answer are scheduled for
          spaced review, and anything you miss comes back sooner.
        </p>
      </header>

      <section className="lesson-section" aria-labelledby="saved-title">
        <h2 id="saved-title">Bookmarked lessons ({saved.length})</h2>
        {saved.length === 0 ? (
          <p className="study-empty">
            Nothing saved yet. Use the “Bookmark” button on any lesson.
          </p>
        ) : (
          <ul className="study-list">
            {saved.map(({ lesson, track }) => (
              <li key={lesson.id} className={`study-item accent-${track.accent}`}>
                <a href={lessonHref(lesson.id)}>
                  <strong>{lesson.title}</strong>
                  <span>
                    {track.title} · {lesson.minutes} min
                  </span>
                </a>
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onClick={() => toggleBookmark(lesson.id)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="lesson-section" aria-labelledby="review-title">
        <h2 id="review-title">Daily review</h2>
        <p>
          <strong>{due}</strong> due now · {scheduled} scheduled · {mastered} well known (answered right
          four times running).
        </p>
        <a className="btn btn-primary" href="#/review">
          {due > 0 ? `Review ${Math.min(due, 10)} due now` : 'Open daily review'}
        </a>
      </section>

      <section className="lesson-section" aria-labelledby="notes-list-title">
        <h2 id="notes-list-title">My notes ({Object.keys(state.notes).length})</h2>
        {Object.keys(state.notes).length === 0 ? (
          <p className="study-empty">No notes yet. Use the “My notes” box at the end of any lesson.</p>
        ) : (
          <>
            <input
              className="search-input notes-search"
              type="search"
              placeholder="Search your notes…"
              aria-label="Search your notes"
              value={noteQuery}
              onChange={(event) => setNoteQuery(event.target.value)}
            />
            {notes.length === 0 ? <p className="study-empty">No notes match.</p> : null}
            {notes.map((item) => (
              <div className="note-card" key={item.id}>
                <a href={lessonHref(item.id)}>
                  <strong>{item.found!.lesson.title}</strong>
                </a>
                <p>{item.text}</p>
              </div>
            ))}
          </>
        )}
      </section>

      <section className="lesson-section" aria-labelledby="backup-title">
        <h2 id="backup-title">Backup and transfer</h2>
        <p>
          Your progress, notes and attempts live only in this browser. Download a backup to keep it
          safe or move it to another device, then restore it there.
        </p>
        <div className="exercise-actions">
          <button type="button" className="btn btn-ghost btn-small" onClick={download}>
            Download backup
          </button>
          <label className="btn btn-ghost btn-small backup-restore">
            Restore from file
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              onChange={(event) => void restore(event.target.files?.[0])}
            />
          </label>
        </div>
        {backupMessage ? (
          <p className="exercise-attempt-note" role="status">
            {backupMessage}
          </p>
        ) : null}
      </section>
    </div>
  );
}
