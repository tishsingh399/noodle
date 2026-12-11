// Data model: a note is a list of blocks, each with its own id; a sub-page is a block that points to another note.

import { parseInline } from "./inline.ts";
import { isDrawing, type Drawing } from "./drawing.ts";

export type BlockType = "text" | "h1" | "h2" | "h3" | "todo" | "bullet" | "numbered" | "quote" | "callout" | "code" | "divider" | "page" | "table" | "drawing";
export type Block = { id: string; type: BlockType; text: string; checked?: boolean; pageId?: string; db?: Database; drawing?: Drawing };

export type ColumnType = "text" | "number" | "checkbox" | "date";
export type Column = { id: string; name: string; type: ColumnType };
export type Cell = string | boolean;
export type Row = { id: string; cells: Record<string, Cell>; pageId?: string };
export type Database = { columns: Column[]; rows: Row[]; sort?: { columnId: string; dir: "asc" | "desc" } };
export type Note = {
  id: string;
  title: string;
  folderId: string;
  parentId: string | null;
  blocks: Block[];
  updatedAt: number;
};
export type Folder = { id: string; name: string };
/** A deleted note waits in the burned gallery until it is restored or deleted for good. */
export type Burned = Note & { burnedAt: number };
export type Data = { folders: Folder[]; notes: Note[]; burned?: Burned[] };

export const STORAGE_KEY = "notes-app:v1";

export const uid = () => crypto.randomUUID();
export const newBlock = (type: BlockType = "text", text = ""): Block => ({ id: uid(), type, text });

export const BLOCK_OPTIONS: { type: BlockType; label: string; hint: string; keywords: string }[] = [
  { type: "text", label: "Text", hint: "Plain writing", keywords: "paragraph plain" },
  { type: "h1", label: "Heading 1", hint: "Big section heading", keywords: "title h1 #" },
  { type: "h2", label: "Heading 2", hint: "Smaller heading", keywords: "subtitle h2 ##" },
  { type: "h3", label: "Heading 3", hint: "Small heading", keywords: "h3 ###" },
  { type: "todo", label: "To-do", hint: "Checkbox item", keywords: "todo task check" },
  { type: "bullet", label: "Bulleted list", hint: "Simple list", keywords: "list bullet ul" },
  { type: "numbered", label: "Numbered list", hint: "List with numbers", keywords: "list number ol 1." },
  { type: "quote", label: "Quote", hint: "Set a passage apart", keywords: "quote blockquote >" },
  { type: "callout", label: "Callout", hint: "A note that stands out", keywords: "callout tip info note box" },
  { type: "code", label: "Code", hint: "Monospaced, keeps line breaks", keywords: "code snippet pre ```" },
  { type: "divider", label: "Divider", hint: "A line between sections", keywords: "divider rule line hr ---" },
  { type: "page", label: "Page", hint: "A note inside this note", keywords: "subpage child nested" },
  { type: "table", label: "Database", hint: "Table with typed columns", keywords: "table grid spreadsheet" },
  { type: "drawing", label: "Drawing", hint: "Sketch, or mark up an image", keywords: "draw sketch pen felt marker highlighter doodle canvas image photo picture screenshot annotate markup" },
];

export function filterOptions(query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return BLOCK_OPTIONS;
  return BLOCK_OPTIONS.filter((o) => `${o.label} ${o.keywords}`.toLowerCase().includes(q));
}

/** The text after "/" when a block is being used as a command, else null. */
export function slashQuery(text: string): string | null {
  const m = /^\/(\S*)$/.exec(text);
  return m ? m[1] : null;
}

/** Markdown-style shortcuts typed at the start of a plain text block. */
export function applyShortcut(text: string): { type: BlockType; text: string } | null {
  if (text === "---") return { type: "divider", text: "" };
  if (text === "```") return { type: "code", text: "" };
  const rules: [string, BlockType][] = [
    ["### ", "h3"], ["## ", "h2"], ["# ", "h1"], ["[] ", "todo"], ["[ ] ", "todo"], ["- ", "bullet"], ["* ", "bullet"], ["1. ", "numbered"], ["> ", "quote"],
  ];
  for (const [prefix, type] of rules) if (text.startsWith(prefix)) return { type, text: text.slice(prefix.length) };
  return null;
}

