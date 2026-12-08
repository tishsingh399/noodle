"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { noteSearchText, type Data } from "@/lib/notes";

export type Command = { id: string; label: string; hint?: string; keywords?: string; run: () => void };

type Item = { key: string; label: string; detail?: string; run: () => void };

/** ⌘K: jump to any note or run a command. Built on <dialog>, which traps focus and closes on Escape. */
export default function CommandPalette({ open, onClose, data, commands, onOpenNote }: {
  open: boolean;
  onClose: () => void;
  data: Data;
  commands: Command[];
  onOpenNote: (id: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const s = q.trim().toLowerCase();
    const folder = new Map(data.folders.map((f) => [f.id, f.name]));
    // Title matches first (starts-with before contains), then notes whose text matches.
    // Text inside notes only counts from the start of a word, so "no" doesn't match every "not".
    const word = new RegExp(`(^|[^\\p{L}\\p{N}])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u");
    const rank = (t: string, body: string) => (t.startsWith(s) ? 0 : t.includes(s) ? 1 : s.length > 2 && word.test(body) ? 2 : 3);
    const notes = data.notes
      .map((n) => ({ n, r: s ? rank((n.title || "untitled").toLowerCase(), noteSearchText(n)) : 0 }))
      .filter((x) => x.r < 3)
      .sort((a, b) => a.r - b.r || b.n.updatedAt - a.n.updatedAt)
      .slice(0, s ? 30 : 8)
      .map(({ n, r }) => ({ r, key: n.id, label: n.title || "Untitled", detail: folder.get(n.folderId), run: () => onOpenNote(n.id) }));
    const cmds = commands
      .filter((c) => !s || `${c.label} ${c.keywords ?? ""}`.toLowerCase().includes(s))
      .map((c) => ({ key: `cmd:${c.id}`, label: c.label, detail: c.hint, run: c.run }));
    // Title matches, then commands, then notes that only mention the words.
    return s ? [...notes.filter((x) => x.r < 2), ...cmds, ...notes.filter((x) => x.r === 2)] : [...cmds, ...notes];
  }, [q, data, commands, onOpenNote]);

  const pick = (i: number) => {
    const it = items[i];
    if (!it) return;
    onClose();
    it.run();
  };

  return (
    <dialog
      ref={ref}
      aria-label="Search notes and commands"
      onClose={() => { setQ(""); setActive(0); onClose(); }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="mx-auto mt-[12vh] w-[min(560px,92vw)] rounded-xl border border-line bg-panel p-0 text-foreground shadow-2xl backdrop:bg-black/30"
    >
      <input
        autoFocus
        role="combobox"
        aria-expanded
        aria-controls="palette-list"
        aria-activedescendant={items[active] ? `palette-${active}` : undefined}
        placeholder="Find a note or run a command…"
        value={q}
        onChange={(e) => { setQ(e.target.value); setActive(0); }}
        onKeyDown={(e) => {
          const n = Math.max(items.length, 1);
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % n); }
          if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + n) % n); }
          if (e.key === "Enter") { e.preventDefault(); pick(active); }
        }}
        className="w-full border-b border-line bg-transparent px-4 py-3.5 text-[15px] outline-none"
      />
      <ul id="palette-list" role="listbox" aria-label="Results" className="max-h-[50vh] overflow-y-auto p-1.5">
        {items.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">Nothing matches “{q}”</li>}
        {items.map((it, i) => (
          <li
            key={it.key}
            id={`palette-${i}`}
            role="option"
            aria-selected={i === active}
            onMouseEnter={() => setActive(i)}
            onMouseDown={(e) => { e.preventDefault(); pick(i); }}
            className={`flex cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-sm ${i === active ? "bg-hover" : ""}`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span aria-hidden className="w-4 shrink-0 text-center text-muted">{it.key.startsWith("cmd:") ? "›" : "▢"}</span>
              <span className="truncate">{it.label}</span>
            </span>
            {it.detail && <span className="shrink-0 text-xs text-muted">{it.detail}</span>}
          </li>
        ))}
      </ul>
    </dialog>
  );
}
