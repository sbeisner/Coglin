/**
 * Typing a markdown table and getting a real one.
 *
 * The rest of the markdown ladder is input rules that fire on a keystroke: "- "
 * is a bullet the moment the space lands. A table cannot work that way, because
 * a header row on its own ("| Part | Qty |") is also a perfectly ordinary line of
 * text, and markdown itself does not call it a table until the separator row
 * under it ("|---|---|") says so. So the trigger is the same one GFM uses: a
 * header line, then a separator line with the same number of columns, then
 * Enter. Both lines turn into a table with one empty body row, and the caret
 * lands in its first cell, ready for Tab to walk the row.
 *
 * Kept free of React and the DOM so the conversion can be tested against a bare
 * EditorState under workerd, which has no document to mount an editor in.
 */
import { Extension } from '@tiptap/core';
import { Fragment, type Node as PMNode, type Schema } from '@tiptap/pm/model';
import {
  type EditorState,
  TextSelection,
  type Transaction,
} from '@tiptap/pm/state';

export type ColumnAlign = 'left' | 'center' | 'right' | null;

/**
 * Split one markdown table line into its cells, or null if it is not one.
 *
 * Leading and trailing pipes are optional, as GFM has them, but a line with
 * neither must have at least two cells: "a | b" is a row, "a" is a sentence.
 * An escaped pipe ("\|") stays in the cell as a literal pipe.
 */
export function parseTableRow(line: string): string[] | null {
  const text = line.trim();
  if (!text.includes('|')) return null;

  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\' && text[i + 1] === '|') {
      current += '|';
      i++;
    } else if (ch === '|') {
      cells.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current);

  const leading = text.startsWith('|');
  const trailing = text.endsWith('|') && !text.endsWith('\\|');
  if (leading) cells.shift();
  if (trailing) cells.pop();
  if (cells.length === 0) return null;
  if (!leading && !trailing && cells.length < 2) return null;
  return cells.map((cell) => cell.trim());
}

/**
 * The column alignments a separator row declares, or null if the line is not a
 * separator. ":--" is left, ":-:" centre, "--:" right, and "---" none.
 */
export function parseSeparatorRow(line: string): ColumnAlign[] | null {
  const cells = parseTableRow(line);
  if (!cells) return null;
  const aligns: ColumnAlign[] = [];
  for (const cell of cells) {
    if (!/^:?-+:?$/.test(cell)) return null;
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    aligns.push(left && right ? 'center' : right ? 'right' : left ? 'left' : null);
  }
  return aligns;
}

/**
 * A table with `header` as its header row and `bodyRows` empty rows below it.
 * Also used by the "Insert table" button, which passes blank header text.
 */
export function buildTable(
  schema: Schema,
  header: string[],
  aligns: ColumnAlign[],
  bodyRows = 1,
): PMNode {
  const { table, tableRow, tableHeader, tableCell, paragraph } = schema.nodes;
  const cell = (type: typeof tableCell, text: string, align: ColumnAlign) =>
    type.create({ align }, paragraph.create(null, text ? schema.text(text) : null));

  const rows = [
    tableRow.create(
      null,
      header.map((text, i) => cell(tableHeader, text, aligns[i] ?? null)),
    ),
  ];
  for (let r = 0; r < bodyRows; r++) {
    rows.push(
      tableRow.create(
        null,
        header.map((_, i) => cell(tableCell, '', aligns[i] ?? null)),
      ),
    );
  }
  return table.create(null, rows);
}

/**
 * The transaction that turns "header line, separator line, caret at the end" into
 * a table, or null when the caret is anywhere else and Enter should do what it
 * always does.
 */
export function markdownTableTransaction(state: EditorState): Transaction | null {
  const { selection, schema } = state;
  if (!selection.empty || !schema.nodes.table) return null;

  const $from = selection.$from;
  const separator = $from.parent;
  if (separator.type !== schema.nodes.paragraph) return null;
  if ($from.parentOffset !== separator.content.size) return null;
  // Not inside an existing table: a table in a cell is not something this editor
  // offers, and the cell's own Enter is a new line.
  for (let d = $from.depth; d > 0; d--) {
    if ($from.node(d).type.spec.tableRole) return null;
  }

  const aligns = parseSeparatorRow(separator.textContent);
  if (!aligns) return null;

  const container = $from.node(-1);
  const index = $from.index(-1);
  if (index === 0) return null;
  const headerLine = container.child(index - 1);
  if (headerLine.type !== schema.nodes.paragraph) return null;
  const header = parseTableRow(headerLine.textContent);
  if (!header || header.length !== aligns.length) return null;

  const table = buildTable(schema, header, aligns);
  // A table that ends the document leaves nowhere to click below it, so give it
  // a paragraph to land in. The gap cursor reaches that spot too, but nobody
  // knows the gap cursor exists.
  const isLast = index === container.childCount - 1;
  const replacement = isLast
    ? Fragment.from([table, schema.nodes.paragraph.create()])
    : Fragment.from(table);
  if (!container.canReplace(index - 1, index + 1, replacement)) return null;

  const start = $from.before() - headerLine.nodeSize;
  const tr = state.tr.replaceWith(start, $from.after(), replacement);
  // Into the first body cell: past the table's open token, the whole header row,
  // then the body row, cell and paragraph open tokens.
  const caret = start + 1 + table.child(0).nodeSize + 3;
  tr.setSelection(TextSelection.create(tr.doc, caret));
  return tr.scrollIntoView();
}

export const MarkdownTableInput = Extension.create({
  name: 'markdownTableInput',
  // Ahead of the list items' Enter and the core keymap, which would otherwise
  // split the paragraph before this ever saw the keystroke.
  priority: 200,

  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const tr = markdownTableTransaction(editor.state);
        if (!tr) return false;
        editor.view.dispatch(tr);
        return true;
      },
    };
  },
});
