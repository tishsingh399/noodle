"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { IconButton } from "@clementine-ds/react";
import Icon from "./Icon";
import { COLORS, DRAW_W, IMAGE_MAX_W, PENS, TEXT_MAX, TEXT_SIZE, imageHeight, inkOrder, strokeD, touches, type Drawing, type InkColor, type Pen, type Stroke } from "@/lib/drawing";

type Tool = Pen | "eraser";

/** Shrink an image file to at most IMAGE_MAX_W wide and encode it as JPEG, so a photo fits in browser storage. */
async function readImage(file: File) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, IMAGE_MAX_W / bmp.width);
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; // transparent PNGs get white paper, not black
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return { src: c.toDataURL("image/jpeg", 0.85), w: c.width, h: c.height };
}
const GROUPS: { label: string; tools: Tool[] }[] = [
  { label: "Draw", tools: ["pen", "felt", "highlighter"] },
  { label: "Annotate", tools: ["arrow", "box", "text"] },
  { label: "Erase", tools: ["eraser"] },
];
const KEYS: Record<string, Tool> = { p: "pen", f: "felt", h: "highlighter", a: "arrow", b: "box", t: "text", e: "eraser" };
const KEY_OF = Object.fromEntries(Object.entries(KEYS).map(([k, t]) => [t, k.toUpperCase()])) as Record<Tool, string>;
const toolLabel = (t: Tool) => (t === "eraser" ? "Eraser" : PENS[t].label);
const isShape = (t: Tool) => t === "arrow" || t === "box";

