// Markdown in and out. Files follow Obsidian conventions ([[links]], > [!callouts]) so a Noodle export opens as a vault.
import { drawingSvg } from "./drawing.ts";
import { newBlock, newDatabase, newRow, uid, type Block, type Data, type Folder, type Note } from "./notes.ts";

const safeName = (s: string) => s.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "Untitled";
const cell = (v: unknown) => String(typeof v === "boolean" ? (v ? "✓" : "") : v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");

/** One Markdown string for a note. `name` gives each note's file name, used for [[links]]. */
export function noteToMarkdown(note: Note, name: (id?: string) => string): string {
  const out: string[] = [`# ${note.title || "Untitled"}`];
  let n = 0;
  note.blocks.forEach((b, i) => {
    const prev = note.blocks[i - 1];
    n = b.type === "numbered" ? (prev?.type === "numbered" ? n + 1 : 1) : 0;
    const tight = prev && prev.type === b.type && ["bullet", "numbered", "todo"].includes(b.type);
    const line = ((): string => {
      switch (b.type) {
        case "h1": return `# ${b.text}`;
        case "h2": return `## ${b.text}`;
        case "h3": return `### ${b.text}`;
        case "todo": return `- [${b.checked ? "x" : " "}] ${b.text}`;
        case "bullet": return `- ${b.text}`;
        case "numbered": return `${n}. ${b.text}`;
        case "quote": return b.text.split("\n").map((l) => `> ${l}`).join("\n");
        case "callout": return ["> [!tip]", ...b.text.split("\n").map((l) => `> ${l}`)].join("\n");
        case "code": return "```\n" + b.text + "\n```";
        case "divider": return "---";
        case "drawing": return b.drawing ? drawingSvg(b.drawing) : "";
        case "page": return `[[${name(b.pageId)}]]`;
        case "table": {
          if (!b.db) return "";
          const cols = b.db.columns;
          const rows = b.db.rows.map((r) => `| ${cols.map((c) => cell(r.cells[c.id])).join(" | ")} |`);
          return [`| ${cols.map((c) => cell(c.name)).join(" | ")} |`, `| ${cols.map(() => "---").join(" | ")} |`, ...rows].join("\n");
        }
        default: return b.text;
      }
    })();
    out.push(tight ? "\n" + line : "\n\n" + line);
  });
  return out.join("").trimEnd() + "\n";
}

/** Every note as a file: Folder/Title.md, with sub-pages in a folder named after their parent. */
export function exportMarkdown(data: Data): { path: string; content: string }[] {
  const byId = new Map(data.notes.map((n) => [n.id, n]));
  const names = new Map<string, string>();
  const used = new Set<string>();
  for (const n of data.notes) {
    const base = safeName(n.title);
    let name = base;
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base} ${k}`;
    used.add(name.toLowerCase());
    names.set(n.id, name);
  }
  const name = (id?: string) => (id && names.get(id)) || "Untitled";
  const folder = new Map(data.folders.map((f) => [f.id, safeName(f.name)]));
  const dir = (n: Note): string => {
    const parent = n.parentId ? byId.get(n.parentId) : undefined;
    return parent ? `${dir(parent)}/${name(parent.id)}` : folder.get(n.folderId) ?? "Notes";
  };
  return data.notes.map((n) => ({ path: `${dir(n)}/${name(n.id)}.md`, content: noteToMarkdown(n, name) }));
}

const NOTION_ID = /\s[0-9a-f]{32}$/i;
/** File name to title: drops the .md and the id Notion adds to every export. */
export const titleFromFile = (file: string) => file.replace(/^.*\//, "").replace(/\.(md|markdown)$/i, "").replace(NOTION_ID, "").trim();

/** Parse one Markdown file into a title and blocks. Nested lists are flattened. */
export function markdownToNote(md: string, fallbackTitle: string): { title: string; blocks: Block[] } {
  const lines = md.replace(/\r\n?/g, "\n").replace(/^---\n[\s\S]*?\n---\n/, "").split("\n");
  // Notion links to other pages as [Title](Title%20<id>.md); turn those into [[Title]].
  const fix = (t: string) => t.replace(/\[([^\]]+)\]\((?!https?:|mailto:)[^)]+\.md\)/gi, "[[$1]]");
  const blocks: Block[] = [];
  let title = "";
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push(newBlock("text", fix(para.join("\n"))));
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const l = raw.trim();
    let m: RegExpExecArray | null;
    if (!l) { flush(); continue; }
    if (!title && !blocks.length && !para.length && (m = /^# (.+)/.exec(l))) { title = m[1].trim(); continue; }
    if (l.startsWith("```")) {
      flush();
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith("```"); i++) code.push(lines[i]);
      blocks.push(newBlock("code", code.join("\n")));
      continue;
    }
    if (l.startsWith("|") && /^\|?\s*:?-{3,}/.test(lines[i + 1]?.trim() ?? "")) {
      flush();
      const split = (s: string) => s.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
      const head = split(l);
      const db = newDatabase();
      db.columns = head.map((h) => ({ id: uid(), name: h || "Column", type: "text" as const }));
      db.rows = [];
      for (i += 2; i < lines.length && lines[i].trim().startsWith("|"); i++) {
        const cells = split(lines[i]);
        const row = newRow(db.columns);
        db.columns.forEach((c, k) => (row.cells[c.id] = cells[k] ?? ""));
        db.rows.push(row);
      }
      i--;
      blocks.push({ ...newBlock("table"), db });
      continue;
    }
    if (l.startsWith(">")) {
      flush();
      const q: string[] = [];
      for (; i < lines.length && lines[i].trim().startsWith(">"); i++) q.push(lines[i].trim().replace(/^>\s?/, ""));
      i--;
      const callout = /^\[!\w+\][+-]?\s*(.*)$/.exec(q[0]);
      if (callout) blocks.push(newBlock("callout", fix([callout[1], ...q.slice(1)].filter(Boolean).join("\n"))));
      else blocks.push(newBlock("quote", fix(q.join("\n"))));
      continue;
    }
    const rules: [RegExp, Block["type"]][] = [
      [/^#{3,6} (.*)$/, "h3"], [/^## (.*)$/, "h2"], [/^# (.*)$/, "h1"],
      [/^[-*+] \[[ xX]\] (.*)$/, "todo"], [/^[-*+] (.*)$/, "bullet"], [/^\d+[.)] (.*)$/, "numbered"],
    ];
    const hit = rules.find(([re]) => re.test(l));
    if (hit) {
      flush();
      const b = newBlock(hit[1], fix(hit[0].exec(l)![1]));
      if (hit[1] === "todo") b.checked = /\[[xX]\]/.test(l.slice(0, 6));
      blocks.push(b);
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(l)) { flush(); blocks.push(newBlock("divider")); continue; }
    para.push(raw.trimEnd());
  }
  flush();
  return { title: title || fallbackTitle, blocks: blocks.length ? blocks : [newBlock()] };
}

