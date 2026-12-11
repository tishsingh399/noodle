// Templates (notes in a "Templates" folder) and daily notes, the way Obsidian does them.
import { applyShortcut, newBlock, uid, type Block, type Data, type Folder, type Note } from "./notes.ts";

export const TEMPLATES = "Templates";
export const DAILY = "Daily";

const pad = (n: number) => String(n).padStart(2, "0");
/** Local date as YYYY-MM-DD, Obsidian's default daily-note name. */
export const isoDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const fillVars = (text: string, vars: Record<string, string>) =>
  text.replace(/\{\{\s*(date|time|title)\s*\}\}/gi, (m, k: string) => vars[k.toLowerCase()] ?? m);

/**
 * Copy a template's blocks with fresh ids and filled-in {{date}}, {{time}} and {{title}}.
 * Pages inside the template become [[links]] to them, so the copy never shares a child note.
 */
export function copyTemplate(t: Note, notes: Note[], title: string, now = new Date()): Block[] {
  const vars = { date: isoDay(now), time: `${pad(now.getHours())}:${pad(now.getMinutes())}`, title };
  return t.blocks.map((b): Block => {
    if (b.type === "page") return { id: uid(), type: "text", text: `[[${notes.find((n) => n.id === b.pageId)?.title || "Untitled"}]]` };
    const out: Block = { ...b, id: uid(), text: fillVars(b.text, vars) };
    if (b.db) {
      const ids = new Map(b.db.columns.map((c) => [c.id, uid()]));
      out.db = {
        columns: b.db.columns.map((c) => ({ ...c, id: ids.get(c.id)! })),
        rows: b.db.rows.map((r) => ({
          id: uid(),
          cells: Object.fromEntries(Object.entries(r.cells).map(([k, v]) => [ids.get(k) ?? k, typeof v === "string" ? fillVars(v, vars) : v])),
        })),
        sort: b.db.sort && ids.has(b.db.sort.columnId) ? { ...b.db.sort, columnId: ids.get(b.db.sort.columnId)! } : undefined,
      };
    }
    return out;
  });
}

export const findFolder = (data: Data, name: string) => data.folders.find((f) => f.name.toLowerCase() === name.toLowerCase());

/** The folder with this name, created if missing. */
export function ensureFolder(data: Data, name: string): { data: Data; folder: Folder } {
  const f = findFolder(data, name);
  if (f) return { data, folder: f };
  const folder = { id: uid(), name };
  return { data: { ...data, folders: [...data.folders, folder] }, folder };
}

export const templatesIn = (data: Data) => {
  const f = findFolder(data, TEMPLATES);
  return f ? data.notes.filter((n) => n.folderId === f.id && !n.parentId) : [];
};

/** Today's note: the existing one, or a new one in the Daily folder built from a "Daily" template if there is one. */
export function dailyNote(data: Data, now = new Date()): { data: Data; id: string } {
  const title = isoDay(now);
  const existing = data.notes.find((n) => n.title === title && !n.parentId);
  if (existing) return { data, id: existing.id };
  const r = ensureFolder(data, DAILY);
  const tpl = templatesIn(r.data).find((n) => n.title.trim().toLowerCase() === "daily");
  const note: Note = {
    id: uid(), title, folderId: r.folder.id, parentId: null, updatedAt: now.getTime(),
    blocks: tpl ? copyTemplate(tpl, r.data.notes, title, now) : [{ id: uid(), type: "text", text: "" }],
  };
  return { data: { ...r.data, notes: [...r.data.notes, note] }, id: note.id };
}

/** Quick capture: add a line to today's note, before its empty last line. "[] milk" becomes a to-do. */
export function captureToday(data: Data, text: string, now = new Date()): Data {
  const r = dailyNote(data, now);
  const s = applyShortcut(text.trim());
  const block = newBlock(s?.type ?? "text", s?.text ?? text.trim());
  return {
    ...r.data,
    notes: r.data.notes.map((n) => {
      if (n.id !== r.id) return n;
      const last = n.blocks.at(-1);
      const blocks = last?.type === "text" && !last.text ? [...n.blocks.slice(0, -1), block, last] : [...n.blocks, block];
      return { ...n, blocks, updatedAt: now.getTime() };
    }),
  };
}
