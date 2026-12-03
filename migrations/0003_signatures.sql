-- Hand-drawn signatures on a faulty report, one per sign-off box of the form:
-- reporter (Lab Staff), verify_before / verify_after (Lab Officer / Academic Staff), approve (Associate Dean).
-- Kept out of items so the shared data download stays small.
CREATE TABLE IF NOT EXISTS signatures (
    item_id   TEXT NOT NULL,
    slot      TEXT NOT NULL CHECK (slot IN ('reporter', 'verify_before', 'verify_after', 'approve')),
    name      TEXT NOT NULL DEFAULT '',
    image     TEXT NOT NULL,
    signed_at TEXT NOT NULL,
    signed_by TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (item_id, slot)
);
