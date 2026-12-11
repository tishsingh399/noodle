// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { BLOCK_OPTIONS, listedNotes, syncRowTitle, unlinkPage, type Note, changeColumnType, convertCell, newDatabase, removeColumn, sortedRows, moveBlock, applyShortcut, backspaceAtStart, filterOptions, newBlock, parseData, seed, slashQuery, splitBlock } from "./notes.ts";

test("slash query only for a lone command", () => {
  assert.equal(slashQuery("/"), "");
  assert.equal(slashQuery("/tod"), "tod");
  assert.equal(slashQuery("a /tod"), null);
  assert.equal(slashQuery("/to do"), null);
});

test("filter finds to-do from 'tod'", () => {
  assert.deepEqual(filterOptions("tod").map((o) => o.type), ["todo"]);
  assert.equal(filterOptions("").length, BLOCK_OPTIONS.length);
  assert.deepEqual(filterOptions("data").map((o) => o.type), ["table"]);
});

test("shortcuts", () => {
  assert.deepEqual(applyShortcut("## Hi"), { type: "h2", text: "Hi" });
  assert.deepEqual(applyShortcut("# Hi"), { type: "h1", text: "Hi" });
  assert.equal(applyShortcut("#Hi"), null);
});

test("split carries text after caret and list type", () => {
  const b = { ...newBlock("todo", "abcd") };
  const r = splitBlock([b], 0, 2);
  assert.deepEqual(r.blocks.map((x) => [x.type, x.text]), [["todo", "ab"], ["todo", "cd"]]);
  const empty = splitBlock([newBlock("bullet")], 0, 0);
  assert.equal(empty.blocks.length, 1);
  assert.equal(empty.blocks[0].type, "text");
});

test("backspace merges into previous, never into a page link", () => {
  const a = newBlock("text", "ab"), c = newBlock("text", "cd");
  const r = backspaceAtStart([a, c], 1)!;
  assert.equal(r.blocks.length, 1);
  assert.equal(r.blocks[0].text, "abcd");
  assert.equal(r.caret, 2);
  assert.equal(backspaceAtStart([a], 0), null);
  const p = newBlock("page");
  assert.equal(backspaceAtStart([p, c], 1), null);
  assert.equal(backspaceAtStart([newBlock("h1", "x")], 0)!.blocks[0].type, "text");
});

test("corrupt saved data is flagged, not silently replaced", () => {
  assert.equal(parseData("{bad json").ok, false);
  assert.equal(parseData(null).ok, true);
  assert.equal(parseData(JSON.stringify({ folders: [{ id: "f", name: "x" }], notes: [] })).ok, true);
});

test("moveBlock moves into the gap and ignores no-op drops", () => {
  const abc = ["a", "b", "c"];
  assert.deepEqual(moveBlock(abc, 0, 3), ["b", "c", "a"]);
  assert.deepEqual(moveBlock(abc, 2, 0), ["c", "a", "b"]);
  assert.deepEqual(moveBlock(abc, 0, 2), ["b", "a", "c"]);
  assert.equal(moveBlock(abc, 1, 1), abc);
  assert.equal(moveBlock(abc, 1, 2), abc);
  assert.equal(moveBlock(abc, 0, -1), abc);
});

test("database: sort puts empty cells last in both directions", () => {
  const db = newDatabase();
  const name = db.columns[0].id;
  const rows = ["b", "", "a"].map((v, k) => ({ id: String(k), cells: { [name]: v } }));
  const asc = sortedRows({ ...db, rows, sort: { columnId: name, dir: "asc" } }).map((r) => r.cells[name]);
  const desc = sortedRows({ ...db, rows, sort: { columnId: name, dir: "desc" } }).map((r) => r.cells[name]);
  assert.deepEqual(asc, ["a", "b", ""]);
  assert.deepEqual(desc, ["b", "a", ""]);
});

test("database: numbers sort numerically", () => {
  const db = newDatabase();
  const c = db.columns[0].id;
  const rows = ["10", "9", "x"].map((v, k) => ({ id: String(k), cells: { [c]: v } }));
  const typed = changeColumnType({ ...db, rows }, c, "number");
  assert.deepEqual(sortedRows({ ...typed, sort: { columnId: c, dir: "asc" } }).map((r) => r.cells[c]), ["9", "10", "x"]);
});