/** Toolbar picture of each tool, drawn in the chosen colour. */
function Glyph({ tool, color }: { tool: Tool; color: string }) {
  const line = { fill: "none", stroke: color, strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  if (tool === "eraser") return <path d="M4 12l6-6 4 4-6 6H5zM7 9l4 4" {...line} stroke="currentColor" strokeWidth={1.6} />;
  if (tool === "arrow") return <path d="M3.5 14.5 14 4M8 4h6v6" {...line} />;
  if (tool === "box") return <rect x="3" y="4.5" width="12" height="9" rx="1.5" {...line} />;
  if (tool === "text") return <path d="M4 4.5h10M9 4.5v10" {...line} strokeWidth={2.2} />;
  return <path d="M3 15c3-1 4-5 7-6s3-4 5-6" {...line} strokeOpacity={PENS[tool].opacity} strokeWidth={Math.min(PENS[tool].width, 7)} />;
}

// A sketch area inside a note. Pointer drawing (mouse, finger or stylus); tools and colours are keyboard buttons.
export default function DrawingBlock({ drawing, onChange, onDelete }: { drawing: Drawing; onChange: (d: Drawing) => void; onDelete: () => void }) {
  const [tool, setTool] = useState<Tool>("felt");
  const [color, setColor] = useState<InkColor>("ink");
  const [live, setLive] = useState<Stroke | null>(null);
  const cur = useRef<Stroke | null>(null); // the stroke in progress; state copy is only for rendering
  const svg = useRef<SVGSVGElement>(null);
  const [undone, setUndone] = useState<Stroke[]>([]);
  const active = useRef<number | null>(null); // the pointer currently drawing
  const pick = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState("");
  // A text label being typed; the ref makes committing it idempotent (Enter, then the input's blur).
  const [draft, setDraftState] = useState<{ x: number; y: number; value: string } | null>(null);
  const draftRef = useRef(draft);
  const setDraft = (d: typeof draft) => { draftRef.current = d; setDraftState(d); };
  const field = useRef<HTMLInputElement>(null);
  const spot = draft && `${draft.x},${draft.y}`; // a new spot means a new label, even if the input is reused
  useEffect(() => {
    if (spot) requestAnimationFrame(() => field.current?.focus({ preventScroll: true }));
  }, [spot, color]);
  const addImage = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type)) return setProblem("That file isn't a picture Noodle can use. Try PNG, JPEG or WebP.");
    try {
      const image = await readImage(file);
      const bottom = Math.max(0, ...drawing.strokes.flatMap((s) => s.points.filter((_, i) => i % 2)));
      setProblem("");
      onChange({ ...drawing, image, height: Math.max(imageHeight(image), bottom + 24) });
    } catch {
      setProblem("Couldn't open that picture.");
    }
  };

  const add = (s: Stroke) => {
    const bottom = Math.max(...s.points.filter((_, i) => i % 2)) + (s.pen === "text" ? TEXT_SIZE : 0);
    // The canvas grows when you draw near its bottom edge.
    const height = bottom > drawing.height - 40 ? drawing.height + 160 : drawing.height;
    setUndone([]);
    onChange({ ...drawing, height, strokes: [...drawing.strokes, s] });
  };
  const commit = () => {
    const d = draftRef.current;
    if (!d) return;
    setDraft(null);
    const text = d.value.trim().slice(0, TEXT_MAX);
    if (text) add({ pen: "text", color, points: [d.x, d.y], text });
  };
  const choose = (t: Tool) => {
    commit();
    setTool(t);
  };

  const at = (e: PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const k = DRAW_W / r.width;
    return [Math.round((e.clientX - r.left) * k), Math.round((e.clientY - r.top) * k)];
  };
  const erase = (x: number, y: number) => {
    const left = drawing.strokes.filter((s) => !touches(s, x, y, 8));
    if (left.length !== drawing.strokes.length) onChange({ ...drawing, strokes: left });
  };
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    active.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId); // keep the stroke when the pen leaves the canvas
    } catch {}
    // Focus the block so ⌘Z undoes strokes here, not text elsewhere.
    e.currentTarget.parentElement?.focus({ preventScroll: true });
    const [x, y] = at(e);
    commit(); // clicking the canvas finishes any label being typed
    if (tool === "eraser") return erase(x, y);
    if (tool === "text") return setDraft({ x, y: Math.max(0, y - TEXT_SIZE / 2), value: "" });
    cur.current = { pen: tool, color, points: isShape(tool) ? [x, y, x, y] : [x, y] };
    setLive(cur.current);
  };
  const move = (e: PointerEvent) => {
    if (active.current !== e.pointerId) return;
    const [x, y] = at(e);
    if (tool === "eraser") return erase(x, y);
    const s = cur.current;
    if (!s) return;
    const p = s.points;
    if (isShape(s.pen)) {
      cur.current = { ...s, points: [p[0], p[1], x, y] };
      return setLive(cur.current);
    }
    // Skip points under 2 units apart: smaller saved notes, no visible difference.
    if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 2) return;
    cur.current = { ...s, points: [...p, x, y] };
    setLive(cur.current);
  };
  const up = () => {
    active.current = null;
    const live = cur.current;
    cur.current = null;
    setLive(null);
    if (!live) return;
    const [a, b, c, d] = live.points;
    if (isShape(live.pen)) return Math.hypot(c - a, d - b) >= 6 ? add(live) : undefined; // a click is not an arrow
    add(live.points.length === 2 ? { ...live, points: [...live.points, ...live.points] } : live);
  };
  const undo = () => {
    const last = drawing.strokes.at(-1);
    if (!last) return;
    setUndone([...undone, last]);
    onChange({ ...drawing, strokes: drawing.strokes.slice(0, -1) });
  };
  const redo = () => {
    const s = undone.at(-1);
    if (!s) return;
    setUndone(undone.slice(0, -1));
    onChange({ ...drawing, strokes: [...drawing.strokes, s] });
  };

  const btn = "flex h-8 items-center gap-1.5 rounded-md min-w-7 justify-center px-1.5 text-xs text-muted hover:bg-hover hover:text-foreground aria-pressed:bg-selected aria-pressed:text-foreground";
  const strokes = live ? [...drawing.strokes, live] : drawing.strokes;
  return (
    <div
      role="group"
      aria-label="Drawing"
      tabIndex={-1}
      className="@container my-2 w-full rounded-lg border border-line outline-none"
      onPaste={(e) => {
        const file = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
        if (!file) return;
        e.preventDefault();
        addImage(file);
      }}
      onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
      onDrop={(e) => {
        const file = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"));
        if (!file) return;
        e.preventDefault();
        addImage(file);
      }}
      onKeyDown={(e) => {
        if ((e.target as HTMLElement).tagName === "INPUT") return; // typing a label: keys are text
        const key = e.key.toLowerCase();
        if (!e.metaKey && !e.ctrlKey && !e.altKey && KEYS[key]) {
          e.preventDefault();
          return choose(KEYS[key]);
        }
        if (!(e.metaKey || e.ctrlKey) || key !== "z") return;
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) redo();
        else undo();
      }}
    >
      <div className="flex flex-wrap items-center gap-1 border-b border-line p-1.5">
        {GROUPS.map((g) => (
          <div key={g.label} role="group" aria-label={g.label} className="flex items-center gap-0.5 rounded-lg bg-hover/60 p-0.5">
            {g.tools.map((t) => (
              <button key={t} type="button" aria-pressed={tool === t} aria-keyshortcuts={KEY_OF[t]} onClick={() => choose(t)} title={`${toolLabel(t)} (${KEY_OF[t]})`} className={`${btn} group`}>
                {/* The chosen tool lifts slightly, like picking up a pen. */}
                <svg aria-hidden width="18" height="18" viewBox="0 0 18 18" className="transition-transform duration-200 ease-out group-aria-pressed:-translate-y-0.5 group-aria-pressed:-rotate-12">
                  <Glyph tool={t} color={COLORS[color].value} />
                </svg>
                <span className="sr-only @3xl:not-sr-only">{toolLabel(t)}</span>
              </button>
            ))}
          </div>
        ))}
        <span aria-hidden className="mx-1 h-5 w-px bg-line" />
        <div role="group" aria-label="Colour" className="flex items-center gap-0">
          {(Object.keys(COLORS) as InkColor[]).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={color === c}
              aria-label={COLORS[c].label}
              title={COLORS[c].label}
              onClick={() => { setColor(c); if (tool === "eraser") setTool("felt"); }} // keeps a label being typed, in the new colour
              className="grid size-7 place-items-center rounded-full hover:bg-hover"
            >
              <span className={`size-4 rounded-full border border-muted/60 transition-transform ${color === c ? "scale-125 ring-2 ring-accent ring-offset-1 ring-offset-background" : ""}`} style={{ background: COLORS[c].value === "currentColor" ? (drawing.image ? "#1d1d1f" : "var(--foreground)") : COLORS[c].value }} />
            </button>
          ))}
        </div>
        <span className="ml-auto flex items-center gap-0">
          <input ref={pick} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" hidden onChange={(e) => { addImage(e.target.files?.[0]); e.target.value = ""; }} />
          {drawing.image ? (
            <IconButton label="Remove image" size="sm" onClick={() => onChange({ ...drawing, image: undefined })}><Icon name="image" size={16} className="opacity-50" /></IconButton>
          ) : (
            <IconButton label="Add an image to draw on (or paste or drop one)" size="sm" onClick={() => pick.current?.click()}><Icon name="image" size={16} /></IconButton>
          )}
          <IconButton label="Undo (⌘Z)" size="sm" disabled={!drawing.strokes.length} onClick={undo}><Icon name="undo" size={16} /></IconButton>
          <IconButton label="Redo (⇧⌘Z)" size="sm" disabled={!undone.length} onClick={redo}><Icon name="redo" size={16} /></IconButton>
          <IconButton label="Clear drawing" size="sm" disabled={!drawing.strokes.length} onClick={() => onChange({ ...drawing, strokes: [] })}><Icon name="reset" size={16} /></IconButton>
          <IconButton label="Delete drawing" size="sm" onClick={onDelete}><Icon name="trash" size={16} /></IconButton>
        </span>
      </div>
      <div className="relative">
      <svg
        ref={svg}
        role="img"
        aria-label={`${drawing.image ? "Image" : drawing.strokes.length ? "Drawing" : "Empty drawing area"}${drawing.strokes.length ? ` with ${drawing.strokes.length} ${drawing.strokes.length === 1 ? "stroke" : "strokes"}` : ""}`}
        viewBox={`0 0 ${DRAW_W} ${drawing.height}`}
        className={`block w-full touch-none select-none text-foreground ${tool === "eraser" ? "cursor-cell" : tool === "text" ? "cursor-text" : "cursor-crosshair"}`}
        style={drawing.image ? { color: "#1d1d1f" } : undefined} // on a picture, ink is black in both themes (as in the export)
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {drawing.image && <image href={drawing.image.src} width={DRAW_W} height={imageHeight(drawing.image)} className="pointer-events-none" />}
        {inkOrder(strokes).map((s, i) =>
          s.pen === "text" ? (
            // A halo in the paper colour keeps labels readable over busy pictures.
            <text key={i} x={s.points[0]} y={s.points[1]} dominantBaseline="hanging" fontSize={TEXT_SIZE} fontWeight={600} fill={COLORS[s.color].value} stroke={drawing.image ? "#fff" : "var(--background)"} strokeWidth={4} strokeLinejoin="round" paintOrder="stroke">{s.text}</text>
          ) : (
            <path key={i} d={strokeD(s)} fill="none" stroke={COLORS[s.color].value} strokeOpacity={PENS[s.pen].opacity} strokeWidth={PENS[s.pen].width} strokeLinecap="round" strokeLinejoin="round" />
          ),
        )}
        {!drawing.strokes.length && !live && !drawing.image && (
          <text x={DRAW_W / 2} y={drawing.height / 2} textAnchor="middle" className="fill-faint text-sm">Draw or annotate here, or paste or drop an image</text>
        )}
      </svg>
      {draft && (
        <input
          ref={field}
          aria-label="Label text"
          placeholder="Type a label"
          maxLength={TEXT_MAX}
          value={draft.value}
          onChange={(e) => setDraft({ ...draft, value: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") { setDraft(null); e.currentTarget.closest<HTMLElement>("[role=group]")?.focus(); }
            e.stopPropagation();
          }}
          // Leaving the drawing keeps the label; clicks inside it (canvas, colours) are handled there.
          onBlur={(e) => { if (!e.currentTarget.closest("[aria-label=Drawing]")?.contains(e.relatedTarget)) commit(); }}
          className="absolute min-w-32 rounded-sm border border-dashed border-accent bg-transparent px-0.5 font-semibold outline-none [field-sizing:content] placeholder:font-normal placeholder:text-faint"
          style={{
            left: `${(draft.x / DRAW_W) * 100}%`,
            top: `${(draft.y / drawing.height) * 100}%`,
            fontSize: `${(TEXT_SIZE / DRAW_W) * 100}cqw`, // same size as the finished label at any canvas width
            color: COLORS[color].value === "currentColor" ? (drawing.image ? "#1d1d1f" : "var(--foreground)") : COLORS[color].value,
          }}
        />
      )}
      </div>
      <p role="status" className="px-3 pb-2 text-xs text-danger empty:hidden">{problem}</p>
    </div>
  );
}
