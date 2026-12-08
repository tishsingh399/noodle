"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import Editor from "./Editor";
import { STORAGE_KEY, listedNotes, newBlock, noteSearchText, notePreview, parseData, syncRowTitle, uid, unlinkPage, type Data, type Note } from "@/lib/notes";
import { exportMarkdown, importMarkdown } from "@/lib/markdown";
import { makeZip } from "@/lib/zip";

const ALL = "all";

export default function NotesApp() {
  const [data, setData] = useState<Data | null>(null);
  const [folderId, setFolderId] = useState(ALL);
  const [noteId, setNoteId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [notice, setNotice] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  // Load once on the client. Unreadable saved data is backed up, never silently overwritten.
  useEffect(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    const { data, ok } = parseData(raw);
    if (!ok && raw) localStorage.setItem(`${STORAGE_KEY}:unreadable-${Date.now()}`, raw);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage only exists after mount
    setData(data);
    setNoteId([...data.notes].sort((a, b) => b.updatedAt - a.updatedAt)[0]?.id ?? null);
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
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the banner once storage works again
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  }, [data]);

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

  // Markdown files are added next to what's already here; nothing is replaced.
  const importFiles = async (e: ChangeEvent<HTMLInputElement>, fromFolder: boolean) => {
    const list = [...(e.target.files ?? [])];
    e.target.value = "";
    const md = list.filter((f) => /\.(md|markdown)$/i.test(f.name) && !/(^|\/)\.(obsidian|trash)\//.test(f.webkitRelativePath));
    if (!data || !md.length) return setNotice(list.length ? "No Markdown files found there." : "");
    // A folder's own name holds its root notes; its sub-folders become Noodle folders.
    const root = fromFolder ? md[0].webkitRelativePath.split("/")[0] : "Imported";
    const files = await Promise.all(md.map(async (f) => ({ path: fromFolder ? f.webkitRelativePath.split("/").slice(1).join("/") : f.name, text: await f.text() })));
    const r = importMarkdown(data, files, root);
    setData(r.data);
    setFolderId(ALL);
    setNotice(`Imported ${r.count} ${r.count === 1 ? "note" : "notes"}.`);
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
        searchRef.current?.focus();
      } else if (e.altKey && e.code === "KeyN") {
        e.preventDefault();
        createNote();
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
  const listed = listedNotes(data.notes);
  const count = (fid: string) => listed.filter((n) => fid === ALL || n.folderId === fid).length;

  return (
    <div className="grid h-screen grid-cols-[220px_300px_1fr] overflow-hidden">
      <aside className="flex flex-col gap-1 border-r border-line bg-sidebar p-3" aria-label="Folders">
        <h2 className="px-2 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted">Folders</h2>
        {[{ id: ALL, name: "All notes" }, ...data.folders].map((f) => (
          <button
            key={f.id}
            aria-current={folderId === f.id}
            onClick={() => { setFolderId(f.id); setQuery(""); }}
            className={`flex items-center justify-between rounded-md px-2 py-1.5 text-left text-sm ${folderId === f.id ? "bg-selected font-medium" : "hover:bg-hover"}`}
          >
            <span className="truncate">{f.name}</span>
            <span className="text-xs text-muted">{count(f.id)}</span>
          </button>
        ))}
        {newFolder === null ? (
          <button onClick={() => setNewFolder("")} className="mt-1 rounded-md px-2 py-1.5 text-left text-sm text-muted hover:bg-hover">
            + New folder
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
            className="mt-1 rounded-md border border-line bg-panel px-2 py-1 text-sm outline-none focus:border-accent"
          />
        )}
        <div className="mt-auto flex flex-col gap-1 border-t border-line pt-2 text-sm text-muted">
          <p role="status" className="px-2 empty:hidden">{notice}</p>
          <details className="group">
            <summary className="cursor-pointer list-none rounded-md px-2 py-1.5 hover:bg-hover">
              <span aria-hidden className="mr-1 inline-block transition-transform group-open:rotate-90">›</span>Import &amp; export
            </summary>
            <div className="flex flex-col gap-1 pl-3 pt-1">
              <button onClick={() => save(new Blob([makeZip(exportMarkdown(data))], { type: "application/zip" }), "noodle-markdown", "zip")} className="rounded-md px-2 py-1.5 text-left hover:bg-hover">
                Export as Markdown
              </button>
              <label className="cursor-pointer rounded-md px-2 py-1.5 hover:bg-hover focus-within:ring-2 focus-within:ring-accent">
                Import Markdown files
                <input type="file" multiple accept=".md,.markdown,text/markdown" onChange={(e) => importFiles(e, false)} className="sr-only" />
              </label>
              <label className="cursor-pointer rounded-md px-2 py-1.5 hover:bg-hover focus-within:ring-2 focus-within:ring-accent">
                Import a folder (Obsidian, Notion)
                <input type="file" {...{ webkitdirectory: "" }} onChange={(e) => importFiles(e, true)} className="sr-only" />
              </label>
              <button onClick={() => download(data, "noodle-backup")} className="rounded-md px-2 py-1.5 text-left hover:bg-hover">
                Back up everything
              </button>
              <label className="cursor-pointer rounded-md px-2 py-1.5 hover:bg-hover focus-within:ring-2 focus-within:ring-accent">
                Restore from backup
                <input type="file" accept=".json,application/json" onChange={restore} className="sr-only" />
              </label>
            </div>
          </details>
        </div>
      </aside>

      <section className="flex min-h-0 flex-col border-r border-line" aria-label="Notes">
        <div className="flex items-center gap-2 p-3">
          <input
            ref={searchRef}
            type="search"
            aria-label="Search all notes"
            placeholder="Search  ⌘K"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="min-w-0 flex-1 rounded-md bg-hover px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-accent"
          />
          <button
            onClick={() => createNote()}
            title="New note (⌥N)"
            aria-label="New note"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-lg hover:bg-hover"
          >
            ✎
          </button>
        </div>
        <ul className="flex-1 overflow-y-auto px-2 pb-2">
          {list.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">{query ? "No matches" : "No notes yet. Press ⌥N."}</li>}
          {list.map((n) => (
            <li key={n.id}>
              <button
                onClick={() => setNoteId(n.id)}
                aria-current={n.id === noteId}
                className={`w-full rounded-md px-3 py-2.5 text-left ${n.id === noteId ? "bg-selected" : "hover:bg-hover"}`}
              >
                <div className="truncate text-sm font-semibold">{n.title || "New note"}</div>
                <div className="flex gap-2 text-xs text-muted">
                  <span className="shrink-0">{new Date(n.updatedAt).toLocaleDateString([], { month: "short", day: "numeric" })}</span>
                  <span className="truncate">{notePreview(n)}</span>
                </div>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <main className="min-h-0 bg-panel">
        {saveFailed && (
          <p role="alert" className="bg-danger px-4 py-2 text-sm text-white">
            Couldn&apos;t save: browser storage is full. Recent changes may be lost if you close this tab.
          </p>
        )}
        {note ? (
          <Editor
            key={note.id}
            note={note}
            notes={data.notes}
            onChange={(patch) => updateNote(note.id, patch)}
            onOpen={setNoteId}
            onCreateChild={(title) => createNote(note.id, title)}
            onRename={(id, title) => updateNote(id, { title })}
            onDelete={() => deleteNote(note.id)}
            onOpenTitle={(title) => {
              const hit = data.notes.find((n) => n.title.trim().toLowerCase() === title.toLowerCase());
              if (hit) setNoteId(hit.id);
              else createNote(null, title);
            }}
          />
        ) : (
          <div className="grid h-full place-items-center text-sm text-muted">Select a note or press ⌥N</div>
        )}
      </main>
    </div>
  );
}
