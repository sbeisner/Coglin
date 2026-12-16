import { Node as PMNode } from '@tiptap/pm/model';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { docSchema } from '../../shared/docSchema';
import {
  buildTable,
  markdownTableTransaction,
  parseSeparatorRow,
  parseTableRow,
} from './markdownTable';

const schema = docSchema();

/** A document of plain paragraphs, with the caret at the end of paragraph `at`. */
function stateWith(lines: string[], at = lines.length - 1): EditorState {
  const doc = PMNode.fromJSON(schema, {
    type: 'doc',
    content: lines.map((text) =>
      text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' },
    ),
  });
  let pos = 0;
  for (let i = 0; i < at; i++) pos += doc.child(i).nodeSize;
  pos += 1 + doc.child(at).content.size;
  return EditorState.create({ doc, selection: TextSelection.create(doc, pos) });
}

describe('parseTableRow', () => {
  it.each([
    ['| Part | Qty |', ['Part', 'Qty']],
    ['Part | Qty', ['Part', 'Qty']],
    ['| Part | Qty', ['Part', 'Qty']],
    ['| only |', ['only']],
    ['|  a  |  |  c |', ['a', '', 'c']],
    ['| a \\| b | c |', ['a | b', 'c']],
    // A trailing pipe alone is enough to make a one-cell row, as in GFM.
    ['just one|', ['just one']],
  ])('splits %j', (line, cells) => {
    expect(parseTableRow(line)).toEqual(cells);
  });

  it.each(['no pipes here', '|', ''])('rejects %j', (line) => {
    expect(parseTableRow(line)).toBeNull();
  });
});

describe('parseSeparatorRow', () => {
  it('reads the alignment of every column', () => {
    expect(parseSeparatorRow('| --- | :-- | :-: | --: |')).toEqual([
      null,
      'left',
      'center',
      'right',
    ]);
    expect(parseSeparatorRow('|-|-|')).toEqual([null, null]);
  });

  it.each(['| a | b |', '| --- | b |', '---', '| -- - |'])('rejects %j', (line) => {
    expect(parseSeparatorRow(line)).toBeNull();
  });
});

describe('typing a markdown table', () => {
  it('turns a header line and a separator line into a table on Enter', () => {
    const tr = markdownTableTransaction(stateWith(['| Part | Qty |', '|---|--:|']));
    expect(tr).not.toBeNull();
    const json = tr!.doc.toJSON();

    expect(json.content[0].type).toBe('table');
    const [header, body] = json.content[0].content;
    expect(header.content.map((c: { type: string }) => c.type)).toEqual([
      'tableHeader',
      'tableHeader',
    ]);
    expect(header.content[0].content[0].content[0].text).toBe('Part');
    expect(header.content[1].attrs.align).toBe('right');
    expect(body.content.map((c: { type: string }) => c.type)).toEqual([
      'tableCell',
      'tableCell',
    ]);
    // Something to type into below a table that ends the page.
    expect(json.content[1]).toEqual({ type: 'paragraph' });
    // The caret waits in the first body cell.
    const $caret = tr!.selection.$from;
    expect($caret.node(-1).type.name).toBe('tableCell');
    expect($caret.node(-2)).toBe(tr!.doc.child(0).child(1));
  });

  it('adds no trailing paragraph when the table is not last', () => {
    const tr = markdownTableTransaction(stateWith(['| a | b |', '| - | - |', 'after'], 1));
    const json = tr!.doc.toJSON();
    expect(json.content.map((n: { type: string }) => n.type)).toEqual(['table', 'paragraph']);
    expect(json.content[1].content[0].text).toBe('after');
  });

  it('keeps the text above the header line', () => {
    const tr = markdownTableTransaction(stateWith(['Parts', '| a | b |', '| - | - |']));
    expect(tr!.doc.child(0).textContent).toBe('Parts');
    expect(tr!.doc.child(1).type.name).toBe('table');
  });

  it.each([
    ['a separator with no header line', ['| - | - |']],
    ['a header and separator of different widths', ['| a | b | c |', '| - | - |']],
    ['a header line on its own', ['| a | b |']],
    ['a separator under ordinary prose', ['hello world', '| - | - |']],
  ])('leaves Enter alone for %s', (_name, lines) => {
    expect(markdownTableTransaction(stateWith(lines))).toBeNull();
  });

  it('leaves Enter alone when the caret is not at the end of the separator', () => {
    const state = stateWith(['| a | b |', '| - | - |']);
    const moved = state.apply(
      state.tr.setSelection(TextSelection.create(state.doc, state.selection.from - 2)),
    );
    expect(markdownTableTransaction(moved)).toBeNull();
  });

  it('does not build a table inside a table cell', () => {
    const table = buildTable(schema, ['x', 'y'], [null, null]);
    const cellJson = table.toJSON();
    // Put "| a | b |" and "| - | - |" inside the first body cell.
    cellJson.content[1].content[0].content = [
      { type: 'paragraph', content: [{ type: 'text', text: '| a | b |' }] },
      { type: 'paragraph', content: [{ type: 'text', text: '| - | - |' }] },
    ];
    const doc = PMNode.fromJSON(schema, { type: 'doc', content: [cellJson] });
    let caret = -1;
    doc.descendants((node, pos) => {
      if (node.isTextblock && node.textContent === '| - | - |') caret = pos + 1 + node.content.size;
    });
    const state = EditorState.create({ doc, selection: TextSelection.create(doc, caret) });
    expect(markdownTableTransaction(state)).toBeNull();
  });
});
