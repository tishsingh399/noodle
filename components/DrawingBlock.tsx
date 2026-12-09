"use client";

import { useRef, useState, type PointerEvent } from "react";
import { IconButton } from "@clementine-ds/react";
import Icon from "./Icon";
import { COLORS, DRAW_W, IMAGE_MAX_W, PENS, imageHeight, inkOrder, pathD, touches, type Drawing, type InkColor, type Pen, type Stroke } from "@/lib/drawing";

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
const TOOLS: Tool[] = ["pen", "felt", "highlighter", "eraser"];

// A sketch area inside a note. Pointer drawing (mouse, finger or stylus); tools and colours are keyboard buttons.
export default function DrawingBlock({ drawing, onChange, onDelete }: { drawing: Drawing; onChange: (d: Drawing) => void; onDelete: () => void }) {
  const [tool, setTool] = useState<Tool>("felt");
  const [color, setColor] = useState<InkColor>("ink");
  const [live, setLive] = useState<Stroke | null>(null);
  const cur = useRef<Stroke | null>(null); // the stroke in progress; state copy is only for rendering
  const svg = useRef<SVGSVGElement>(null);
  const undone = useRef<Stroke[]>([]);
  const active = useRef<number | null>(null); // the pointer currently drawing
  const pick = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState("");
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
    if (tool === "eraser") return erase(x, y);
    cur.current = { pen: tool, color, points: [x, y] };
    setLive(cur.current);
  };
  const move = (e: PointerEvent) => {
    if (active.current !== e.pointerId) return;
    const [x, y] = at(e);
    if (tool === "eraser") return erase(x, y);
    const s = cur.current;
    if (!s) return;
    const p = s.points;
    // Skip points under 2 units apart: smaller saved notes, no visible difference.
    if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 2) return;
    cur.current = { ...s, points: [...p, x, y] };
    setLive(cur.current);
  };
  const up = () => {
    active.current = null;
    const live = cur.current;
    cur.current = null;
    if (!live) return;
    const bottom = Math.max(...live.points.filter((_, i) => i % 2));
    // The canvas grows when you draw near its bottom edge.
    const height = bottom > drawing.height - 40 ? drawing.height + 160 : drawing.height;
    undone.current = [];
    onChange({ ...drawing, height, strokes: [...drawing.strokes, live.points.length === 2 ? { ...live, points: [...live.points, ...live.points] } : live] });
    setLive(null);
  };
  const undo = () => {
    const last = drawing.strokes.at(-1);
    if (!last) return;
    undone.current.push(last);
    onChange({ ...drawing, strokes: drawing.strokes.slice(0, -1) });
  };
  const redo = () => {
    const s = undone.current.pop();
    if (s) onChange({ ...drawing, strokes: [...drawing.strokes, s] });
  };

  const btn = "flex h-8 items-center gap-1.5 rounded-md px-2 text-xs text-muted hover:bg-hover hover:text-foreground aria-pressed:bg-selected aria-pressed:text-foreground";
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
        if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) redo();
        else undo();
      }}
    >
      <div className="flex flex-wrap items-center gap-1 border-b border-line p-1.5">
        {TOOLS.map((t) => (
          <button key={t} type="button" aria-pressed={tool === t} onClick={() => setTool(t)} title={t === "eraser" ? "Eraser" : PENS[t].label} className={`${btn} group`}>
            {/* The chosen nib lifts slightly, like picking up a pen. */}
            <svg aria-hidden width="18" height="18" viewBox="0 0 18 18" className="transition-transform duration-200 ease-out group-aria-pressed:-translate-y-0.5 group-aria-pressed:-rotate-12">
              {t === "eraser" ? (
                <path d="M4 12l6-6 4 4-6 6H5zM7 9l4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
              ) : (
                <path d="M3 15c3-1 4-5 7-6s3-4 5-6" fill="none" stroke={COLORS[color].value} strokeOpacity={PENS[t].opacity} strokeWidth={Math.min(PENS[t].width, 7)} strokeLinecap="round" />
              )}
            </svg>
            <span className="sr-only @xl:not-sr-only">{t === "eraser" ? "Eraser" : PENS[t].label}</span>
          </button>
        ))}
        <span aria-hidden className="mx-1 h-5 w-px bg-line" />
        <div role="group" aria-label="Colour" className="flex items-center gap-1">
          {(Object.keys(COLORS) as InkColor[]).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={color === c}
              aria-label={COLORS[c].label}
              title={COLORS[c].label}
              onClick={() => { setColor(c); if (tool === "eraser") setTool("felt"); }}
              className="grid size-8 place-items-center rounded-full hover:bg-hover"
            >
              <span className={`size-4 rounded-full border border-muted/60 transition-transform ${color === c ? "scale-125 ring-2 ring-accent ring-offset-1 ring-offset-background" : ""}`} style={{ background: COLORS[c].value === "currentColor" ? (drawing.image ? "#1d1d1f" : "var(--foreground)") : COLORS[c].value }} />
            </button>
          ))}
        </div>
        <span className="ml-auto flex items-center gap-1">
          <input ref={pick} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" hidden onChange={(e) => { addImage(e.target.files?.[0]); e.target.value = ""; }} />
          {drawing.image ? (
            <IconButton label="Remove image" size="sm" onClick={() => onChange({ ...drawing, image: undefined })}><Icon name="image" size={16} className="opacity-50" /></IconButton>
          ) : (
            <IconButton label="Add an image to draw on (or paste or drop one)" size="sm" onClick={() => pick.current?.click()}><Icon name="image" size={16} /></IconButton>
          )}
          <IconButton label="Undo (⌘Z)" size="sm" disabled={!drawing.strokes.length} onClick={undo}><Icon name="undo" size={16} /></IconButton>
          <IconButton label="Clear drawing" size="sm" disabled={!drawing.strokes.length} onClick={() => onChange({ ...drawing, strokes: [] })}><Icon name="reset" size={16} /></IconButton>
          <IconButton label="Delete drawing" size="sm" onClick={onDelete}><Icon name="trash" size={16} /></IconButton>
        </span>
      </div>
      <svg
        ref={svg}
        role="img"
        aria-label={`${drawing.image ? "Image" : drawing.strokes.length ? "Drawing" : "Empty drawing area"}${drawing.strokes.length ? ` with ${drawing.strokes.length} ${drawing.strokes.length === 1 ? "stroke" : "strokes"}` : ""}`}
        viewBox={`0 0 ${DRAW_W} ${drawing.height}`}
        className={`block w-full touch-none select-none text-foreground ${tool === "eraser" ? "cursor-cell" : "cursor-crosshair"}`}
        style={drawing.image ? { color: "#1d1d1f" } : undefined} // on a picture, ink is black in both themes (as in the export)
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {drawing.image && <image href={drawing.image.src} width={DRAW_W} height={imageHeight(drawing.image)} className="pointer-events-none" />}
        {inkOrder(strokes).map((s, i) => (
          <path key={i} d={pathD(s.points)} fill="none" stroke={COLORS[s.color].value} strokeOpacity={PENS[s.pen].opacity} strokeWidth={PENS[s.pen].width} strokeLinecap="round" strokeLinejoin="round" />
        ))}
        {!drawing.strokes.length && !live && !drawing.image && (
          <text x={DRAW_W / 2} y={drawing.height / 2} textAnchor="middle" className="fill-faint text-sm">Draw here, or paste or drop an image</text>
        )}
      </svg>
      <p role="status" className="px-3 pb-2 text-xs text-danger empty:hidden">{problem}</p>
    </div>
  );
}
