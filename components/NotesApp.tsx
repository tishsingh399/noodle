"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import Editor from "./Editor";
import Icon, { type IconName } from "./Icon";
import { Resizer } from "./Resizer";
import { Alert, Badge, Button, IconButton, SegmentedControl, TextInput } from "@clementine-ds/react";
import GraphView from "./GraphView";
import BurnedView from "./BurnedView";
import CommandPalette, { type Command } from "./CommandPalette";
import { STORAGE_KEY, burnNote, restoreNote, listedNotes, newBlock, noteSearchText, notePreview, parseData, syncRowTitle, uid, type Data, type Note } from "@/lib/notes";
import { exportMarkdown, importMarkdown } from "@/lib/markdown";
import { makeZip } from "@/lib/zip";
import { readZip } from "@/lib/unzip";
import { demoData } from "@/lib/demo";
import { DAILY, TEMPLATES, captureToday, copyTemplate, dailyNote, ensureFolder, isoDay, templatesIn } from "@/lib/templates";

// ?demo opens a sample workspace in its own storage slot, so a visitor's real notes are never touched.
// Bump the version when the sample content changes, so returning visitors see the new demo.
const DEMO_KEY = "notes-app:demo-v6"; // bump when the sample notes change, so returning visitors see them

const ALL = "all";
const THEME_KEY = "noodle:theme";
const LAYOUT_KEY = "noodle:layout";
type Hidden = { rail: boolean; list: boolean };
const WIDTH = { rail: 232, list: 300 }; // defaults; double-click a handle to return to them
type Theme = "light" | "dark" | "system";
const THEME_OPTIONS = [{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }, { value: "system", label: "Auto" }];

