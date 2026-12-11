import { test } from "node:test";
import assert from "node:assert/strict";
import { captureToday, copyTemplate, dailyNote, fillVars, isoDay } from "./templates.ts";
import { newBlock, newDatabase, seed } from "./notes.ts";

const day = new Date(2026, 11, 8, 9, 5);

test("fillVars", () => {
  assert.equal(fillVars("{{date}} {{ time }} {{Title}} {{other}}", { date: "D", time: "T", title: "N" }), "D T N {{other}}");
});

test("copyTemplate gives fresh ids, fills vars, and turns sub-pages into links", () => {
  const db = newDatabase();
  db.sort = { columnId: db.columns[0].id, dir: "asc" };
  const child = { id: "c", title: "Agenda", folderId: "f", parentId: "t", blocks: [newBlock()], updatedAt: 1 };
  const t = { id: "t", title: "Meeting", folderId: "f", parentId: null, updatedAt: 1, blocks: [newBlock("h2", "Notes for {{title}} on {{date}}"), { ...newBlock("page"), pageId: "c" }, { ...newBlock("table"), db }] };
  const out = copyTemplate(t, [t, child], "Kickoff", day);
  assert.equal(out[0].text, "Notes for Kickoff on 2026-12-08");
  assert.notEqual(out[0].id, t.blocks[0].id);
  assert.deepEqual([out[1].type, out[1].text], ["text", "[[Agenda]]"]);
  assert.notEqual(out[2].db!.columns[0].id, db.columns[0].id);
  assert.equal(out[2].db!.sort!.columnId, out[2].db!.columns[0].id);
  assert.ok(Object.keys(out[2].db!.rows[0].cells).every((k) => out[2].db!.columns.some((c) => c.id === k)));
});

test("dailyNote creates once, in Daily, from the Daily template", () => {
  let data = seed();
  data = { ...data, folders: [...data.folders, { id: "tf", name: "Templates" }], notes: [...data.notes, { id: "d", title: "Daily", folderId: "tf", parentId: null, updatedAt: 1, blocks: [newBlock("todo", "Plan {{date}}")] }] };
  const a = dailyNote(data, day);
  const note = a.data.notes.find((n) => n.id === a.id)!;
  assert.equal(note.title, isoDay(day));
  assert.equal(note.blocks[0].text, "Plan 2026-12-08");
  assert.equal(a.data.folders.find((f) => f.id === note.folderId)!.name, "Daily");
  const b = dailyNote(a.data, day);
  assert.equal(b.id, a.id);
  assert.equal(b.data.notes.length, a.data.notes.length);
});

test("quick capture lands in today's note, to-dos included", () => {
  let d = captureToday(seed(), "[] buy milk", day);
  d = captureToday(d, "call Sam", day);
  const today = d.notes.find((n) => n.title === isoDay(day))!;
  assert.deepEqual(today.blocks.map((b) => [b.type, b.text]), [["todo", "buy milk"], ["text", "call Sam"], ["text", ""]]);
});
