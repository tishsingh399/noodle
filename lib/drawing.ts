// Drawing blocks: strokes stored as data (not pixels), so they stay sharp, back up as JSON and export as SVG.

export type Pen = "pen" | "felt" | "highlighter";
export type InkColor = "ink" | "red" | "blue" | "green" | "yellow";
/** points is flat: x0, y0, x1, y1, … in a 672-wide coordinate space. */
export type Stroke = { pen: Pen; color: InkColor; points: number[] };
export type Drawing = { strokes: Stroke[]; height: number };

export const DRAW_W = 672;
export const DRAW_H = 320;
export const PENS: Record<Pen, { label: string; width: number; opacity: number }> = {
  pen: { label: "Pen", width: 2.5, opacity: 1 },
  felt: { label: "Felt-tip", width: 7, opacity: 0.88 },
  highlighter: { label: "Highlighter", width: 20, opacity: 0.38 },
};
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

/** Does any point of the stroke lie within r of (x, y)? Used by the eraser. */
export const touches = (s: Stroke, x: number, y: number, r: number) => {
  const reach = r + PENS[s.pen].width / 2;
  for (let i = 0; i < s.points.length; i += 2) if (Math.hypot(s.points[i] - x, s.points[i + 1] - y) <= reach) return true;
  return false;
};

/** Shape check for drawings in saved data and backup files. */
export const isDrawing = (d: unknown): d is Drawing => {
  const x = d as Drawing;
  return Number.isFinite(x?.height) && x.height > 0 && Array.isArray(x?.strokes)
    && x.strokes.every((s) => Object.hasOwn(PENS, s?.pen) && Object.hasOwn(COLORS, s?.color) && Array.isArray(s?.points)
      && s.points.length % 2 === 0 && s.points.every(Number.isFinite));
};

/** Highlighter strokes sit under the ink, like a real highlighter on paper. */
export const inkOrder = (strokes: Stroke[]) => [...strokes.filter((s) => s.pen === "highlighter"), ...strokes.filter((s) => s.pen !== "highlighter")];

/** Standalone SVG for Markdown export; ink becomes near-black because there is no theme there. */
export function drawingSvg(d: Drawing): string {
  const paths = inkOrder(d.strokes).map((s) => {
    const color = s.color === "ink" ? "#1d1d1f" : COLORS[s.color].value;
    return `<path d="${pathD(s.points)}" fill="none" stroke="${color}" stroke-width="${PENS[s.pen].width}" stroke-opacity="${PENS[s.pen].opacity}" stroke-linecap="round" stroke-linejoin="round"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DRAW_W} ${d.height}" width="${DRAW_W}" height="${d.height}">${paths.join("")}</svg>`;
}