export default function NotesApp() {
  const [data, setData] = useState<Data | null>(null);
  const [folderId, setFolderId] = useState(ALL);
  const [noteId, setNoteId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [notice, setNotice] = useState("");
  const [said, setSaid] = useState(""); // screen-reader-only announcements
  const [view, setView] = useState<"note" | "graph" | "burned">("note");
  const [burning, setBurning] = useState<string | null>(null); // the note playing its burn animation
  const [undo, setUndo] = useState<{ id: string; title: string } | null>(null);
  const [palette, setPalette] = useState(false);
  const [theme, setTheme] = useState<Theme>("system");
  const [hidden, setHidden] = useState<Hidden>({ rail: false, list: false });
  const [width, setWidth] = useState(WIDTH);
  const [key, setKey] = useState(STORAGE_KEY);
  const filesRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const zipRef = useRef<HTMLInputElement>(null);
  const restoreRef = useRef<HTMLInputElement>(null);
  const openNote = (id: string) => {
    setNoteId(id);
    setView("note");
  };

  // Load once on the client. Unreadable saved data is backed up, never silently overwritten.
  useEffect(() => {
    const demo = new URLSearchParams(location.search).has("demo");
    const k = demo ? DEMO_KEY : STORAGE_KEY;
    const raw = localStorage.getItem(k);
    const { data, ok } = demo && !raw ? { data: demoData(), ok: true } : parseData(raw);
    if (!ok && raw) localStorage.setItem(`${k}:unreadable-${Date.now()}`, raw);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage only exists after mount
    setKey(k);
    try {
      const t = localStorage.getItem(THEME_KEY);
      if (t === "light" || t === "dark") setTheme(t);
      const l = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? "{}");
      setHidden({ rail: l.rail === true, list: l.list === true });
      setWidth({ rail: Number.isFinite(l.railW) ? Math.min(400, Math.max(208, l.railW)) : WIDTH.rail, list: Number.isFinite(l.listW) ? Math.min(520, Math.max(220, l.listW)) : WIDTH.list });
    } catch {}
    setData(data);
    setNoteId([...data.notes].sort((a, b) => b.updatedAt - a.updatedAt)[0]?.id ?? null);
  }, []);

  // The chosen theme lives on <html>, where the stylesheet reads it.
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") delete root.dataset.theme;
    else root.dataset.theme = theme;
  }, [theme]);

  // Quick capture from the Mac app's global shortcut: the text goes into today's note.
  useEffect(() => {
    const onCapture = (e: Event) => {
      const text = (e as CustomEvent).detail;
      if (typeof text === "string" && text.trim()) setData((d) => d && captureToday(d, text));
    };
    window.addEventListener("noodle:capture", onCapture);
    return () => window.removeEventListener("noodle:capture", onCapture);
  }, []);

  // Works offline after the first visit (production builds only, so dev reloads stay fresh).
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/sw.js`).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!data) return;
    try {
      localStorage.setItem(key, JSON.stringify(data));
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the banner once storage works again
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  }, [data, key]);

  const updateNote = (id: string, patch: Partial<Note>) =>
    setData((d) => {
      if (!d) return d;
      const notes = d.notes.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n));
      // A page opened from a database row shares its title with the row's name cell.
      return { ...d, notes: patch.title === undefined ? notes : syncRowTitle(notes, id, patch.title) };
    });

  const createNote = (parentId: string | null = null, title = ""): string => {
    const id = uid();
    setData((d) => {
      if (!d) return d;
      const parent = d.notes.find((n) => n.id === parentId);
      const folder = parent?.folderId ?? (folderId === ALL ? d.folders[0].id : folderId);
      return { ...d, notes: [...d.notes, { id, title, folderId: folder, parentId, blocks: [newBlock()], updatedAt: Date.now() }] };
    });
    if (!parentId) {
      setNoteId(id);
      setView("note");
      setQuery("");
    }
    return id;
  };

  // Delete burns the note away; it lands in the burned gallery, and the toast can bring it straight back.
  const deleteNote = (id: string) => setBurning(id);
  const finishBurn = () => {
    const n = data?.notes.find((x) => x.id === burning);
    setBurning(null);
    if (!n) return;
    setData((d) => d && burnNote(d, n.id));
    setNoteId(null);
    setUndo({ id: n.id, title: n.title || "Untitled" });
  };
  const restore = (id: string, open = true) => {
    setData((d) => d && restoreNote(d, id));
    setUndo(null);
    if (open) openNote(id);
  };
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 8000);
    return () => clearTimeout(t);
  }, [undo]);

  const openToday = () => {
    if (!data) return;
    const r = dailyNote(data);
    if (r.data !== data) setData(r.data);
    openNote(r.id);
  };

  const fromTemplate = (t: Note) => {
    if (!data) return;
    const here = folderId !== ALL && folderId !== t.folderId ? folderId : data.folders.find((f) => f.id !== t.folderId)?.id;
    const id = uid();
    const title = `${t.title || "Untitled"} ${isoDay()}`;
    setData((d) => d && { ...d, notes: [...d.notes, { id, title, folderId: here ?? t.folderId, parentId: null, blocks: copyTemplate(t, d.notes, title), updatedAt: Date.now() }] });
    openNote(id);
  };

  const insertTemplate = (t: Note, into: Note) => {
    const kept = into.blocks.at(-1)?.type === "text" && !into.blocks.at(-1)!.text ? into.blocks.slice(0, -1) : into.blocks;
    updateNote(into.id, { blocks: [...kept, ...copyTemplate(t, data?.notes ?? [], into.title)] });
  };

  const newTemplate = () => {
    if (!data) return;
    const r = ensureFolder(data, TEMPLATES);
    const id = uid();
    setData({ ...r.data, notes: [...r.data.notes, { id, title: "", folderId: r.folder.id, parentId: null, blocks: [newBlock("text", "Write the template here. {{date}}, {{time}} and {{title}} fill themselves in.")], updatedAt: Date.now() }] });
    setFolderId(r.folder.id);
    openNote(id);
  };

  // Reorder folders by drag or ⌥↑/⌥↓; the sidebar shows them in array order.
  const dragFolder = useRef<string | null>(null);
  const moveFolder = (id: string, to: number) => {
    if (!data) return;
    const from = data.folders.findIndex((f) => f.id === id);
    if (from < 0 || to < 0 || to >= data.folders.length || to === from) return;
    const folders = [...data.folders];
    folders.splice(to, 0, ...folders.splice(from, 1));
    setData({ ...data, folders });
    setSaid(`Moved ${folders[to].name} to position ${to + 1} of ${folders.length}.`);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-folder="${id}"]`)?.focus());
  };
  const addFolder = (name: string) => {
    if (!name.trim()) return setNewFolder(null);
    const id = uid();
    setData((d) => d && { ...d, folders: [...d.folders, { id, name: name.trim() }] });
    setFolderId(id);
    setNewFolder(null);
  };

  const save = (blob: Blob, name: string, ext: string) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${name}-${new Date().toISOString().slice(0, 10)}.${ext}`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const download = (d: Data, name: string) => save(new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }), name, "json");

  const addImported = (files: { path: string; text: string }[], root: string) => {
    if (!data) return;
    const r = importMarkdown(data, files, root);
    setData(r.data);
    setFolderId(ALL);
    setView("note");
    setNotice(`Imported ${r.count} ${r.count === 1 ? "note" : "notes"}.`);
  };

  // A Notion export zip (or any zip of Markdown) is read in the browser; nothing is uploaded.
  const importZip = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dec = new TextDecoder();
      const md = (await readZip(await file.arrayBuffer())).filter((f) => /\.(md|markdown)$/i.test(f.path) && !/(^|\/)(\.|__MACOSX)/.test(f.path));
      if (!md.length) return setNotice("No Markdown files in that zip. In Notion, export as “Markdown & CSV”.");
      addImported(md.map((f) => ({ path: f.path.replace(/^.*\//, ""), text: dec.decode(f.data) })), "Notion");
    } catch {
      setNotice("Couldn't open that zip, so nothing was changed.");
    }
  };

  // Markdown files are added next to what's already here; nothing is replaced.
  const importFiles = async (e: ChangeEvent<HTMLInputElement>, fromFolder: boolean) => {
    const list = [...(e.target.files ?? [])];
    e.target.value = "";
    const md = list.filter((f) => /\.(md|markdown)$/i.test(f.name) && !/(^|\/)\.(obsidian|trash)\//.test(f.webkitRelativePath));
    if (!data || !md.length) return setNotice(list.length ? "No Markdown files found there." : "");
    // A folder's own name holds its root notes; its sub-folders become Noodle folders.
    const root = fromFolder ? md[0].webkitRelativePath.split("/")[0] : "Imported";
    const files = await Promise.all(md.map(async (f) => ({ path: fromFolder ? f.webkitRelativePath.split("/").slice(1).join("/") : f.name, text: await f.text() })));
    addImported(files, root);
  };

  // Restoring replaces everything, so the current notes are downloaded and kept in storage first.
  const restoreBackup = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !data) return;
    const { data: backup, ok } = parseData(await file.text());
    if (!ok) return setNotice("That file isn't a Noodle backup, so nothing was changed.");
    if (!confirm(`Replace the notes in this browser with the ${backup.notes.length} ${backup.notes.length === 1 ? "note" : "notes"} in the backup? A copy of your current notes downloads first.`)) return;
    download(data, "noodle-before-restore");
    localStorage.setItem(`${STORAGE_KEY}:before-restore-${Date.now()}`, JSON.stringify(data));
    setData(backup);
    setFolderId(ALL);
    setNoteId([...backup.notes].sort((a, b) => b.updatedAt - a.updatedAt)[0]?.id ?? null);
  };

  // Hide or show panels, remember it, and keep keyboard focus on the matching toggle so it isn't lost with the panel.
  const saveLayout = (h: Hidden, w: typeof WIDTH) => {
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify({ ...h, railW: w.rail, listW: w.list }));
    } catch {}
  };
  const resize = (change: Partial<typeof WIDTH>) => {
    const next = { ...width, ...change };
    setWidth(next);
    saveLayout(hidden, next);
  };
  const layout = (change: Partial<Hidden>) => {
    const next = { ...hidden, ...change };
    setHidden(next);
    saveLayout(next, width);
    const [panel, isHidden] = Object.entries(change)[0] as [keyof Hidden, boolean];
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-layout="${isHidden ? "show" : "hide"}-${panel}"]`)?.focus(),
    );
  };
  const focusMode = () => {
    const all = hidden.rail && hidden.list;
    setHidden({ rail: !all, list: !all });
    saveLayout({ rail: !all, list: !all }, width);
  };
  // Browsers keep ⌘N for new windows, so new note is ⌥N.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      } else if (e.altKey && e.code === "KeyN") {
        e.preventDefault();
        createNote();
      } else if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        focusMode();
      } else if (e.altKey && e.code === "KeyD") {
        e.preventDefault();
        openToday();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const list = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return (q ? data.notes.filter((n) => noteSearchText(n).includes(q)) : listedNotes(data.notes).filter((n) => folderId === ALL || n.folderId === folderId))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [data, query, folderId]);

  if (!data) return null;
  const note = data.notes.find((n) => n.id === noteId) ?? null;
  const commands: Command[] = [
    { id: "new", label: "New note", hint: "⌥N", keywords: "create add", run: () => createNote() },
    { id: "today", label: "Today's note", hint: "⌥D", keywords: "daily journal date", run: openToday },
    ...templatesIn(data).flatMap((t): Command[] => [
      { id: `tnew-${t.id}`, label: `New note from template: ${t.title || "Untitled"}`, keywords: "template", run: () => fromTemplate(t) },
      ...(note && view === "note" && note.id !== t.id
        ? [{ id: `tins-${t.id}`, label: `Insert template into this note: ${t.title || "Untitled"}`, keywords: "template", run: () => insertTemplate(t, note) }]
        : []),
    ]),
    { id: "tpl", label: "New template", keywords: "template create", run: newTemplate },
    { id: "rail", label: hidden.rail ? "Show sidebar" : "Hide sidebar", keywords: "layout panel navigation collapse", run: () => layout({ rail: !hidden.rail }) },
    ...(view === "note" ? [{ id: "list", label: hidden.list ? "Show note list" : "Hide note list", keywords: "layout panel collapse", run: () => layout({ list: !hidden.list }) }] : []),
    { id: "focus", label: hidden.rail && hidden.list ? "Leave focus mode" : "Focus mode: hide both panels", hint: "⌘\\", keywords: "layout zen distraction full", run: focusMode },
    { id: "graph", label: "Open graph view", keywords: "map links connections", run: () => setView("graph") },
    { id: "burned", label: "Burned notes", keywords: "trash deleted bin restore undelete gallery", run: () => setView("burned") },
    { id: "notion", label: "Import from Notion", hint: ".zip", keywords: "notion import zip", run: () => zipRef.current?.click() },
    { id: "obsidian", label: "Import Obsidian vault or folder", keywords: "obsidian vault folder import", run: () => folderRef.current?.click() },
    { id: "md", label: "Import Markdown files", keywords: "markdown md import", run: () => filesRef.current?.click() },
    { id: "export", label: "Export as Markdown", hint: ".zip", keywords: "download obsidian", run: () => save(new Blob([makeZip(exportMarkdown(data))], { type: "application/zip" }), "noodle-markdown", "zip") },
    { id: "backup", label: "Back up everything", hint: ".json", keywords: "save download", run: () => download(data, "noodle-backup") },
    { id: "restore", label: "Restore from backup", keywords: "load", run: () => restoreRef.current?.click() },
    { id: "folder", label: "New folder", keywords: "create", run: () => setNewFolder("") },
  ];
  const listed = listedNotes(data.notes);
  const count = (fid: string) => listed.filter((n) => fid === ALL || n.folderId === fid).length;

  const folderName = folderId === ALL ? "All notes" : data.folders.find((f) => f.id === folderId)?.name ?? "Notes";
  const folderIcon = (name: string): IconName => (name === TEMPLATES ? "template" : name === DAILY ? "daily" : "folder");
  const railItem = (on: boolean) =>
    `flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm ${on ? "bg-rail-selected text-rail-accent ring-1 ring-inset ring-rail-accent/40" : "text-rail-fg hover:bg-rail-hover"}`;
  const pickTheme = (t: Theme) => {
    setTheme(t);
    try {
      if (t === "system") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, t);
    } catch {}
  };

  return (
    <div className="grid h-screen overflow-hidden" style={{ gridTemplateColumns: hidden.rail ? "1fr" : `${width.rail}px 1fr` }}>
      <aside
        hidden={hidden.rail} className="rail relative flex min-h-0 flex-col gap-1 overflow-y-auto border-r border-rail-line bg-rail p-3 text-rail-fg" aria-label="Navigation">
        {/* shortcut: the handle scrolls with the sidebar if it ever overflows; move it outside the scroller if folders get long */}
        <Resizer label="Resize sidebar" value={width.rail} min={208} max={400} reset={WIDTH.rail} onChange={(w) => resize({ rail: w })} className="right-0" />
        <div className="flex items-center gap-2 px-2 pb-3 pt-1 text-rail-accent">
          <svg aria-hidden width="28" height="20" viewBox="138 76 133 88"><path d="M140.5 131C152.5 131 149.5 79 172.5 79C195.5 79 192.5 135 204.5 135C216.5 135 213.5 79 236.5 79C259.5 79 256.5 131 268.5 131V157C245.5 157 248.5 105 236.5 105C224.5 105 227.5 161 204.5 161C181.5 161 184.5 105 172.5 105C160.5 105 163.5 157 140.5 157V131Z" fill="currentColor" /></svg>
          <span className="text-xl font-semibold tracking-tight">Noodle</span>
          <IconButton label="Hide sidebar" size="sm" data-layout="hide-rail" className="ml-auto text-rail-muted" onClick={() => layout({ rail: true })}>
            <Icon name="panel" size={16} />
          </IconButton>
        </div>
        <button onClick={() => setPalette(true)} className="flex items-center gap-2.5 rounded-md border border-rail-line px-2.5 py-1.5 text-left text-sm hover:bg-rail-hover">
          <Icon name="search" /> Find anything <kbd className="ml-auto font-sans text-xs text-rail-muted">⌘K</kbd>
        </button>
        <Button variant="brand" size="sm" onClick={() => createNote()} className="flex [&::part(control)]:justify-start">
          <Icon slot="start" name="plus" /> New note
          <kbd slot="end" className="ml-auto pl-6 font-sans text-xs opacity-70">⌥N</kbd>
        </Button>
        <nav aria-label="Views and folders" className="mt-2 flex flex-col gap-0.5">
          <button aria-current={view === "graph" ? "page" : undefined} onClick={() => setView((v) => (v === "graph" ? "note" : "graph"))} className={railItem(view === "graph")}>
            <Icon name="graph" /> Graph view
          </button>
          <button onClick={openToday} className={railItem(false)}>
            <Icon name="daily" /> Today&apos;s note <kbd className="ml-auto font-sans text-xs text-rail-muted">⌥D</kbd>
          </button>
          <button aria-current={view === "burned" ? "page" : undefined} onClick={() => setView((v) => (v === "burned" ? "note" : "burned"))} className={railItem(view === "burned")}>
            <Icon name="flame" /> Burned <span className={`ml-auto text-xs ${view === "burned" ? "text-rail-accent" : "text-rail-muted"}`}>{data.burned?.length || ""}</span>
          </button>
          <h2 className="px-2.5 pb-1 pt-4 font-mono text-[11px] uppercase tracking-wider text-rail-muted">Your folders</h2>
          {[{ id: ALL, name: "All notes" }, ...data.folders].map((f, i) => {
            const on = view === "note" && folderId === f.id;
            const movable = f.id !== ALL;
            return (
              <button
                key={f.id}
                aria-current={on ? "page" : undefined}
                onClick={() => { setFolderId(f.id); setQuery(""); setView("note"); }}
                className={railItem(on) + (movable ? " cursor-grab active:cursor-grabbing" : "")}
                {...(movable && {
                  "data-folder": f.id,
                  draggable: true,
                  title: "Drag to reorder, or ⌥↑ / ⌥↓",
                  "aria-keyshortcuts": "Alt+ArrowUp Alt+ArrowDown",
                  onDragStart: () => (dragFolder.current = f.id),
                  onDragOver: (e) => dragFolder.current && e.preventDefault(),
                  onDrop: () => dragFolder.current && moveFolder(dragFolder.current, i - 1),
                  onDragEnd: () => (dragFolder.current = null),
                  onKeyDown: (e) => {
                    if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
                    e.preventDefault();
                    moveFolder(f.id, i - 1 + (e.key === "ArrowUp" ? -1 : 1));
                  },
                } satisfies React.ButtonHTMLAttributes<HTMLButtonElement> & { "data-folder": string })}
              >
                <Icon name={f.id === ALL ? "notes" : folderIcon(f.name)} />
                <span className="truncate">{f.name}</span>
                <span className={`ml-auto text-xs ${on ? "text-rail-accent" : "text-rail-muted"}`}>{count(f.id)}</span>
              </button>
            );
          })}
          {newFolder === null ? (
            <button onClick={() => setNewFolder("")} className={railItem(false) + " text-rail-muted"}>
              <Icon name="plus" /> New folder
            </button>
          ) : (
            <input
              autoFocus
              aria-label="Folder name"
              placeholder="Folder name"
              value={newFolder}
              onChange={(e) => setNewFolder(e.target.value)}
              onBlur={() => addFolder(newFolder)}
              onKeyDown={(e) => {
                if (e.key === "Enter") addFolder(newFolder);
                if (e.key === "Escape") setNewFolder(null);
              }}
              className="mt-1 rounded-md border border-rail-muted bg-rail-hover px-2.5 py-1.5 text-sm text-rail-fg outline-none placeholder:text-rail-muted"
            />
          )}
        </nav>

        <div className="mt-auto flex flex-col gap-2 pt-4 text-sm">
          <p role="status" className="px-2.5 text-rail-fg empty:hidden">{notice}</p>
          <p role="status" className="sr-only">{said}</p>
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center gap-2.5 rounded-md px-2.5 py-1.5 hover:bg-rail-hover">
              <Icon name="transfer" /> <span className="whitespace-nowrap">Import &amp; export</span>
              <span aria-hidden className="ml-auto text-rail-muted transition-transform group-open:rotate-90">›</span>
            </summary>
            <div className="flex flex-col gap-0.5 pl-7 pt-1 text-rail-fg">
              <button onClick={() => zipRef.current?.click()} className="rounded-md px-2 py-1.5 text-left hover:bg-rail-hover">Import from Notion (.zip)</button>
              <button onClick={() => folderRef.current?.click()} className="rounded-md px-2 py-1.5 text-left hover:bg-rail-hover">Import Obsidian vault or folder</button>
              <button onClick={() => filesRef.current?.click()} className="rounded-md px-2 py-1.5 text-left hover:bg-rail-hover">Import Markdown files</button>
              <button onClick={() => save(new Blob([makeZip(exportMarkdown(data))], { type: "application/zip" }), "noodle-markdown", "zip")} className="rounded-md px-2 py-1.5 text-left hover:bg-rail-hover">Export as Markdown</button>
              <button onClick={() => download(data, "noodle-backup")} className="rounded-md px-2 py-1.5 text-left hover:bg-rail-hover">Back up everything</button>
              <button onClick={() => restoreRef.current?.click()} className="rounded-md px-2 py-1.5 text-left hover:bg-rail-hover">Restore from backup</button>
            </div>
          </details>
          <input ref={zipRef} type="file" hidden accept=".zip,application/zip" onChange={importZip} />
          <input ref={folderRef} type="file" hidden {...{ webkitdirectory: "" }} onChange={(e) => importFiles(e, true)} />
          <input ref={filesRef} type="file" hidden multiple accept=".md,.markdown,text/markdown" onChange={(e) => importFiles(e, false)} />
          <input ref={restoreRef} type="file" hidden accept=".json,application/json" onChange={restoreBackup} />

          <SegmentedControl
            label="Theme"
            size="sm"
            className="mx-2.5 flex [&::part(segment)]:px-1.5"
            options={THEME_OPTIONS}
            value={theme}
            onChange={(e) => pickTheme((e.target as HTMLInputElement).value as Theme)}
          >
            <Icon slot="icon-light" name="sun" size={14} />
            <Icon slot="icon-dark" name="moon" size={14} />
            <Icon slot="icon-system" name="system" size={14} />
          </SegmentedControl>
          <p className="px-2.5 pb-1 text-xs text-rail-muted">Your notes stay on this device.</p>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-col">
        {key === DEMO_KEY && (
          <section aria-label="Demo">
            <Alert variant="brand" layout="banner">
              <Badge slot="icon" className="font-mono tracking-wider">DEMO</Badge>
              Edit anything. Changes stay in this demo, separate from your own notes.
              <Button slot="actions" variant="subtle" size="sm" onClick={() => { setData(demoData()); setView("note"); setFolderId(ALL); }}>
                <Icon slot="start" name="reset" size={16} /> Reset demo
              </Button>
              <Button slot="actions" variant="brand" size="sm" pill href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/`}>Start your own</Button>
            </Alert>
          </section>
        )}
        {saveFailed && (
          <Alert variant="error" layout="banner" live>
            Couldn&apos;t save: browser storage is full. Recent changes may be lost if you close this tab.
          </Alert>
        )}
        <div className="flex min-h-0 flex-1">
          {(hidden.rail || (hidden.list && view === "note")) && (
            <nav aria-label="Hidden panels" className="flex w-11 shrink-0 flex-col items-center gap-1 border-r border-line bg-background py-2">
              {hidden.rail && (
                <IconButton label="Show sidebar" size="sm" data-layout="show-rail" onClick={() => layout({ rail: false })}>
                  <Icon name="panel" size={16} />
                </IconButton>
              )}
              {hidden.list && view === "note" && (
                <IconButton label="Show note list" size="sm" data-layout="show-list" onClick={() => layout({ list: false })}>
                  <Icon name="notes" size={16} />
                </IconButton>
              )}
            </nav>
          )}
          {view === "note" && !hidden.list && (
            <section className="relative flex shrink-0 flex-col border-r border-line bg-background" style={{ width: width.list }} aria-labelledby="list-title">
              <Resizer label="Resize note list" value={width.list} min={220} max={520} reset={WIDTH.list} onChange={(w) => resize({ list: w })} className="-right-1" />
              <div className="px-4 pb-3 pt-4">
                <div className="flex items-center gap-2">
                  <h2 id="list-title" className="min-w-0 flex-1 truncate text-2xl font-semibold tracking-tight">{query ? "Search" : folderName}</h2>
                  <IconButton label="Hide note list" size="sm" data-layout="hide-list" className="text-muted" onClick={() => layout({ list: true })}>
                    <Icon name="panel" size={16} />
                  </IconButton>
                </div>
                <p className="font-mono text-xs text-muted">{list.length} {list.length === 1 ? "note" : "notes"}</p>
                <TextInput
                  type="search"
                  size="sm"
                  label="Search all notes"
                  placeholder="Search notes"
                  value={query}
                  onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
                  className="mt-3"
                />
                <p className="mt-4 font-mono text-[11px] uppercase tracking-wider text-muted">Last edited ↓</p>
              </div>
              <ul className="flex-1 overflow-y-auto px-2 pb-2">
                {list.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">{query ? "No matches" : "No notes here yet. Press ⌥N."}</li>}
                {list.map((n) => (
                  <li key={n.id}>
                    <button
                      onClick={() => openNote(n.id)}
                      aria-current={n.id === noteId ? "page" : undefined}
                      className={`w-full rounded-lg px-3 py-2.5 text-left ${n.id === noteId ? "bg-selected" : "hover:bg-hover"}`}
                    >
                      <div className="truncate text-[15px] font-semibold">{n.title || "New note"}</div>
                      <div className="line-clamp-2 text-sm text-muted">{notePreview(n)}</div>
                      <div className="mt-1 font-mono text-[11px] text-muted">{new Date(n.updatedAt).toLocaleDateString([], { month: "short", day: "numeric" })}</div>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <main
            className={`relative min-h-0 min-w-0 flex-1 bg-panel ${note && burning === note.id && view === "note" ? "burning" : ""}`}
            onAnimationEnd={(e) => e.animationName === "burn" && finishBurn()}
          >
        {view === "graph" ? (
          <GraphView data={data} onOpen={openNote} />
        ) : view === "burned" ? (
          <BurnedView
            burned={data.burned ?? []}
            onRestore={(id) => restore(id, false)}
            onForget={(id) => setData((d) => d && { ...d, burned: d.burned?.filter((n) => n.id !== id) })}
          />
        ) : note ? (
          <div key={note.id} className="note-in h-full">
          <Editor
            note={note}
            notes={data.notes}
            onChange={(patch) => updateNote(note.id, patch)}
            onOpen={openNote}
            onCreateChild={(title) => createNote(note.id, title)}
            onRename={(id, title) => updateNote(id, { title })}
            onDelete={() => deleteNote(note.id)}
            onOpenTitle={(title) => {
              const hit = data.notes.find((n) => n.title.trim().toLowerCase() === title.toLowerCase());
              if (hit) openNote(hit.id);
              else createNote(null, title);
            }}
          />
          </div>
        ) : (
          <div className="grid h-full place-items-center text-sm text-muted">Select a note or press ⌥N</div>
        )}
          </main>
        </div>
      </div>

      {undo && (
        <div role="status" className="toast fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-foreground py-1.5 pl-4 pr-1.5 text-sm text-background shadow-lg">
          <Icon name="flame" size={16} className="text-[#ff8a3d]" />
          <span className="max-w-64 truncate">Burned &ldquo;{undo.title}&rdquo;</span>
          <button onClick={() => restore(undo.id)} className="rounded-full px-3 py-1 font-medium hover:bg-background/15">Undo</button>
          <button onClick={() => { setUndo(null); setView("burned"); }} className="rounded-full px-3 py-1 hover:bg-background/15">See burned</button>
        </div>
      )}

      <CommandPalette
        open={palette}
        onClose={() => setPalette(false)}
        data={data}
        onOpenNote={openNote}
        commands={commands}
      />
    </div>
  );
}
