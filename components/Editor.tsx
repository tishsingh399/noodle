"use client";

import { useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from "react";
import DatabaseBlock from "./DatabaseBlock";
import DrawingBlock from "./DrawingBlock";
import { newDrawing } from "@/lib/drawing";
import {
  newDatabase,
  BLOCK_OPTIONS, applyShortcut, backspaceAtStart, filterOptions, moveBlock, newBlock, slashQuery, splitBlock,
  type Block, type BlockType, type Note,
} from "@/lib/notes";
import { hasInline, parseInline, toggleWrap, wikiTargets } from "@/lib/inline";

type Props = {
  note: Note;
  notes: Note[];
  onChange: (patch: Partial<Note>) => void;
  onOpen: (id: string) => void;
  onCreateChild: (title?: string) => string;
  onRename: (id: string, title: string) => void;
  onDelete: () => void;
  onOpenTitle: (title: string) => void;
};

const TEXT_STYLE: Record<BlockType, string> = {
  text: "text-[15px] leading-7",
  h1: "text-3xl font-bold leading-tight mt-6",
  h2: "text-xl font-semibold leading-snug mt-4",
  h3: "text-lg font-semibold leading-snug mt-3",
  todo: "text-[15px] leading-7",
  bullet: "text-[15px] leading-7",
  numbered: "text-[15px] leading-7",
  quote: "text-[16px] leading-7 italic",
  callout: "text-[15px] leading-7",
  code: "font-mono text-[13px] leading-6",
  divider: "",
  page: "",
  table: "",
  drawing: "",
};

// Wrappers that give quotes, callouts and code their shape around the text box.
const WRAP: Partial<Record<BlockType, string>> = {
  quote: "border-l-[3px] border-foreground/60 pl-4 my-1",
  callout: "rounded-lg bg-hover px-4 py-3 my-1 flex gap-3",
  code: "rounded-lg bg-hover px-4 py-3 my-1",
};

// ⌘/Ctrl + key wraps the selection in Markdown.
const MARKS: Record<string, string> = { b: "**", i: "*", e: "`", h: "==", x: "~~" };

function Inline({ text, onWiki }: { text: string; onWiki: (title: string) => void }): ReactNode {
  return parseInline(text).map((s, k) => {
    switch (s.kind) {
      case "bold": return <strong key={k}>{s.text}</strong>;
      case "italic": return <em key={k}>{s.text}</em>;
      case "mark": return <mark key={k} className="rounded-sm bg-selected px-0.5 text-foreground">{s.text}</mark>;
      case "strike": return <s key={k}>{s.text}</s>;
      case "code": return <code key={k} className="rounded bg-hover px-1 font-mono text-[0.88em]">{s.text}</code>;
      case "link":
        return <a key={k} href={s.href} target="_blank" rel="noopener noreferrer" tabIndex={-1} className="pointer-events-auto relative z-10 underline decoration-faint underline-offset-4 hover:decoration-foreground">{s.text}</a>;
      case "wiki":
        return <button key={k} type="button" tabIndex={-1} onMouseDown={(e) => { e.preventDefault(); onWiki(s.text); }} className="pointer-events-auto relative z-10 rounded-sm font-medium underline decoration-faint underline-offset-4 hover:bg-hover">{s.text}</button>;
      default: return <span key={k}>{s.text}</span>;
    }
  });
}

export default function Editor({ note, notes, onChange, onOpen, onCreateChild, onRename, onDelete, onOpenTitle }: Props) {
  const refs = useRef(new Map<string, HTMLTextAreaElement>());
  const pending = useRef<{ id: string; caret: number; end?: number } | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [menuIndex, setMenuIndex] = useState(0);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropGap, setDropGap] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const handles = useRef(new Map<string, HTMLButtonElement>());
  const pendingHandle = useRef<string | null>(null);
  const blocks = note.blocks;

  // Grow each textarea to fit its text, then move focus where the last edit asked.
  useLayoutEffect(() => {
    for (const el of refs.current.values()) {
      // A styled block is drawn by its preview; its hidden text box just fills that space.
      if (el.dataset.rich) {
        el.style.height = "";
        continue;
      }
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    }
    if (pendingHandle.current) {
      handles.current.get(pendingHandle.current)?.focus();
      pendingHandle.current = null;
    }
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    const el = refs.current.get(p.id);
    if (el) {
      el.focus();
      el.setSelectionRange(p.caret, p.end ?? p.caret);
    }
  });

  const setBlocks = (next: Block[]) => onChange({ blocks: next.length ? next : [newBlock()] });
  const patchBlock = (i: number, patch: Partial<Block>) => setBlocks(blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)));

  const focusNear = (from: number, step: 1 | -1, caret: "start" | "end") => {
    for (let j = from + step; j >= 0 && j < blocks.length; j += step) {
      const el = refs.current.get(blocks[j].id);
      if (el) {
        el.focus();
        const at = caret === "start" ? 0 : el.value.length;
        el.setSelectionRange(at, at);
        return true;
      }
    }
    return false;
  };

  const applyOption = (i: number, type: BlockType) => {
    const b = blocks[i];
    if (type === "page") {
      const childId = onCreateChild();
      patchBlock(i, { type: "page", text: "", pageId: childId });
      onOpen(childId);
      return;
    }
    if (type === "divider") {
      const after = newBlock();
      pending.current = { id: after.id, caret: 0 };
      setBlocks([...blocks.slice(0, i), { ...b, type: "divider", text: "" }, after, ...blocks.slice(i + 1)]);
      return;
    }
    if (type === "drawing") {
      const after = newBlock();
      pending.current = { id: after.id, caret: 0 };
      setBlocks([...blocks.slice(0, i), { ...b, type: "drawing", text: "", drawing: newDrawing() }, after, ...blocks.slice(i + 1)]);
      return;
    }
    if (type === "table") {
      // Add a text line after the database so typing can continue below it.
      const after = newBlock();
      pending.current = { id: after.id, caret: 0 };
      setBlocks([...blocks.slice(0, i), { ...b, type: "table", text: "", db: newDatabase() }, after, ...blocks.slice(i + 1)]);
      return;
    }
    patchBlock(i, { type, text: "" });
    pending.current = { id: b.id, caret: 0 };
  };

  const onText = (i: number, text: string) => {
    const b = blocks[i];
    const shortcut = b.type === "text" ? applyShortcut(text) : null;
    if (shortcut?.type === "divider") return applyOption(i, "divider");
    patchBlock(i, shortcut ?? { text });
    setMenuIndex(0);
    if (dismissed === b.id && slashQuery(text) === null) setDismissed(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>, i: number) => {
    const b = blocks[i];
    const el = e.currentTarget;
    const q = dismissed === b.id ? null : slashQuery(b.text);

    if (q !== null) {
      const opts = filterOptions(q);
      const n = Math.max(opts.length, 1);
      if (e.key === "ArrowDown") return e.preventDefault(), setMenuIndex((x) => (x + 1) % n);
      if (e.key === "ArrowUp") return e.preventDefault(), setMenuIndex((x) => (x - 1 + n) % n);
      if (e.key === "Escape") return e.preventDefault(), setDismissed(b.id);
      if (e.key === "Enter") {
        e.preventDefault();
        if (opts[menuIndex]) applyOption(i, opts[menuIndex].type);
        else setDismissed(b.id);
        return;
      }
    }

    const mark = (e.metaKey || e.ctrlKey) && b.type !== "code" ? MARKS[e.key.toLowerCase()] : undefined;
    // ⌘H is "hide app" on a Mac, so highlight is ⌘⇧H; the others take no Shift.
    if (mark && e.shiftKey === (mark === "==")) {
      e.preventDefault();
      const r = toggleWrap(b.text, el.selectionStart, el.selectionEnd, mark);
      pending.current = { id: b.id, caret: r.start, end: r.end };
      patchBlock(i, { text: r.text });
      return;
    }
    if (b.type === "code" && e.key === "Enter" && !(e.metaKey || e.ctrlKey)) return; // newlines stay inside code; ⌘↵ leaves it
    if (b.type === "code" && e.key === "Enter") {
      e.preventDefault();
      return addBelow(i);
    }

    if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      pending.current = { id: b.id, caret: el.selectionStart };
      move(i, e.key === "ArrowUp" ? -1 : 1);
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const r = splitBlock(blocks, i, el.selectionStart);
      pending.current = { id: r.focus, caret: 0 };
      setBlocks(r.blocks);
    } else if (e.key === "Backspace" && el.selectionStart === 0 && el.selectionEnd === 0) {
      const r = backspaceAtStart(blocks, i);
      if (!r) return;
      e.preventDefault();
      pending.current = { id: r.focus, caret: r.caret };
      setBlocks(r.blocks);
    } else if (e.key === "ArrowUp" && el.selectionStart === 0) {
      if (focusNear(i, -1, "end")) e.preventDefault();
    } else if (e.key === "ArrowDown" && el.selectionEnd === el.value.length) {
      if (focusNear(i, 1, "start")) e.preventDefault();
    }
  };

  // Pasting a link over selected words turns them into that link.
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>, i: number) => {
    const el = e.currentTarget;
    const url = e.clipboardData.getData("text/plain").trim();
    if (el.selectionStart === el.selectionEnd || !/^https?:\/\/\S+$/.test(url) || blocks[i].type === "code") return;
    e.preventDefault();
    const t = blocks[i].text;
    const linked = `[${t.slice(el.selectionStart, el.selectionEnd)}](${url})`;
    pending.current = { id: blocks[i].id, caret: el.selectionStart + linked.length };
    patchBlock(i, { text: t.slice(0, el.selectionStart) + linked + t.slice(el.selectionEnd) });
  };

  const addBelow = (i: number) => {
    const b = newBlock();
    pending.current = { id: b.id, caret: 0 };
    setBlocks([...blocks.slice(0, i + 1), b, ...blocks.slice(i + 1)]);
  };

  // Keyboard move by one step; announced for screen readers.
  const move = (i: number, step: -1 | 1) => {
    const gap = step === -1 ? i - 1 : i + 2;
    if (gap < 0 || gap > blocks.length) return;
    setBlocks(moveBlock(blocks, i, gap));
    setAnnouncement(`Moved to position ${i + step + 1} of ${blocks.length}`);
  };

  const drop = () => {
    if (dragIndex !== null && dropGap !== null) setBlocks(moveBlock(blocks, dragIndex, dropGap));
    setDragIndex(null);
    setDropGap(null);
  };

  const removeBlock = (i: number) => {
    setBlocks(blocks.filter((_, j) => j !== i));
    focusNear(i, -1, "end");
  };

  const clickBelow = () => {
    const last = blocks[blocks.length - 1];
    if (last.type === "text" && !last.text) return refs.current.get(last.id)?.focus();
    addBelow(blocks.length - 1);
  };

  // Notes that link here with [[this title]].
  const title = note.title.trim().toLowerCase();
  const backlinks = title
    ? notes.filter((n) => n.id !== note.id && n.blocks.some((b) => wikiTargets(b.text).some((t) => t.toLowerCase() === title)))
    : [];

  const trail: Note[] = [];
  for (let p = notes.find((n) => n.id === note.parentId); p; p = notes.find((n) => n.id === p!.parentId)) trail.unshift(p);

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between gap-4 px-8 py-3 text-sm text-muted">
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 truncate">
          {trail.map((p) => (
            <span key={p.id} className="flex items-center gap-1">
              <button className="rounded px-1 hover:bg-hover" onClick={() => onOpen(p.id)}>{p.title || "Untitled"}</button>
              <span aria-hidden>/</span>
            </span>
          ))}
          <span className="truncate px-1">{note.title || "Untitled"}</span>
        </nav>
        <div className="flex shrink-0 items-center gap-3">
          <span>Edited {new Date(note.updatedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</span>
          <button className="rounded px-2 py-1 hover:bg-hover hover:text-danger" onClick={onDelete}>Delete</button>
        </div>
      </header>

      <div className="@container flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl px-12 pb-40 pt-10">
          <h1 className="sr-only">{note.title || "Untitled"}</h1>
          <input
            aria-label="Note title"
            className="mb-4 w-full bg-transparent text-4xl font-bold outline-none placeholder:text-faint"
            placeholder="Untitled"
            value={note.title}
            autoFocus={!note.title}
            onChange={(e) => onChange({ title: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === "ArrowDown") {
                e.preventDefault();
                focusNear(-1, 1, "start");
              }
            }}
          />

          {blocks.map((b, i) => {
            const q = focusedId === b.id && dismissed !== b.id ? slashQuery(b.text) : null;
            const opts = q === null ? [] : filterOptions(q);
            const menuId = `menu-${b.id}`;
            return (
              <div
                key={b.id}
                className={`group relative flex items-start gap-2 ${dragIndex === i ? "opacity-40" : ""}`}
                onDragOver={(e) => {
                  if (dragIndex === null) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  const r = e.currentTarget.getBoundingClientRect();
                  setDropGap(e.clientY < r.top + r.height / 2 ? i : i + 1);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  drop();
                }}
              >
                {dropGap === i && <div aria-hidden className="pointer-events-none absolute -top-px left-0 right-0 h-0.5 rounded bg-accent" />}
                {dropGap === i + 1 && i === blocks.length - 1 && (
                  <div aria-hidden className="pointer-events-none absolute -bottom-px left-0 right-0 h-0.5 rounded bg-accent" />
                )}
                <button
                  aria-label="Add block below"
                  title="Add block below"
                  className="absolute -left-[52px] top-1 grid h-6 w-6 place-items-center rounded text-faint opacity-0 hover:bg-hover hover:text-muted focus:opacity-100 group-hover:opacity-100"
                  onClick={() => addBelow(i)}
                >
                  +
                </button>
                <button
                  ref={(el) => {
                    if (el) handles.current.set(b.id, el);
                    else handles.current.delete(b.id);
                  }}
                  draggable
                  aria-label="Move block. Drag, or use the up and down arrow keys"
                  title="Drag to move (or ⌘⇧↑ / ⌘⇧↓ while typing)"
                  className="absolute -left-7 top-1 grid h-6 w-5 cursor-grab place-items-center rounded text-faint opacity-0 hover:bg-hover hover:text-muted focus:opacity-100 active:cursor-grabbing group-hover:opacity-100"
                  onDragStart={(e) => {
                    setDragIndex(i);
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", b.id); // Firefox won't start a drag without data
                    const row = e.currentTarget.parentElement;
                    if (row) e.dataTransfer.setDragImage(row, 40, 12);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDropGap(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                    e.preventDefault();
                    pendingHandle.current = b.id;
                    move(i, e.key === "ArrowUp" ? -1 : 1);
                  }}
                >
                  <svg aria-hidden width="10" height="14" viewBox="0 0 10 14" fill="currentColor">
                    {[2, 7, 12].flatMap((y) => [<circle key={`a${y}`} cx="2.5" cy={y} r="1.3" />, <circle key={`b${y}`} cx="7.5" cy={y} r="1.3" />])}
                  </svg>
                </button>

                {b.type === "page" ? (
                  <button
                    className="my-0.5 flex w-full items-center gap-2 rounded px-1 py-1 text-left text-[15px] font-medium underline decoration-faint underline-offset-4 hover:bg-hover"
                    onClick={() => b.pageId && onOpen(b.pageId)}
                    onKeyDown={(e) => {
                      if (e.key === "Backspace" || e.key === "Delete") removeBlock(i);
                    }}
                  >
                    <span aria-hidden>📄</span>
                    {notes.find((n) => n.id === b.pageId)?.title || "Untitled"}
                  </button>
                ) : b.type === "divider" ? (
                  <button
                    type="button"
                    aria-label="Divider. Press Backspace or Delete to remove it"
                    className="w-full rounded py-3"
                    onKeyDown={(e) => {
                      if (e.key === "Backspace" || e.key === "Delete") removeBlock(i);
                    }}
                  >
                    <hr aria-hidden className="border-line" />
                  </button>
                ) : b.type === "drawing" && b.drawing ? (
                  <DrawingBlock drawing={b.drawing} onChange={(drawing) => patchBlock(i, { drawing })} onDelete={() => removeBlock(i)} />
                ) : b.type === "table" && b.db ? (
                  <DatabaseBlock
                    db={b.db}
                    notes={notes}
                    onChange={(db) => patchBlock(i, { db })}
                    onDelete={() => removeBlock(i)}
                    onOpenPage={onOpen}
                    onCreatePage={onCreateChild}
                    onRenamePage={onRename}
                  />
                ) : (
                  <div className={`flex w-full items-start gap-2 ${WRAP[b.type] ?? ""}`}>
                    {b.type === "callout" && <span aria-hidden className="leading-7">💡</span>}
                    {b.type === "numbered" && (
                      <span aria-hidden className="mt-0.5 w-5 shrink-0 text-right text-[15px] leading-7 tabular-nums text-muted">
                        {(() => { let n = 1; for (let j = i - 1; j >= 0 && blocks[j].type === "numbered"; j--) n++; return n; })()}.
                      </span>
                    )}
                    {b.type === "todo" && (
                      <input
                        type="checkbox"
                        aria-label="Done"
                        className="mt-[7px] h-4 w-4 shrink-0 accent-accent"
                        checked={!!b.checked}
                        onChange={(e) => patchBlock(i, { checked: e.target.checked })}
                      />
                    )}
                    {b.type === "bullet" && <span aria-hidden className="mt-0.5 w-4 shrink-0 text-center text-lg leading-7">•</span>}
                    {(() => {
                      const rich = b.type !== "code" && focusedId !== b.id && hasInline(b.text);
                      return (
                    <div className="relative min-w-0 flex-1">
                    {rich && (
                      <div aria-hidden className={`pointer-events-none whitespace-pre-wrap break-words py-0.5 ${TEXT_STYLE[b.type]} ${b.checked ? "text-muted line-through" : ""}`}>
                        <Inline text={b.text} onWiki={onOpenTitle} />
                      </div>
                    )}
                    <textarea
                      data-rich={rich || undefined}
                      spellCheck={b.type !== "code"}
                      ref={(el) => {
                        if (el) refs.current.set(b.id, el);
                        else refs.current.delete(b.id);
                      }}
                      rows={1}
                      aria-label={BLOCK_OPTIONS.find((o) => o.type === b.type)?.label}
                      aria-controls={opts.length ? menuId : undefined}
                      aria-activedescendant={opts.length ? `${menuId}-${menuIndex}` : undefined}
                      className={`${rich ? "absolute inset-0 h-full opacity-0" : ""} w-full resize-none overflow-hidden bg-transparent py-0.5 outline-none placeholder:text-faint ${TEXT_STYLE[b.type]} ${b.checked ? "text-muted line-through" : ""}`}
                      placeholder={focusedId === b.id && !b.text ? (b.type === "text" ? "Type / for blocks" : "Empty") : ""}
                      value={b.text}
                      onFocus={() => setFocusedId(b.id)}
                      onBlur={() => setFocusedId((id) => (id === b.id ? null : id))}
                      onChange={(e) => onText(i, e.target.value)}
                      onKeyDown={(e) => onKeyDown(e, i)}
                      onPaste={(e) => onPaste(e, i)}
                    />
                    </div>
                      );
                    })()}
                  </div>
                )}

                {q !== null && (
                  <ul
                    id={menuId}
                    role="listbox"
                    aria-label="Block types"
                    className="absolute left-0 top-full z-10 mt-1 w-64 rounded-lg border border-line bg-panel p-1 shadow-lg"
                  >
                    {opts.length === 0 && <li className="px-3 py-2 text-sm text-muted">No matches</li>}
                    {opts.map((o, k) => (
                      <li
                        key={o.type}
                        id={`${menuId}-${k}`}
                        role="option"
                        aria-selected={k === menuIndex}
                        className={`cursor-pointer rounded-md px-3 py-1.5 ${k === menuIndex ? "bg-hover" : ""}`}
                        onMouseEnter={() => setMenuIndex(k)}
                        // mousedown so the textarea keeps focus until the choice is applied
                        onMouseDown={(e) => {
                          e.preventDefault();
                          applyOption(i, o.type);
                        }}
                      >
                        <div className="text-sm font-medium">{o.label}</div>
                        <div className="text-xs text-muted">{o.hint}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}

          <div aria-hidden className="h-24 cursor-text" onClick={clickBelow} />
          {backlinks.length > 0 && (
            <section aria-label="Linked from" className="border-t border-line pt-4">
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Linked from</h2>
              <ul className="flex flex-col gap-1">
                {backlinks.map((n) => (
                  <li key={n.id}>
                    <button onClick={() => onOpen(n.id)} className="rounded px-1 py-0.5 text-left text-sm underline decoration-faint underline-offset-4 hover:bg-hover">
                      {n.title || "Untitled"}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p aria-live="polite" className="sr-only">{announcement}</p>
        </div>
      </div>
    </div>
  );
}
