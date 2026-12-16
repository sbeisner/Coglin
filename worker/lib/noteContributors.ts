/**
 * Who has written in a note document (migrations/0015).
 *
 * Both content write paths come through here: PUT /api/notes/:id/content and
 * NoteRoom.saveToD1. Each hands back statements rather than running them, so a
 * caller can put them in the same D1 batch as the write they describe.
 */

export interface NoteContributor {
  member_id: string;
  /** The student login handle. Null only for a member who never had one. */
  handle: string | null;
  display_name: string;
}

/** One upsert per member. Empty ids are dropped: a socket with no member header. */
export function recordContributors(
  db: D1Database,
  teamId: string,
  docId: string,
  memberIds: Iterable<string>,
  now: number,
): D1PreparedStatement[] {
  const unique = new Set([...memberIds].filter((id) => id.length > 0));
  return [...unique].map((memberId) =>
    db
      .prepare(
        // The SELECT makes the team check part of the write: a member id from
        // another team (which nothing should ever produce) inserts nothing
        // instead of crediting a stranger.
        `INSERT INTO note_doc_contributors
           (doc_id, team_id, member_id, first_at, last_at)
         SELECT ?, ?, id, ?, ? FROM members WHERE id = ? AND team_id = ?
             ON CONFLICT(doc_id, member_id) DO UPDATE SET last_at = excluded.last_at`,
      )
      .bind(docId, teamId, now, now, memberId, teamId),
  );
}

/**
 * The students who have written in a document, in the order they started.
 *
 * Students only, which is what the notes page shows. Archived students stay:
 * leaving the team does not unwrite what somebody wrote.
 */
export async function studentContributors(
  db: D1Database,
  teamId: string,
  docId: string,
): Promise<NoteContributor[]> {
  const { results } = await db
    .prepare(
      `SELECT m.id AS member_id, m.handle AS handle, m.display_name AS display_name
         FROM note_doc_contributors c
         JOIN members m ON m.id = c.member_id AND m.team_id = c.team_id
        WHERE c.team_id = ? AND c.doc_id = ? AND m.role = 'student'
        ORDER BY c.first_at, m.display_name`,
    )
    .bind(teamId, docId)
    .all<NoteContributor>();
  return results;
}