/** Enter: split the block at the caret. Enter on an empty list item ends the list instead. */
export function splitBlock(blocks: Block[], i: number, at: number): { blocks: Block[]; focus: string } {
  const b = blocks[i];
  const isList = b.type === "todo" || b.type === "bullet" || b.type === "numbered";
  if (isList && b.text === "") {
    return { blocks: blocks.map((x, j) => (j === i ? { ...x, type: "text" } : x)), focus: b.id };
  }
  const next = newBlock(isList ? b.type : "text", b.text.slice(at));
  const out = [...blocks];
  out.splice(i, 1, { ...b, text: b.text.slice(0, at) }, next);
  return { blocks: out, focus: next.id };
}

/** Backspace at the very start of a block: turn it back into text, or merge it into the block above. */
export function backspaceAtStart(blocks: Block[], i: number): { blocks: Block[]; focus: string; caret: number } | null {
  const b = blocks[i];
  if (b.type !== "text") {
    return { blocks: blocks.map((x, j) => (j === i ? { ...x, type: "text", checked: undefined } : x)), focus: b.id, caret: 0 };
  }
  if (i === 0) return null;
  const prev = blocks[i - 1];
  if (prev.type === "page" || prev.type === "table" || prev.type === "divider" || prev.type === "drawing") {
    // Never merge text into a sub-page link, a database, a divider or a drawing; only drop an empty line.
    return b.text ? null : { blocks: blocks.filter((_, j) => j !== i), focus: prev.id, caret: 0 };
  }
  const merged = { ...prev, text: prev.text + b.text };
  return {
    blocks: blocks.flatMap((x, j) => (j === i ? [] : j === i - 1 ? [merged] : [x])),
    focus: prev.id,
    caret: prev.text.length,
  };
}

export function noteSearchText(n: Note) {
  const cells = n.blocks.flatMap((b) => b.db?.rows.flatMap((r) => Object.values(r.cells).filter((c) => typeof c === "string")) ?? []);
  return [n.title, ...n.blocks.map((b) => b.text), ...cells].join(" ").toLowerCase();
}

export function notePreview(n: Note) {
  const raw = n.blocks.find((b) => b.text.trim())?.text;
  const text = raw && parseInline(raw).map((x) => x.text).join("");
  const cell = n.blocks.flatMap((b) => b.db?.rows.flatMap((r) => Object.values(r.cells)) ?? []).find((c) => typeof c === "string" && c.trim());
  return text ?? (cell as string | undefined) ?? "No additional text";
}

export function seed(): Data {
  const folder = { id: uid(), name: "Notes" };
  const blocks = [
    newBlock("h2", "Start typing"),
    newBlock("text", "Type / on an empty line to pick a block: heading, to-do, list or a page inside this note."),
    newBlock("todo", "Try a to-do"),
    newBlock("bullet", "Shortcuts: # heading, [] to-do, - list, 1. numbered, > quote, --- divider"),
    newBlock("bullet", "Select words and press ⌘B for **bold**, ⌘I for *italic*, ⌘⇧H to ==highlight=="),
    newBlock("callout", "Your notes live in this browser. Use Import & export (bottom left) to back them up or take them anywhere as Markdown."),
    newBlock("text", "⌥N new note · ⌘K search"),
  ];
  return { folders: [folder], notes: [{ id: uid(), title: "Welcome", folderId: folder.id, parentId: null, blocks, updatedAt: Date.now() }] };
}

const str = (v: unknown) => typeof v === "string";
const isDb = (db: Database) =>
  Array.isArray(db?.columns) && db.columns.every((c) => str(c?.id) && str(c?.name) && str(c?.type))
  && Array.isArray(db?.rows) && db.rows.every((r) => str(r?.id) && typeof r?.cells === "object" && r.cells !== null);

