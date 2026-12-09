import { test } from "node:test";
import assert from "node:assert/strict";
import { drawingSvg, inkOrder, isDrawing, pathD, touches, type Stroke } from "./drawing.ts";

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
