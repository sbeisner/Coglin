/**
 * Deciding whether a paste is markdown.
 *
 * Kept apart from the converter (lib/markdownToHtml.ts) on purpose: this runs on
 * every paste and is a handful of regexes, while the converter pulls in a parser
 * and is loaded only when this says yes.
 *
 * The cases that looked terrible before, and the reason each one reaches us:
 *  - A chat assistant's copy button, Obsidian, a terminal: plain text only.
 *  - VS Code: plain text plus HTML that is nothing but coloured monospace spans,
 *    so the default paste kept the colours and lost the structure.
 *
 * Rich HTML from a rendered page or Google Docs already carries real headings and
 * lists, and the browser's paste handles it well, so it is left alone.
 */

/** Lines that only mean something in markdown. Any one is enough. */
const BLOCK_SIGNALS = [
  /^#{1,6}\s+\S/m, // # Heading
  /^\s{0,3}[-*+]\s+\S/m, // - bullet
  /^\s{0,3}\d{1,9}[.)]\s+\S/m, // 1. numbered
  /^\s{0,3}>\s?\S/m, // > quote
  /^\s{0,3}(```|~~~)/m, // fenced code
  /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/m, // --- rule
  /^\s*\|.+\|\s*$/m, // | table |
];

/**
 * Inline markup that prose never contains by accident. Single `*emphasis*` is
 * deliberately missing: "5 * 3 * 2" is not italics.
 */
const INLINE_SIGNALS = [
  /\*\*[^*\n]+\*\*/, // **bold**
  /__[^_\n]+__/, // __bold__
  /~~[^~\n]+~~/, // ~~strike~~
  /`[^`\n]+`/, // `code`
  /\[[^\]\n]+\]\([^)\s]+\)/, // [link](url)
];

export function looksLikeMarkdown(text: string): boolean {
  if (!text.trim()) return false;
  return (
    BLOCK_SIGNALS.some((signal) => signal.test(text)) ||
    INLINE_SIGNALS.some((signal) => signal.test(text))
  );
}

/**
 * Tags that mean the HTML on the clipboard already has the structure we would
 * otherwise rebuild from the plain text.
 */
const STRUCTURAL_HTML =
  /<(?:h[1-6]|ul|ol|li|p|blockquote|table|strong|b|em|i|a|img)[\s>/]/i;

export function shouldPasteAsMarkdown({
  text,
  html,
  types,
}: {
  text: string;
  html: string;
  types: readonly string[];
}): boolean {
  if (!looksLikeMarkdown(text)) return false;
  // VS Code's HTML is syntax colouring, whatever it contains.
  if (types.includes('vscode-editor-data')) return true;
  return !html || !STRUCTURAL_HTML.test(html);
}
