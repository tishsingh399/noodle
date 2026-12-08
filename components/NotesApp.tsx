"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import Editor from "./Editor";
import Icon, { type IconName } from "./Icon";
import GraphView from "./GraphView";
import CommandPalette, { type Command } from "./CommandPalette";
import { STORAGE_KEY, listedNotes, newBlock, noteSearchText, notePreview, parseData, syncRowTitle, uid, unlinkPage, type Data, type Note } from "@/lib/notes";
import { exportMarkdown, importMarkdown } from "@/lib/markdown";
import { makeZip } from "@/lib/zip";
import { readZip } from "@/lib/unzip";
import { demoData } from "@/lib/demo";
import { DAILY, TEMPLATES, copyTemplate, dailyNote, ensureFolder, isoDay, templatesIn } from "@/lib/templates";

// ?demo opens a sample workspace in its own storage slot, so a visitor's real notes are never touched.
// Bump the version when the sample content changes, so returning visitors see the new demo.
const DEMO_KEY = "notes-app:demo-v3";

const ALL = "all";
const THEME_KEY = "noodle:theme";
type Theme = "light" | "dark" | "system";

export default function NotesApp() {
  const [data, setData] = useState<Data | null>(null);
  const [folderId, setFolderId] = useState(ALL);
  const [noteId, setNoteId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [notice, setNotice] = useState("");
  const [view, setView] = useState<"note" | "graph">("note");
  const [palette, setPalette] = useState(false);
  const [theme, setTheme] = useState<Theme>("system");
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

  const deleteNote = (id: string) => {
    if (!confirm("Delete this note? Pages inside it move to the top level.")) return;
    setData((d) => d && {
      ...d,
      notes: d.notes
        .filter((n) => n.id !== id)
        .map((n) => unlinkPage({ ...n, parentId: n.parentId === id ? null : n.parentId }, id)),
    });
    setNoteId(null);
  };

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
  const restore = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !data) return;
    const { data: backup, ok } = parseData(await file.text());
    if (!ok) return alert("That file isn't a Noodle backup, so nothing was changed.");
    if (!confirm(`Replace the notes in this browser with the ${backup.notes.length} ${backup.notes.length === 1 ? "note" : "notes"} in the backup? A copy of your current notes downloads first.`)) return;
    download(data, "noodle-before-restore");
    localStorage.setItem(`${STORAGE_KEY}:before-restore-${Date.now()}`, JSON.stringify(data));
    setData(backup);
    setFolderId(ALL);
    setNoteId([...backup.notes].sort((a, b) => b.updatedAt - a.updatedAt)[0]?.id ?? null);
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
    { id: "graph", label: "Open graph view", keywords: "map links connections", run: () => setView("graph") },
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
    <div className="grid h-screen grid-cols-[232px_1fr] overflow-hidden">
      <aside className="rail flex min-h-0 flex-col gap-1 overflow-y-auto border-r border-rail-line bg-rail p-3 text-rail-fg" aria-label="Navigation">
        <div className="flex items-center gap-2 px-2 pb-3 pt-1 text-rail-accent">
          <svg aria-hidden width="28" height="20" viewBox="138 76 133 88"><path d="M140.5 131C152.5 131 149.5 79 172.5 79C195.5 79 192.5 135 204.5 135C216.5 135 213.5 79 236.5 79C259.5 79 256.5 131 268.5 131V157C245.5 157 248.5 105 236.5 105C224.5 105 227.5 161 204.5 161C181.5 161 184.5 105 172.5 105C160.5 105 163.5 157 140.5 157V131Z" fill="currentColor" /></svg>
          <span className="text-xl font-semibold tracking-tight">Noodle</span>
        </div>
        <button onClick={() => setPalette(true)} className="flex items-center gap-2.5 rounded-md border border-rail-line px-2.5 py-1.5 text-left text-sm hover:bg-rail-hover">
          <Icon name="search" /> Find anything <kbd className="ml-auto font-sans text-xs text-rail-muted">⌘K</kbd>
        </button>
        <button onClick={() => createNote()} className="flex items-center gap-2.5 rounded-md bg-brand px-2.5 py-1.5 text-left text-sm font-medium text-[#1d1d1f] hover:brightness-105">
          <Icon name="plus" /> New note <kbd className="ml-auto font-sans text-xs opacity-70">⌥N</kbd>
        </button>
        <nav aria-label="Views and folders" className="mt-2 flex flex-col gap-0.5">
          <button aria-current={view === "graph" ? "page" : undefined} onClick={() => setView((v) => (v === "graph" ? "note" : "graph"))} className={railItem(view === "graph")}>
            <Icon name="graph" /> Graph view
          </button>
          <button onClick={openToday} className={railItem(false)}>
            <Icon name="daily" /> Today&apos;s note <kbd className="ml-auto font-sans text-xs text-rail-muted">⌥D</kbd>
          </button>
          <h2 className="px-2.5 pb-1 pt-4 font-mono text-[11px] uppercase tracking-wider text-rail-muted">Your folders</h2>
          {[{ id: ALL, name: "All notes" }, ...data.folders].map((f) => {
            const on = view === "note" && folderId === f.id;
            return (
              <button
                key={f.id}
                aria-current={on ? "page" : undefined}
                onClick={() => { setFolderId(f.id); setQuery(""); setView("note"); }}
                className={railItem(on)}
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
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center gap-2.5 rounded-md px-2.5 py-1.5 hover:bg-rail-hover">
              <Icon name="transfer" /> Import &amp; export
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
          <input ref={restoreRef} type="file" hidden accept=".json,application/json" onChange={restore} />

          <div role="group" aria-label="Theme" className="mx-2.5 flex rounded-md border border-rail-line p-0.5">
            {(["light", "dark", "system"] as const).map((t) => (
              <button
                key={t}
                aria-pressed={theme === t}
                title={t === "system" ? "Match my system" : `${t[0].toUpperCase()}${t.slice(1)}`}
                onClick={() => pickTheme(t)}
                className={`flex flex-1 items-center justify-center gap-1 rounded px-1.5 py-1 text-xs ${theme === t ? "bg-rail-hover text-rail-fg" : "text-rail-muted hover:text-rail-fg"}`}
              >
                <Icon name={t === "light" ? "sun" : t === "dark" ? "moon" : "system"} size={14} />
                <span>{t === "system" ? "Auto" : t[0].toUpperCase() + t.slice(1)}</span>
              </button>
            ))}
          </div>
          <p className="px-2.5 pb-1 text-xs text-rail-muted">Your notes stay on this device.</p>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-col">
        {key === DEMO_KEY && (
          <section aria-label="Demo" className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-banner px-4 py-2 text-sm">
            <span className="rounded border border-current px-1.5 py-0.5 font-mono text-[11px] tracking-wider">DEMO</span>
            <span className="min-w-0 flex-1">Edit anything. Changes stay in this demo, separate from your own notes.</span>
            <button className="flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-black/5 dark:hover:bg-white/10" onClick={() => { setData(demoData()); setView("note"); setFolderId(ALL); }}>
              <Icon name="reset" size={16} /> Reset demo
            </button>
            <a className="rounded-full bg-brand px-3.5 py-1.5 font-medium text-[#1d1d1f] hover:brightness-105" href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/`}>Start your own</a>
          </section>
        )}
        {saveFailed && (
          <p role="alert" className="bg-danger px-4 py-2 text-sm text-white">
            Couldn&apos;t save: browser storage is full. Recent changes may be lost if you close this tab.
          </p>
        )}
        <div className="flex min-h-0 flex-1">
          {view === "note" && (
            <section className="flex w-[300px] shrink-0 flex-col border-r border-line bg-background" aria-labelledby="list-title">
              <div className="px-4 pb-3 pt-4">
                <h2 id="list-title" className="truncate text-2xl font-semibold tracking-tight">{query ? "Search" : folderName}</h2>
                <p className="font-mono text-xs text-muted">{list.length} {list.length === 1 ? "note" : "notes"}</p>
                <input
                  type="search"
                  aria-label="Search all notes"
                  placeholder="Search notes"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="mt-3 w-full rounded-md border border-input-line bg-panel px-3 py-1.5 text-sm outline-none placeholder:text-muted"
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
          <main className="min-h-0 min-w-0 flex-1 bg-panel">
        {view === "graph" ? (
          <GraphView data={data} onOpen={openNote} />
        ) : note ? (
          <Editor
            key={note.id}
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
        ) : (
          <div className="grid h-full place-items-center text-sm text-muted">Select a note or press ⌥N</div>
        )}
          </main>
        </div>
      </div>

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
