import { Marked, type Tokens } from 'marked';

/**
 * Markdown to the HTML the note editor's schema knows how to read.
 *
 * Loaded lazily by DocEditor's paste handler, only once lib/markdownPaste.ts has
 * decided a paste is markdown. The output is handed to ProseMirror's own paste
 * path, so anything the schema has no node for is flattened to text there rather
 * than here — this file only shapes the cases where the default HTML would land
 * wrong:
 *
 *  - Headings shift down one rung, exactly as typing "# " does
 *    (shared/docSchema.ts ShiftedHeading): a note never out-ranks the page's h1.
 *  - Task lists use TaskList's data attributes, not GFM's disabled checkboxes.
 *  - Images become links. A note image is an uploaded media id; a hotlinked URL
 *    would render as an empty frame.
 *  - Raw HTML in the markdown shows as text. It was text in the source.
 *  - Tables keep their column alignment as an inline text-align, which is the
 *    one form the table cell's `align` attribute reads back.
 */

let inTaskList = false;

const marked = new Marked({
  gfm: true,
  // What was on separate lines stays on separate lines. Pasting from a chat or
  // a terminal, a line break is almost always meant.
  breaks: true,
  async: false,
  renderer: {
    heading({ tokens, depth }) {
      const level = Math.min(depth + 1, 3);
      return `<h${level}>${this.parser.parseInline(tokens)}</h${level}>\n`;
    },

    list(token) {
      if (token.items.length === 0 || !token.items.every((item) => item.task)) {
        return false;
      }
      inTaskList = true;
      try {
        const items = token.items
          .map(
            (item) =>
              `<li data-type="taskItem" data-checked="${item.checked ? 'true' : 'false'}">${this.parser.parse(item.tokens)}</li>`,
          )
          .join('');
        return `<ul data-type="taskList">${items}</ul>\n`;
      } finally {
        inTaskList = false;
      }
    },

    checkbox({ checked }) {
      // In a task list the <li> carries the state. In a list that mixes tasks
      // and plain bullets, keep the box as text rather than lose it.
      if (inTaskList) return '';
      return checked ? '[x] ' : '[ ] ';
    },

    code({ text, lang }) {
      // marked's own version ends the code with a newline, which ProseMirror
      // keeps as an empty last line in the block.
      const language = lang?.match(/^\S+/)?.[0];
      const attr = language ? ` class="language-${escapeHtml(language)}"` : '';
      return `<pre><code${attr}>${escapeHtml(text)}</code></pre>\n`;
    },

    html({ text }) {
      return escapeHtml(text);
    },

    image({ href, text }) {
      if (/^https?:\/\//i.test(href)) {
        return `<a href="${escapeHtml(href)}">${escapeHtml(text || href)}</a>`;
      }
      return escapeHtml(text);
    },

    table(token: Tokens.Table) {
      const cell = (tag: 'th' | 'td', c: Tokens.TableCell) => {
        const style = c.align ? ` style="text-align: ${c.align}"` : '';
        // Wrapped in a paragraph because a cell's content is `block+`: bare
        // inline text would still parse, but this keeps a bold or a link inside
        // the cell instead of letting ProseMirror's fixer guess.
        return `<${tag}${style}><p>${this.parser.parseInline(c.tokens)}</p></${tag}>`;
      };
      const header = `<tr>${token.header.map((c) => cell('th', c)).join('')}</tr>`;
      const rows = token.rows
        .map((cells) => `<tr>${cells.map((c) => cell('td', c)).join('')}</tr>`)
        .join('');
      return `<table><tbody>${header}${rows}</tbody></table>\n`;
    },
  },
});

export function markdownToHtml(markdown: string): string {
  return marked.parse(markdown, { async: false });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
