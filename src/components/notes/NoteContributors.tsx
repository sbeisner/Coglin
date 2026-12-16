import { Users } from 'lucide-react';
import type { NoteContributor } from '@/types';

/**
 * The students who wrote this page, by login handle, under its title.
 *
 * Handles rather than display names because that is how students know each
 * other in Coglin (it is what they sign in with), with the full name one hover
 * away. A member with no handle falls back to their name instead of vanishing.
 *
 * Renders nothing until somebody has written, so a fresh page is not headed by
 * an empty "Written by".
 */
export function NoteContributors({ contributors }: { contributors: NoteContributor[] }) {
  if (contributors.length === 0) return null;
  return (
    <p className="text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
      <Users className="size-4 shrink-0" aria-hidden />
      <span>Written by</span>
      {contributors.map((person, i) => (
        <span key={person.member_id}>
          <span className="text-foreground font-medium" title={person.display_name}>
            {person.handle ?? person.display_name}
          </span>
          {i < contributors.length - 1 && ','}
        </span>
      ))}
    </p>
  );
}
