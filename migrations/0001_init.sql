-- MechLab inventory schema (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS labs (
    code        TEXT PRIMARY KEY,
    created_at  TEXT NOT NULL,
    created_by  TEXT
);

-- One table for all four modules: equipment, teaching, faulty, writeoff.
-- Columns a module does not use stay as empty strings.
CREATE TABLE IF NOT EXISTS items (
    id            TEXT PRIMARY KEY,
    lab           TEXT NOT NULL,
    module        TEXT NOT NULL CHECK (module IN ('equipment', 'teaching', 'faulty', 'writeoff')),
    code          TEXT NOT NULL DEFAULT '',
    name          TEXT NOT NULL,
    po_no         TEXT NOT NULL DEFAULT '',
    qty_unit      TEXT NOT NULL DEFAULT '',
    problem       TEXT NOT NULL DEFAULT '',
    reported_date TEXT NOT NULL DEFAULT '',
    status        TEXT NOT NULL DEFAULT '',
    reason        TEXT NOT NULL DEFAULT '',
    remarks       TEXT NOT NULL DEFAULT '',
    has_image     INTEGER NOT NULL DEFAULT 0,
    version       INTEGER NOT NULL DEFAULT 1,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL,
    updated_by    TEXT
);
CREATE INDEX IF NOT EXISTS idx_items_lab_module ON items (lab, module);
CREATE INDEX IF NOT EXISTS idx_items_code ON items (code);

-- Images are kept apart from items so list queries stay small.
-- Both are compressed JPEG data URLs made in the browser.
CREATE TABLE IF NOT EXISTS images (
    item_id  TEXT PRIMARY KEY,
    thumb    TEXT NOT NULL,
    full     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS logs (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    ts        TEXT NOT NULL,
    lab       TEXT,
    category  TEXT,
    action    TEXT,
    details   TEXT,
    user      TEXT
);
CREATE INDEX IF NOT EXISTS idx_logs_ts ON logs (ts);
