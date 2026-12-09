// Drawing blocks: strokes stored as data (not pixels), so they stay sharp, back up as JSON and export as SVG.

/** Freehand pens, plus annotation marks: arrow and box are two corners, text is one top-left point. */
export type Pen = "pen" | "felt" | "highlighter" | "arrow" | "box" | "text";
export type InkColor = "ink" | "red" | "blue" | "green" | "yellow";
/** points is flat: x0, y0, x1, y1, … in a 672-wide coordinate space. */
export type Stroke = { pen: Pen; color: InkColor; points: number[]; text?: string };
/** An image to draw on, stored inline as a data URL so it works offline and comes along in backups. */
export type Backdrop = { src: string; w: number; h: number };
export type Drawing = { strokes: Stroke[]; height: number; image?: Backdrop };

// Only inline raster images: no remote URLs (privacy, CSP) and no SVG (it can carry script).
export const IMAGE_SRC = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
export const IMAGE_MAX_W = 1344; // twice the canvas width: sharp on retina screens, small enough for browser storage
/** Canvas height that shows the whole image at full width. */
export const imageHeight = (img: Backdrop) => Math.round((DRAW_W * img.h) / img.w);

export const DRAW_W = 672;
export const DRAW_H = 320;
export const PENS: Record<Pen, { label: string; width: number; opacity: number }> = {
  pen: { label: "Pen", width: 2.5, opacity: 1 },
  felt: { label: "Felt-tip", width: 7, opacity: 0.88 },
  highlighter: { label: "Highlighter", width: 20, opacity: 0.38 },
  arrow: { label: "Arrow", width: 3, opacity: 1 },
  box: { label: "Box", width: 3, opacity: 1 },
  text: { label: "Text", width: 0, opacity: 1 },
};
export const TEXT_SIZE = 18;
export const TEXT_MAX = 280;
const POINTS: Partial<Record<Pen, number>> = { arrow: 4, box: 4, text: 2 }; // fixed point counts for annotation marks

/** Path for any mark except text: freehand curve, arrow with a head, or box outline. */
export function strokeD(s: Stroke): string {
  const [a, b, c, d] = s.points;
  if (s.pen === "box") return `M${a} ${b}H${c}V${d}H${a}Z`;
  if (s.pen === "arrow") {
    const t = Math.atan2(d - b, c - a);
    const head = (k: number) => `${Math.round(c - 14 * Math.cos(t + k))} ${Math.round(d - 14 * Math.sin(t + k))}`;
    return `M${a} ${b}L${c} ${d}M${head(0.5)}L${c} ${d}L${head(-0.5)}`;
  }
  return pathD(s.points);
}
const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
// "ink" follows the theme (currentColor); the others read on both light and dark paper.
export const COLORS: Record<InkColor, { label: string; value: string }> = {
  ink: { label: "Ink", value: "currentColor" },
  red: { label: "Red", value: "#e5484d" },
  blue: { label: "Blue", value: "#3e8ef7" },
  green: { label: "Green", value: "#30a46c" },
  yellow: { label: "Yellow", value: "#f5c400" },
};

export const newDrawing = (): Drawing => ({ strokes: [], height: DRAW_H });

/** A smooth SVG path through the points, using midpoints as curve ends. */
export function pathD(p: number[]): string {
  if (p.length < 2) return "";
  if (p.length < 6) return `M${p[0]} ${p[1]}L${p[p.length - 2]} ${p[p.length - 1]}`;
  let d = `M${p[0]} ${p[1]}`;
  for (let i = 2; i < p.length - 2; i += 2) d += `Q${p[i]} ${p[i + 1]} ${(p[i] + p[i + 2]) / 2} ${(p[i + 1] + p[i + 3]) / 2}`;
  return d + `L${p[p.length - 2]} ${p[p.length - 1]}`;
}

/** Is (x, y) within r of the mark's line (or a text label's box)? Used by the eraser. */
export const touches = (s: Stroke, x: number, y: number, r: number) => {
  const [a, b, c, d] = s.points;
  // shortcut: text width is estimated from its length, fine for an eraser hit area.
  if (s.pen === "text") return x >= a - r && x <= a + (s.text?.length ?? 0) * TEXT_SIZE * 0.55 + r && y >= b - r && y <= b + TEXT_SIZE * 1.25 + r;
  const reach = r + PENS[s.pen].width / 2;
  const p = s.pen === "box" ? [a, b, c, b, c, d, a, d, a, b] : s.points;
  if (p.length === 2) return Math.hypot(p[0] - x, p[1] - y) <= reach;
  for (let i = 0; i + 3 < p.length; i += 2) if (segDist(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= reach) return true;
  return false;
};

/** Shape check for drawings in saved data and backup files. */
export const isDrawing = (d: unknown): d is Drawing => {
  const x = d as Drawing;
  const img = x?.image;
  const okImage = img === undefined || (typeof img?.src === "string" && IMAGE_SRC.test(img.src) && img.w > 0 && img.h > 0 && Number.isFinite(img.w) && Number.isFinite(img.h));
  return okImage && Number.isFinite(x?.height) && x.height > 0 && Array.isArray(x?.strokes)
    && x.strokes.every((s) => Object.hasOwn(PENS, s?.pen) && Object.hasOwn(COLORS, s?.color) && Array.isArray(s?.points)
      && s.points.length % 2 === 0 && s.points.every(Number.isFinite)
      && (POINTS[s.pen] === undefined || s.points.length === POINTS[s.pen])
      && (s.pen === "text" ? typeof s.text === "string" && s.text.length > 0 && s.text.length <= TEXT_MAX : s.text === undefined));
};

/** Highlighter strokes sit under the ink, like a real highlighter on paper. */
export const inkOrder = (strokes: Stroke[]) => [...strokes.filter((s) => s.pen === "highlighter"), ...strokes.filter((s) => s.pen !== "highlighter")];

/** Standalone SVG for Markdown export; ink becomes near-black because there is no theme there. */
export function drawingSvg(d: Drawing): string {
  const paths = inkOrder(d.strokes).map((s) => {
    const color = s.color === "ink" ? "#1d1d1f" : COLORS[s.color].value;
    if (s.pen === "text") return `<text x="${s.points[0]}" y="${s.points[1]}" dominant-baseline="hanging" font-family="system-ui, sans-serif" font-size="${TEXT_SIZE}" font-weight="600" fill="${color}" stroke="#fff" stroke-width="4" paint-order="stroke">${esc(s.text ?? "")}</text>`;
    return `<path d="${strokeD(s)}" fill="none" stroke="${color}" stroke-width="${PENS[s.pen].width}" stroke-opacity="${PENS[s.pen].opacity}" stroke-linecap="round" stroke-linejoin="round"/>`;
  });
  const image = d.image ? `<image href="${d.image.src}" width="${DRAW_W}" height="${imageHeight(d.image)}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DRAW_W} ${d.height}" width="${DRAW_W}" height="${d.height}">${image}${paths.join("")}</svg>`;
}
