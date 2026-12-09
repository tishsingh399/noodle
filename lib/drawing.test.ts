import { test } from "node:test";
import assert from "node:assert/strict";
import { drawingSvg, imageHeight, inkOrder, isDrawing, pathD, strokeD, touches, type Stroke } from "./drawing.ts";

const s: Stroke = { pen: "felt", color: "red", points: [0, 0, 10, 10, 20, 0, 30, 10] };

test("pathD draws a smooth path through the points", () => {
  assert.equal(pathD([]), "");
  assert.equal(pathD([1, 2, 3, 4]), "M1 2L3 4");
  assert.equal(pathD(s.points), "M0 0Q10 10 15 5Q20 0 25 5L30 10");
});

test("eraser hits a stroke near its points, counting the pen's width", () => {
  assert.equal(touches(s, 12, 12, 1), true);
  assert.equal(touches(s, 100, 100, 8), false);
});

test("isDrawing rejects bad shapes from backup files", () => {
  assert.equal(isDrawing({ height: 320, strokes: [s] }), true);
  assert.equal(isDrawing({ height: 320, strokes: [{ ...s, pen: "laser" }] }), false);
  assert.equal(isDrawing({ height: 320, strokes: [{ ...s, color: "url(evil)" }] }), false);
  assert.equal(isDrawing({ height: 320, strokes: [{ ...s, points: [1, 2, 3] }] }), false);
  assert.equal(isDrawing({ height: 320, strokes: [{ ...s, points: [1, "x"] }] }), false);
  assert.equal(isDrawing({ height: -1, strokes: [] }), false);
  assert.equal(isDrawing({ height: 320, strokes: [{ ...s, pen: "toString", color: "constructor" }] }), false);
});

test("drawingSvg makes a standalone SVG with ink as near-black", () => {
  const svg = drawingSvg({ height: 100, strokes: [s, { ...s, color: "ink" }] });
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 672 100"/);
  assert.match(svg, /stroke="#e5484d"/);
  assert.match(svg, /stroke="#1d1d1f"/);
});

test("highlighter strokes are drawn first, under the ink", () => {
  const h: Stroke = { ...s, pen: "highlighter" };
  assert.deepEqual(inkOrder([s, h, s]).map((x) => x.pen), ["highlighter", "felt", "felt"]);
});

test("images must be inline PNG, JPEG or WebP data", () => {
  const img = (src: string) => isDrawing({ height: 320, strokes: [], image: { src, w: 100, h: 50 } });
  assert.equal(img("data:image/png;base64,iVBORw0KGgo="), true);
  assert.equal(img("https://example.com/a.png"), false);
  assert.equal(img("data:image/svg+xml;base64,PHN2Zz4="), false);
  assert.equal(img('data:image/png;base64,AA" onload="x'), false);
  assert.equal(isDrawing({ height: 320, strokes: [], image: { src: "data:image/png;base64,AA", w: 0, h: 5 } }), false);
});

test("an image fills the width and sits under the strokes in the SVG", () => {
  const image = { src: "data:image/jpeg;base64,AA", w: 1344, h: 672 };
  assert.equal(imageHeight(image), 336);
  const svg = drawingSvg({ height: 336, strokes: [s], image });
  assert.ok(svg.indexOf("<image") < svg.indexOf("<path"));
});

test("annotation marks: arrow, box and text", () => {
  const arrow: Stroke = { pen: "arrow", color: "red", points: [0, 0, 100, 0] };
  const box: Stroke = { pen: "box", color: "blue", points: [10, 10, 60, 40] };
  const label: Stroke = { pen: "text", color: "ink", points: [5, 5], text: "a<b & \"c\"" };
  assert.equal(strokeD(box), "M10 10H60V40H10Z");
  assert.match(strokeD(arrow), /^M0 0L100 0M\d+ -?\d+L100 0L\d+ -?\d+$/);
  // eraser hits the line between points, and a box only on its edges
  assert.equal(touches(arrow, 50, 2, 1), true);
  assert.equal(touches(box, 35, 25, 4), false);
  assert.equal(touches(box, 60, 25, 1), true);
  assert.equal(touches(label, 20, 12, 0), true);
  assert.equal(isDrawing({ height: 320, strokes: [arrow, box, label] }), true);
  assert.equal(isDrawing({ height: 320, strokes: [{ ...arrow, points: [0, 0, 1, 1, 2, 2] }] }), false);
  assert.equal(isDrawing({ height: 320, strokes: [{ ...label, text: "" }] }), false);
  assert.equal(isDrawing({ height: 320, strokes: [{ ...label, text: 5 }] }), false);
  assert.equal(isDrawing({ height: 320, strokes: [{ ...s, text: "x" }] }), false);
  // label text is escaped in the exported SVG
  const svg = drawingSvg({ height: 100, strokes: [label] });
  assert.match(svg, />a&#60;b &#38; &#34;c&#34;<\/text>/);
  assert.doesNotMatch(svg, /a<b/);
});
