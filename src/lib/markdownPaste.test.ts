import { describe, expect, it } from 'vitest';
import { looksLikeMarkdown, shouldPasteAsMarkdown } from './markdownPaste';
import { markdownToHtml } from './markdownToHtml';

describe('looksLikeMarkdown', () => {
  it.each([
    '# Agenda',
    'Notes\n- drivetrain\n- intake',
    '1. Cut the plate\n2. Drill it',
    '> quoted',
    '```\ncode\n```',
    'above\n---\nbelow',
    '| a | b |\n|---|---|\n| 1 | 2 |',
    'This is **important**',
    'see [the manual](https://example.com)',
    'run `npm test`',
  ])('says yes to %j', (text) => {
    expect(looksLikeMarkdown(text)).toBe(true);
  });

  it.each([
    '',
    '   ',
    'Just a sentence.',
    'Two lines\nof plain prose',
    '5 * 3 * 2 = 30',
    '#hashtag without a space',
    'v2.0 shipped',
  ])('says no to %j', (text) => {
    expect(looksLikeMarkdown(text)).toBe(false);
  });
});

describe('shouldPasteAsMarkdown', () => {
  const text = '# Plan\n- one\n- two';

  it('converts plain-text-only pastes', () => {
    expect(shouldPasteAsMarkdown({ text, html: '', types: ['text/plain'] })).toBe(true);
  });

  it('converts VS Code pastes despite their HTML', () => {
    expect(
      shouldPasteAsMarkdown({
        text,
        html: '<div><span style="color:#569cd6"># Plan</span></div><p>x</p>',
        types: ['text/plain', 'text/html', 'vscode-editor-data'],
      }),
    ).toBe(true);
  });

  it('converts when the HTML is only styled spans', () => {
    expect(
      shouldPasteAsMarkdown({
        text,
        html: '<div style="font-family: Menlo"><span># Plan</span><br></div>',
        types: ['text/plain', 'text/html'],
      }),
    ).toBe(true);
  });

  it('leaves rich HTML to the browser', () => {
    expect(
      shouldPasteAsMarkdown({
        text,
        html: '<h1>Plan</h1><ul><li>one</li></ul>',
        types: ['text/plain', 'text/html'],
      }),
    ).toBe(false);
  });

  it('leaves plain prose alone', () => {
    expect(
      shouldPasteAsMarkdown({ text: 'hello there', html: '', types: ['text/plain'] }),
    ).toBe(false);
  });
});

describe('markdownToHtml', () => {
  it('shifts headings down one rung and clamps at h3', () => {
    const html = markdownToHtml('# One\n## Two\n### Three\n#### Four');
    expect(html).toContain('<h2>One</h2>');
    expect(html).toContain('<h3>Two</h3>');
    expect(html).toContain('<h3>Three</h3>');
    expect(html).toContain('<h3>Four</h3>');
    expect(html).not.toMatch(/<h1|<h4/);
  });

  it('turns a GFM checklist into a TaskList', () => {
    const html = markdownToHtml('- [ ] order bearings\n- [x] **cut** plate');
    expect(html).toContain('<ul data-type="taskList">');
    expect(html).toContain('<li data-type="taskItem" data-checked="false">order bearings');
    expect(html).toContain('<li data-type="taskItem" data-checked="true"><strong>cut</strong> plate');
    expect(html).not.toContain('<input');
  });

  it('keeps the box as text in a list that mixes tasks and bullets', () => {
    const html = markdownToHtml('- [ ] task\n- plain');
    expect(html).not.toContain('data-type="taskList"');
    expect(html).toContain('[ ] task');
    expect(html).not.toContain('<input');
  });

  it('keeps ordinary lists, emphasis, code and links', () => {
    const html = markdownToHtml(
      '1. first\n2. second\n\n*em* ~~gone~~ `x`\n\n```ts\nconst a = 1;\n```\n\n[docs](https://example.com)',
    );
    expect(html).toContain('<ol>');
    expect(html).toContain('<em>em</em>');
    expect(html).toContain('<del>gone</del>');
    expect(html).toContain('<code>x</code>');
    expect(html).toContain('<pre><code class="language-ts">const a = 1;</code></pre>');
    expect(html).toContain('<a href="https://example.com">docs</a>');
  });

  it('keeps single line breaks', () => {
    expect(markdownToHtml('line one\nline two')).toContain('line one<br>line two');
  });

  it('shows raw HTML as text instead of rendering it', () => {
    const html = markdownToHtml('<img src=x onerror=alert(1)>\n\nhi <b>there</b>');
    expect(html).not.toMatch(/<img|<b>/);
    expect(html).toContain('&lt;img');
  });

  it('turns images into links, never <img>', () => {
    expect(markdownToHtml('![robot](https://example.com/r.png)')).toContain(
      '<a href="https://example.com/r.png">robot</a>',
    );
    expect(markdownToHtml('![local](./r.png)')).not.toContain('<img');
  });

  it('turns a table into a real table, header row and alignment included', () => {
    const html = markdownToHtml('| Part | Qty |\n|---|--:|\n| **Bolt** | 4 |');
    expect(html).toContain('<table>');
    expect(html).toContain('<th><p>Part</p></th>');
    expect(html).toContain('<th style="text-align: right"><p>Qty</p></th>');
    expect(html).toContain('<td><p><strong>Bolt</strong></p></td>');
    expect(html).toContain('<td style="text-align: right"><p>4</p></td>');
  });
});
