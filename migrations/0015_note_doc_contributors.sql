-- Who wrote a document: everyone, not just the last person.
--
-- note_docs.updated_by only remembers the latest writer, and created_by only the
-- first. The notes page now lists every student who contributed under the title,
-- which is what a coach checking a portfolio entry, or a judge asking "who wrote
-- this", actually wants to know.
--
-- A CONTRIBUTION IS A CONTENT WRITE. Renaming a page or moving it in the tree is
-- not one, and neither is creating an empty page somebody else then fills in.
-- Both write paths record it in the same statement batch as the content: PUT
-- /api/notes/:id/content for REST teams, and NoteRoom.saveToD1 for live ones,
-- which remembers every member whose keystrokes reached the room since its last
-- save.
--
-- One row per (document, member), not one per save. first_at orders the list on
-- screen by who started writing, and last_at is there so the row is worth
-- updating rather than ignoring on a conflict.
--
-- Students AND adults are recorded. The page shows students only, because that
-- is what was asked for, but a mentor's edits are still facts about the
-- document, and a filter is cheaper to change later than missing history.
--
-- Same mechanics as every migration here: no semicolon inside a comment or a
-- string literal, no triggers.

CREATE TABLE note_doc_contributors (
  -- CASCADE from the document because these rows mean nothing without it. The
  -- normal delete is soft and leaves them, so a restored page keeps its byline.
  doc_id     TEXT NOT NULL REFERENCES note_docs(id) ON DELETE CASCADE,
  team_id    TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  -- CASCADE, not SET NULL: a row with no member is a contributor with no name,
  -- and the primary key cannot hold a NULL anyway. Members are normally archived
  -- through `status` rather than deleted, so a student who leaves stays credited.
  member_id  TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  first_at   INTEGER NOT NULL,
  last_at    INTEGER NOT NULL,
  PRIMARY KEY (doc_id, member_id)
);

-- GET /api/notes/:id reads one document's contributors in first_at order. The
-- primary key already leads with doc_id, so this only adds the sort.
CREATE INDEX idx_note_doc_contributors_doc
  ON note_doc_contributors(team_id, doc_id, first_at);

-- Backfill from the only attribution that exists so far. Best effort, and it can
-- only under-count: anybody who wrote in the middle of a page's history and was
-- neither its creator nor its latest writer is lost for good. Only pages with
-- some text, so an empty page nobody ever wrote in does not credit its creator.
-- updated_by also moves on a rename, which is the one way this over-counts.
INSERT OR IGNORE INTO note_doc_contributors
  (doc_id, team_id, member_id, first_at, last_at)
SELECT id, team_id, created_by, created_at, created_at
  FROM note_docs
 WHERE created_by IS NOT NULL AND content_text <> ''
   AND created_by IN (SELECT id FROM members)
;

INSERT INTO note_doc_contributors
  (doc_id, team_id, member_id, first_at, last_at)
SELECT id, team_id, updated_by, updated_at, updated_at
  FROM note_docs
 WHERE updated_by IS NOT NULL AND content_text <> ''
   AND updated_by IN (SELECT id FROM members)
    ON CONFLICT(doc_id, member_id) DO UPDATE SET last_at = excluded.last_at
;