test("database: type changes keep what they can, removing a column clears its sort", () => {
  assert.equal(convertCell("Yes", "checkbox"), true);
  assert.equal(convertCell("maybe", "checkbox"), false);
  assert.equal(convertCell(true, "text"), "Yes");
  assert.equal(convertCell("2026-01-01", "date"), "2026-01-01");
  const db = newDatabase();
  const c = db.columns[1].id;
  const out = removeColumn({ ...db, sort: { columnId: c, dir: "asc" } }, c);
  assert.equal(out.columns.length, 2);
  assert.equal(out.sort, undefined);
  assert.ok(out.rows.every((r) => !(c in r.cells)));
});

test("row pages: title sync, listing and unlinking", () => {
  const db = newDatabase();
  const name = db.columns[0].id;
  const row = { id: "r", cells: { [name]: "Old" }, pageId: "child" };
  const parent: Note = { id: "p", title: "P", folderId: "f", parentId: null, updatedAt: 0, blocks: [{ id: "b", type: "table", text: "", db: { ...db, rows: [row] } }] };
  const child: Note = { id: "child", title: "Old", folderId: "f", parentId: "p", updatedAt: 0, blocks: [] };

  const synced = syncRowTitle([parent, child], "child", "New");
  assert.equal(synced[0].blocks[0].db!.rows[0].cells[name], "New");

  // A linked row page stays out of the main list; once unlinked it shows up again.
  assert.deepEqual(listedNotes([parent, child]).map((n) => n.id), ["p"]);
  const unlinked = unlinkPage(parent, "child");
  assert.equal(unlinked.blocks[0].db!.rows.length, 1);
  assert.equal(unlinked.blocks[0].db!.rows[0].pageId, undefined);
  assert.deepEqual(listedNotes([unlinked, child]).map((n) => n.id), ["p", "child"]);
});

test("parseData rejects backups with malformed notes", () => {
  const good = seed();
  assert.equal(parseData(JSON.stringify(good)).ok, true);
  assert.equal(parseData(JSON.stringify({ ...good, notes: [{ id: "x", title: "t" }] })).ok, false);
  assert.equal(parseData(JSON.stringify({ folders: [], notes: [] })).ok, false);
  assert.equal(parseData("not json").ok, false);
});

test("new block shortcuts", () => {
  assert.deepEqual(applyShortcut("### Hi"), { type: "h3", text: "Hi" });
  assert.deepEqual(applyShortcut("1. one"), { type: "numbered", text: "one" });
  assert.deepEqual(applyShortcut("> said"), { type: "quote", text: "said" });
  assert.deepEqual(applyShortcut("---"), { type: "divider", text: "" });
  assert.deepEqual(applyShortcut("```"), { type: "code", text: "" });
  assert.equal(splitBlock([newBlock("numbered", "ab")], 0, 1).blocks[1].type, "numbered");
  assert.equal(backspaceAtStart([newBlock("divider"), newBlock("text", "x")], 1), null);
});

test("parseData fills in missing text instead of rejecting", () => {
  const d = seed();
  delete (d.notes[0].blocks[0] as { text?: string }).text;
  const r = parseData(JSON.stringify(d));
  assert.equal(r.ok, true);
  assert.equal(r.data.notes[0].blocks[0].text, "");
});

test("burn and restore a note with a page inside it", async () => {
  const { burnNote, restoreNote } = await import("./notes.ts");
  const f = { id: "f", name: "Notes" };
  const child: Note = { id: "c", title: "Child", folderId: "f", parentId: "p", blocks: [], updatedAt: 1 };
  const parent: Note = { id: "p", title: "Parent", folderId: "f", parentId: null, blocks: [{ id: "b", type: "page", text: "", pageId: "c" }], updatedAt: 1 };
  const other: Note = { id: "o", title: "Other", folderId: "f", parentId: null, blocks: [{ id: "b2", type: "page", text: "", pageId: "p" }], updatedAt: 1 };
  const burned = burnNote({ folders: [f], notes: [parent, child, other] }, "p", 5);
  assert.deepEqual(burned.notes.map((n) => n.id), ["c", "o"]);
  assert.equal(burned.notes[0].parentId, null);
  assert.equal(burned.notes[1].blocks.length, 0);
  assert.equal(burned.burned?.[0].burnedAt, 5);
  const back = restoreNote(burned, "p", 9);
  assert.deepEqual(back.burned, []);
  assert.equal(back.notes.find((n) => n.id === "c")?.parentId, "p");
  assert.equal(back.notes.find((n) => n.id === "p")?.parentId, null);
  assert.equal("burnedAt" in back.notes.find((n) => n.id === "p")!, false);
  // A damaged gallery is dropped, the notes still load.
  assert.equal(parseData(JSON.stringify({ ...burned, burned: [{ nope: 1 }] })).ok, true);
});
