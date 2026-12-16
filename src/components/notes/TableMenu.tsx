import type { Editor } from '@tiptap/react';
import { useEditorState } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import {
  BetweenHorizontalEnd,
  BetweenHorizontalStart,
  BetweenVerticalEnd,
  BetweenVerticalStart,
  Columns3,
  Rows3,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * The row and column controls, floating over a table while the caret is in it.
 *
 * Tab and Shift-Tab already walk the cells, and Tab in the last cell adds a row,
 * which covers the common case of filling a parts list top to bottom. Everything
 * else (a column, a row in the middle, getting rid of one) has no keystroke a
 * student would guess, so it lives here, out of the way until it is relevant.
 *
 * Anchored to the table rather than the caret, so the bar holds still while
 * somebody tabs across a row. A table taller than the screen whose top has
 * scrolled away would park the bar off screen with it, so then it follows the
 * row being edited instead.
 */
export function TableMenu({ editor }: { editor: Editor }) {
  const can = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      addRow: e.can().addRowAfter(),
      addColumn: e.can().addColumnAfter(),
      deleteRow: e.can().deleteRow(),
      deleteColumn: e.can().deleteColumn(),
      toggleHeader: e.can().toggleHeaderRow(),
    }),
  });

  const actions: {
    label: string;
    icon: LucideIcon;
    run: () => boolean;
    enabled: boolean;
    danger?: boolean;
  }[] = [
    {
      label: 'Add a row above',
      icon: BetweenHorizontalStart,
      run: () => editor.chain().focus().addRowBefore().run(),
      enabled: can.addRow,
    },
    {
      label: 'Add a row below',
      icon: BetweenHorizontalEnd,
      run: () => editor.chain().focus().addRowAfter().run(),
      enabled: can.addRow,
    },
    {
      label: 'Add a column to the left',
      icon: BetweenVerticalStart,
      run: () => editor.chain().focus().addColumnBefore().run(),
      enabled: can.addColumn,
    },
    {
      label: 'Add a column to the right',
      icon: BetweenVerticalEnd,
      run: () => editor.chain().focus().addColumnAfter().run(),
      enabled: can.addColumn,
    },
    {
      label: 'Delete this row',
      icon: Rows3,
      run: () => editor.chain().focus().deleteRow().run(),
      enabled: can.deleteRow,
      danger: true,
    },
    {
      label: 'Delete this column',
      icon: Columns3,
      run: () => editor.chain().focus().deleteColumn().run(),
      enabled: can.deleteColumn,
      danger: true,
    },
    {
      label: 'Delete the table',
      icon: Trash2,
      run: () => editor.chain().focus().deleteTable().run(),
      enabled: true,
      danger: true,
    },
  ];

  return (
    <BubbleMenu
      editor={editor}
      pluginKey="tableMenu"
      shouldShow={({ editor: e }) => e.isEditable && e.isActive('table')}
      getReferencedVirtualElement={() => tableAnchor(editor)}
      options={{ placement: 'top-start', offset: 6, flip: true, shift: { padding: 8 } }}
      className="border-border bg-popover text-popover-foreground z-30 flex flex-wrap items-center gap-0.5 rounded-md border p-0.5 shadow-md"
    >
      {actions.map(({ label, icon: Icon, run, enabled, danger }, i) => (
        <button
          key={label}
          type="button"
          title={label}
          aria-label={label}
          disabled={!enabled}
          // mousedown, not click, keeps the caret in the cell: a click would
          // blur the editor first, and the commands need the selection.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => run()}
          className={cn(
            'focus-visible:ring-ring flex size-11 items-center justify-center rounded-sm focus-visible:ring-2 focus-visible:outline-none disabled:opacity-40 md:size-8',
            danger
              ? 'text-muted-foreground hover:bg-destructive/10 hover:text-destructive'
              : 'hover:bg-muted',
            // A hairline between the add group and the delete group.
            i === 4 && 'border-border ml-0.5 border-l',
          )}
        >
          <Icon className="size-4" aria-hidden />
        </button>
      ))}
      <button
        type="button"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor.chain().focus().toggleHeaderRow().run()}
        disabled={!can.toggleHeader}
        className="hover:bg-muted focus-visible:ring-ring border-border ml-0.5 flex min-h-11 items-center rounded-sm border-l px-2 text-xs focus-visible:ring-2 focus-visible:outline-none disabled:opacity-40 md:min-h-8"
      >
        Header row
      </button>
    </BubbleMenu>
  );
}

/** The table the caret is in, or its current row once the table's top is off screen. */
function tableAnchor(editor: Editor): { getBoundingClientRect: () => DOMRect } | null {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name !== 'table') continue;
    const tableDom = editor.view.nodeDOM($from.before(depth));
    if (!(tableDom instanceof HTMLElement)) return null;
    const rowDom = editor.view.nodeDOM($from.before(depth + 1));
    return {
      getBoundingClientRect: () => {
        const rect = tableDom.getBoundingClientRect();
        if (rect.top >= 0 || !(rowDom instanceof HTMLElement)) return rect;
        return rowDom.getBoundingClientRect();
      },
    };
  }
  return null;
}
