// Inline styles are stored as Markdown inside a block's text, so notes export as plain Markdown with nothing lost.

export type Span =
  | { kind: "text" | "bold" | "italic" | "mark" | "strike" | "code"; text: string }
  | { kind: "link"; text: string; href: string }
  | { kind: "wiki"; text: string };

// shortcut: no nesting (bold inside a link shows its stars); upgrade to a real Markdown parser if people need nesting.
const RE =
  /`([^`]+)`|\*\*(.+?)\*\*|==(.+?)==|~~(.+?)~~|(?<![*\w])\*(?!\s)([^*]+?)\*(?!\*)|\[\[([^[\]]+)\]\]|\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)|((?:https?:\/\/)[^\s<>]+[^\s<>.,;:!?)\]'"])/g;

export function parseInline(text: string): Span[] {
  const out: Span[] = [];
  let last = 0;
  for (const m of text.matchAll(RE)) {
    if (m.index > last) out.push({ kind: "text", text: text.slice(last, m.index) });
    const [, code, bold, mark, strike, italic, wiki, label, href, bare] = m;
    if (code !== undefined) out.push({ kind: "code", text: code });
    else if (bold !== undefined) out.push({ kind: "bold", text: bold });
    else if (mark !== undefined) out.push({ kind: "mark", text: mark });
    else if (strike !== undefined) out.push({ kind: "strike", text: strike });
    else if (italic !== undefined) out.push({ kind: "italic", text: italic });
    else if (wiki !== undefined) out.push({ kind: "wiki", text: wiki.trim() });
    else if (label !== undefined) out.push({ kind: "link", text: label, href });
    else out.push({ kind: "link", text: bare, href: bare });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
}

export const hasInline = (text: string) => parseInline(text).some((s) => s.kind !== "text");

/** Wrap the selection in a mark (or unwrap it if it is already wrapped). Returns the new text and selection. */
export function toggleWrap(text: string, start: number, end: number, mark: string) {
  const n = mark.length;
  if (text.slice(start - n, start) === mark && text.slice(end, end + n) === mark) {
    return { text: text.slice(0, start - n) + text.slice(start, end) + text.slice(end + n), start: start - n, end: end - n };
  }
  return { text: text.slice(0, start) + mark + text.slice(start, end) + mark + text.slice(end), start: start + n, end: end + n };
}

/** Wiki links like [[Title]] anywhere in a note's text. */
export const wikiTargets = (text: string) => [...text.matchAll(/\[\[([^[\]]+)\]\]/g)].map((m) => m[1].trim());