/** Shape check for saved data and backup files, so a bad file can't crash the app. */
export function isData(d: unknown): d is Data {
  const x = d as Data;
  return Array.isArray(x?.folders) && x.folders.length > 0 && x.folders.every((f) => str(f?.id) && str(f?.name))
    && Array.isArray(x?.notes) && x.notes.every(isNote)
    && (x.burned === undefined || (Array.isArray(x.burned) && x.burned.every(isNote)));
}

const isNote = (n: Note) => str(n?.id) && str(n?.title) && str(n?.folderId) && Array.isArray(n?.blocks)
  && n.blocks.every((b) => str(b?.id) && str(b?.type) && str(b?.text) && (b.db === undefined || isDb(b.db)) && (b.drawing === undefined || isDrawing(b.drawing)));

/** Reads saved data. `ok: false` means saved data existed but was unreadable, so the caller should back it up. */
export function parseData(raw: string | null): { data: Data; ok: boolean } {
  if (!raw) return { data: seed(), ok: true };
  try {
    const d = JSON.parse(raw);
    // Older or hand-edited data may lack a block's text; fill it in rather than reject the whole file.
    for (const n of Array.isArray(d?.notes) ? d.notes : []) {
      if (typeof n?.title !== "string" && n) n.title = "";
      for (const b of Array.isArray(n?.blocks) ? n.blocks : []) if (b && typeof b.text !== "string") b.text = "";
    }
    // A damaged burned gallery shouldn't cost the live notes: drop it instead.
    if (d && d.burned !== undefined && !(Array.isArray(d.burned) && d.burned.every(isNote))) delete d.burned;
    if (isData(d)) return { data: d, ok: true };
  } catch {}
  return { data: seed(), ok: false };
}

/** Move the item at `from` into `gap` (0 = before the first item, length = after the last). */
export function moveBlock<T>(items: T[], from: number, gap: number): T[] {
  if (gap === from || gap === from + 1 || gap < 0 || gap > items.length) return items;
  const out = [...items];
  const [item] = out.splice(from, 1);
  out.splice(gap > from ? gap - 1 : gap, 0, item);
  return out;
}

// ---- Databases ----

export const COLUMN_TYPES: { type: ColumnType; label: string }[] = [
  { type: "text", label: "Text" },
  { type: "number", label: "Number" },
  { type: "checkbox", label: "Checkbox" },
  { type: "date", label: "Date" },
];

export const emptyCell = (type: ColumnType): Cell => (type === "checkbox" ? false : "");

export function newDatabase(): Database {
  const columns: Column[] = [
    { id: uid(), name: "Name", type: "text" },
    { id: uid(), name: "Done", type: "checkbox" },
    { id: uid(), name: "Date", type: "date" },
  ];
  return { columns, rows: [newRow(columns), newRow(columns)] };
}

export const newRow = (columns: Column[]): Row => ({
  id: uid(),
  cells: Object.fromEntries(columns.map((c) => [c.id, emptyCell(c.type)])),
});

/** Converting keeps what it can: text "yes"/"true"/"x" becomes a ticked box, a ticked box becomes "Yes". */
export function convertCell(value: Cell | undefined, to: ColumnType): Cell {
  if (to === "checkbox") return value === true || (typeof value === "string" && /^(true|yes|x|done|1)$/i.test(value.trim()));
  if (typeof value === "boolean") return value ? "Yes" : "";
  return value ?? "";
}

export function changeColumnType(db: Database, columnId: string, type: ColumnType): Database {
  return {
    ...db,
    columns: db.columns.map((c) => (c.id === columnId ? { ...c, type } : c)),
    rows: db.rows.map((r) => ({ ...r, cells: { ...r.cells, [columnId]: convertCell(r.cells[columnId], type) } })),
  };
}

export function removeColumn(db: Database, columnId: string): Database {
  return {
    columns: db.columns.filter((c) => c.id !== columnId),
    rows: db.rows.map((r) => ({ ...r, cells: Object.fromEntries(Object.entries(r.cells).filter(([k]) => k !== columnId)) })),
    sort: db.sort?.columnId === columnId ? undefined : db.sort,
  };
}

