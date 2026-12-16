import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Search, X } from 'lucide-react';
import * as api from '@/lib/api';
import { formatLongDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/Skeleton';
import type { NoteAuthor, NoteSearchResult } from '@/types';

/** Radix Select cannot hold an empty value, so "anyone" needs a name. */
const ANYONE = '__anyone';

export interface NoteSearchQuery {
  q: string;
  /** A member id, or '' for anyone. */
  author: string;
}

export function isSearching({ q, author }: NoteSearchQuery): boolean {
  return q.trim() !== '' || author !== '';
}

/**
 * The search box and, for a coach or mentor, the author picker, above the tree.
 *
 * Controlled from routes/Notes.tsx, which swaps the tree for NoteSearchResults
 * while either is set. Notes stays mounted across document switches, so opening a
 * result and coming back keeps the search.
 */
export function NoteSearchBar({
  value,
  onChange,
  showAuthors,
  reloadKey,
}: {
  value: NoteSearchQuery;
  onChange: (next: NoteSearchQuery) => void;
  /** Coaches and mentors only; the server refuses `author` from anyone else. */
  showAuthors: boolean;
  /** Bumped when the tree reloads, so a new writer shows up in the picker. */
  reloadKey: number;
}) {
  const [authors, setAuthors] = useState<NoteAuthor[]>([]);

  useEffect(() => {
    if (!showAuthors) return;
    let cancelled = false;
    api
      .searchDocs({})
      .then((r) => {
        if (!cancelled) setAuthors(r.authors);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [showAuthors, reloadKey]);

  const students = authors.filter((a) => a.role === 'student');
  const adults = authors.filter((a) => a.role !== 'student');
  const label = (a: NoteAuthor) =>
    `${a.handle ?? a.display_name} · ${a.docs} ${a.docs === 1 ? 'page' : 'pages'}`;

  return (
    <div className="mb-4 space-y-2">
      <div className="relative">
        <Search
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
          aria-hidden
        />
        <input
          type="search"
          value={value.q}
          onChange={(event) => onChange({ ...value, q: event.target.value })}
          placeholder="Search notes"
          aria-label="Search notes"
          className="border-input bg-background focus-visible:ring-ring h-11 w-full rounded-md border pr-8 pl-8 text-sm [&::-webkit-search-cancel-button]:appearance-none focus-visible:ring-2 focus-visible:outline-none md:h-9"
        />
        {isSearching(value) && (
          <button
            type="button"
            aria-label="Clear the search"
            onClick={() => onChange({ q: '', author: '' })}
            className="text-muted-foreground hover:text-foreground absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center md:size-7"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>

      {showAuthors && (
        <Select
          value={value.author || ANYONE}
          onValueChange={(next) =>
            onChange({ ...value, author: next === ANYONE ? '' : next })
          }
        >
          <SelectTrigger aria-label="Written by" className="h-11 w-full md:h-9">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANYONE}>Written by anyone</SelectItem>
            {students.length > 0 && (
              <SelectGroup>
                <SelectLabel>Students</SelectLabel>
                {students.map((a) => (
                  <SelectItem key={a.member_id} value={a.member_id}>
                    {label(a)}
                  </SelectItem>
                ))}
              </SelectGroup>
            )}
            {adults.length > 0 && (
              <SelectGroup>
                <SelectLabel>Coaches and mentors</SelectLabel>
                {adults.map((a) => (
                  <SelectItem key={a.member_id} value={a.member_id}>
                    {label(a)}
                  </SelectItem>
                ))}
              </SelectGroup>
            )}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}

/**
 * The pages matching a search, newest edit first, each with an excerpt and who
 * wrote it. Typing is debounced, and a slow answer to an old query never
 * overwrites the answer to the current one.
 */
export function NoteSearchResults({
  query,
  activeDocId,
  showAdults,
}: {
  query: NoteSearchQuery;
  activeDocId: string | null;
  /** Coaches and mentors see adult writers too; everyone else sees students, as the byline does. */
  showAdults: boolean;
}) {
  const [state, setState] = useState<
    | { status: 'loading' }
    | { status: 'error' }
    | { status: 'ready'; results: NoteSearchResult[]; truncated: boolean }
  >({ status: 'loading' });
  const latest = useRef(0);

  useEffect(() => {
    const ticket = ++latest.current;
    setState((prev) => (prev.status === 'ready' ? prev : { status: 'loading' }));
    const timer = setTimeout(() => {
      api
        .searchDocs({ q: query.q.trim(), author: query.author })
        .then((r) => {
          if (ticket === latest.current) {
            setState({ status: 'ready', results: r.results, truncated: r.truncated });
          }
        })
        .catch(() => {
          if (ticket === latest.current) setState({ status: 'error' });
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [query.q, query.author]);

  if (state.status === 'loading') return <Skeleton className="h-40" />;
  if (state.status === 'error') {
    return (
      <p role="alert" className="text-destructive px-2 text-sm">
        Search did not work. Try again.
      </p>
    );
  }
  if (state.results.length === 0) {
    return <p className="text-muted-foreground px-2 text-sm">No pages match.</p>;
  }

  return (
    <div>
      <p className="text-muted-foreground mb-2 px-2 text-xs" aria-live="polite">
        {state.truncated
          ? `The ${state.results.length} most recently edited matches`
          : `${state.results.length} ${state.results.length === 1 ? 'page' : 'pages'}`}
      </p>
      <ul className="space-y-1">
        {state.results.map((result) => (
          <ResultRow
            key={result.id}
            result={result}
            q={query.q.trim()}
            active={result.id === activeDocId}
            showAdults={showAdults}
          />
        ))}
      </ul>
    </div>
  );
}

function ResultRow({
  result,
  q,
  active,
  showAdults,
}: {
  result: NoteSearchResult;
  q: string;
  active: boolean;
  showAdults: boolean;
}) {
  const writers = result.contributors.filter((c) => showAdults || c.role === 'student');
  return (
    <li>
      <Link
        to={`/app/notes/${result.id}`}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'hover:bg-muted block rounded-md px-2 py-2 text-sm',
          active && 'bg-muted',
        )}
      >
        <span className="block font-medium">
          <Highlight text={result.title || 'Untitled'} q={q} />
        </span>
        <span className="text-muted-foreground block text-xs">
          {result.meeting_title
            ? `${result.meeting_title}${result.meeting_starts_at ? ` · ${formatLongDate(result.meeting_starts_at)}` : ''}`
            : `Edited ${formatLongDate(result.updated_at)}`}
        </span>
        {result.excerpt && (
          <span className="text-muted-foreground mt-1 line-clamp-2 text-xs">
            <Highlight text={result.excerpt} q={q} />
          </span>
        )}
        {writers.length > 0 && (
          <span className="mt-1 block text-xs">
            <span className="text-muted-foreground">By </span>
            {writers.map((w, i) => (
              <span key={w.member_id}>
                <span
                  className={cn(w.role === 'student' ? 'text-foreground' : 'text-muted-foreground')}
                  title={w.display_name}
                >
                  {w.handle ?? w.display_name}
                </span>
                {i < writers.length - 1 && ', '}
              </span>
            ))}
          </span>
        )}
      </Link>
    </li>
  );
}

/** The text with every case-insensitive occurrence of `q` marked. */
function Highlight({ text, q }: { text: string; q: string }) {
  const parts = useMemo(() => {
    if (!q) return [text];
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return text.split(new RegExp(`(${escaped})`, 'gi'));
  }, [text, q]);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="bg-primary/25 text-foreground rounded-sm">
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}