/**
 * Add Markdown files to existing data (never replaces anything). Each top-level folder in the
 * paths becomes a Noodle folder. A line that is only [[Title]] becomes a sub-page when that note
 * was imported too and has no parent yet.
 */
export function importMarkdown(data: Data, files: { path: string; text: string }[], fallbackFolder: string): { data: Data; count: number } {
  const folders: Folder[] = [...data.folders];
  const folderFor = (path: string) => {
    const top = path.includes("/") ? path.split("/")[0].replace(NOTION_ID, "").trim() : fallbackFolder;
    let f = folders.find((x) => x.name.toLowerCase() === top.toLowerCase());
    if (!f) folders.push((f = { id: uid(), name: top }));
    return f.id;
  };
  const now = Date.now();
  const added: Note[] = files.map((f, k) => {
    const { title, blocks } = markdownToNote(f.text, titleFromFile(f.path));
    return { id: uid(), title, folderId: folderFor(f.path), parentId: null, blocks, updatedAt: now - k };
  });
  const byTitle = new Map(added.map((n) => [n.title.toLowerCase(), n]));
  for (const n of added) {
    n.blocks = n.blocks.map((b) => {
      const m = b.type === "text" ? /^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/.exec(b.text.trim()) : null;
      const child = m && byTitle.get(m[1].trim().toLowerCase());
      if (!child || child === n || child.parentId) return b;
      child.parentId = n.id;
      child.folderId = n.folderId;
      return { id: b.id, type: "page" as const, text: "", pageId: child.id };
    });
  }
  return { data: { ...data, folders, notes: [...data.notes, ...added] }, count: added.length };
}
