CREATE TABLE habits (
    id            INTEGER PRIMARY KEY,
    name          TEXT    NOT NULL,
    emoji         TEXT    NOT NULL DEFAULT '',
    color         TEXT    NOT NULL DEFAULT '',
    kind          TEXT    NOT NULL,
    target        INTEGER NOT NULL,
    unit          TEXT    NOT NULL DEFAULT '',
    schedule_json TEXT    NOT NULL,
    start_date    TEXT    NOT NULL,
    archived      INTEGER NOT NULL DEFAULT 0,
    position      INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE entries (
    habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    date     TEXT    NOT NULL,
    value    INTEGER NOT NULL,
    note     TEXT    NOT NULL DEFAULT '',
    PRIMARY KEY (habit_id, date)
);

CREATE INDEX entries_by_date ON entries(date);