/** Rows in display order. Empty cells always sort last. */
export function sortedRows(db: Database): Row[] {
  const s = db.sort;
  const col = s && db.columns.find((c) => c.id === s.columnId);
  if (!s || !col) return db.rows;
  const isEmpty = (v: Cell | undefined) => v === undefined || v === "" || (col.type === "number" && Number.isNaN(Number(v)));
  const cmp = (a: Cell, b: Cell) =>
    col.type === "number" ? Number(a) - Number(b)
    : col.type === "checkbox" ? Number(a) - Number(b)
    : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
  return [...db.rows].sort((ra, rb) => {
    const a = ra.cells[col.id], b = rb.cells[col.id];
    if (isEmpty(a) || isEmpty(b)) return Number(isEmpty(a)) - Number(isEmpty(b));
    return s.dir === "asc" ? cmp(a, b) : cmp(b, a);
  });
}

/** The column that holds a row's name; it doubles as the title of the row's page. */
export const titleColumn = (db: Database) => db.columns.find((c) => c.type === "text");

const blockLinks = (b: Block, id: string) => b.pageId === id || !!b.db?.rows.some((r) => r.pageId === id);

/**
 * Notes shown in the main list: top-level notes, plus sub-pages nothing links to any more
 * (their page block or row was deleted), so they never become unreachable.
 */
export function listedNotes(notes: Note[]): Note[] {
  const byId = new Map(notes.map((n) => [n.id, n]));
  return notes.filter((n) => {
    const parent = n.parentId ? byId.get(n.parentId) : undefined;
    return !parent || !parent.blocks.some((b) => blockLinks(b, n.id));
  });
}

/** After a row's page is renamed, write the new title back into the row's name cell. */
export function syncRowTitle(notes: Note[], pageId: string, title: string): Note[] {
  const page = notes.find((n) => n.id === pageId);
  if (!page?.parentId) return notes;
  return notes.map((n) => {
    if (n.id !== page.parentId) return n;
    const blocks = n.blocks.map((b) => {
      const col = b.db && titleColumn(b.db);
      if (!b.db || !col || !b.db.rows.some((r) => r.pageId === pageId)) return b;
      return { ...b, db: { ...b.db, rows: b.db.rows.map((r) => (r.pageId === pageId ? { ...r, cells: { ...r.cells, [col.id]: title } } : r)) } };
    });
    return { ...n, blocks };
  });
}

/** Remove every link to a deleted note: page blocks go, rows stay but lose their page. */
export function unlinkPage(n: Note, id: string): Note {
  if (!n.blocks.some((b) => blockLinks(b, id))) return n;
  return {
    ...n,
    blocks: n.blocks
      .filter((b) => b.pageId !== id)
      .map((b) => (b.db ? { ...b, db: { ...b.db, rows: b.db.rows.map((r) => (r.pageId === id ? { ...r, pageId: undefined } : r)) } } : b)),
  };
}

/** Delete burns a note: it moves to the burned gallery, pages inside it move to the top level and links to it go. */
export function burnNote(d: Data, id: string, now = Date.now()): Data {
  const note = d.notes.find((n) => n.id === id);
  if (!note) return d;
  return {
    ...d,
    notes: d.notes.filter((n) => n.id !== id).map((n) => unlinkPage({ ...n, parentId: n.parentId === id ? null : n.parentId }, id)),
    burned: [{ ...note, burnedAt: now }, ...(d.burned ?? [])],
  };
}

/** Restore puts a burned note back at the top level and gathers its pages back inside it. */
export function restoreNote(d: Data, id: string, now = Date.now()): Data {
  const b = d.burned?.find((n) => n.id === id);
  if (!b) return d;
  const { burnedAt, ...note } = b; // eslint-disable-line @typescript-eslint/no-unused-vars
  const folderId = d.folders.some((f) => f.id === note.folderId) ? note.folderId : d.folders[0].id;
  return {
    ...d,
    notes: [
      ...d.notes.map((n) => (!n.parentId && note.blocks.some((x) => blockLinks(x, n.id)) ? { ...n, parentId: note.id } : n)),
      { ...note, folderId, parentId: null, updatedAt: now },
    ],
    burned: d.burned!.filter((n) => n.id !== id),
  };
}
