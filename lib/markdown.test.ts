import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportMarkdown, importMarkdown, markdownToNote, titleFromFile } from "./markdown.ts";
import { newBlock, newDatabase, seed, type Data } from "./notes.ts";
import { makeZip } from "./zip.ts";

const sample = (): Data => {
  const d = seed();
  const f = d.folders[0].id;
  const db = newDatabase();
  db.rows[0].cells[db.columns[0].id] = "a|b";
  d.notes = [
    { id: "p", title: "Plan", folderId: f, parentId: null, updatedAt: 1, blocks: [
      newBlock("h2", "Goals"), { ...newBlock("todo", "**Ship**"), checked: true }, newBlock("numbered", "one"), newBlock("numbered", "two"),
      newBlock("quote", "said"), newBlock("callout", "tip"), newBlock("code", "a\n\nb"), newBlock("divider"),
      { ...newBlock("page"), pageId: "c" }, { ...newBlock("table"), db },
    ] },
    { id: "c", title: "Child", folderId: f, parentId: "p", updatedAt: 1, blocks: [newBlock("text", "inside")] },
  ];
  return d;
};

test("export writes Obsidian-style files", () => {
  const files = exportMarkdown(sample());
  assert.deepEqual(files.map((f) => f.path), ["Notes/Plan.md", "Notes/Plan/Child.md"]);
  const md = files[0].content;
  for (const s of ["## Goals", "- [x] **Ship**", "1. one\n2. two", "> said", "> [!tip]\n> tip", "```\na\n\nb\n```", "---", "[[Child]]", "a\\|b"]) assert.ok(md.includes(s), s);
});

test("export then import keeps the blocks and the sub-page", () => {
  const files = exportMarkdown(sample()).map((f) => ({ path: f.path, text: f.content }));
  const { data, count } = importMarkdown({ folders: [{ id: "x", name: "Notes" }], notes: [] }, files, "Imported");
  assert.equal(count, 2);
  const plan = data.notes.find((n) => n.title === "Plan")!;
  assert.deepEqual(plan.blocks.map((b) => b.type), ["h2", "todo", "numbered", "numbered", "quote", "callout", "code", "divider", "page", "table"]);
  assert.equal(plan.blocks[1].checked, true);
  assert.equal(plan.blocks[6].text, "a\n\nb");
  assert.equal(data.notes.find((n) => n.title === "Child")!.parentId, plan.id);
  assert.equal(Object.values(plan.blocks[9].db!.rows[0].cells)[0], "a|b");
  assert.equal(data.folders.length, 1);
});

test("Notion export names and links", () => {
  assert.equal(titleFromFile("Export/Road trip 1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d.md"), "Road trip");
  const n = markdownToNote("---\ntags: x\n---\nSee [Road trip](Road%20trip%201a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d.md)", "Untitled");
  assert.equal(n.blocks[0].text, "See [[Road trip]]");
  assert.equal(n.title, "Untitled");
});

test("zip opens with unzip", () => {
  const dir = mkdtempSync(join(tmpdir(), "noodle-"));
  const zip = join(dir, "t.zip");
  writeFileSync(zip, makeZip([{ path: "Notes/Ünïcode.md", content: "# hi\n" }, { path: "b.md", content: "x" }]));
  assert.match(execFileSync("unzip", ["-t", zip]).toString(), /No errors detected/);
  assert.equal(execFileSync("unzip", ["-p", zip, "b.md"]).toString(), "x");
});

test("readZip opens deflated zips, including a zip inside a zip", async () => {
  const { readZip } = await import("./unzip.ts");
  const dir = mkdtempSync(join(tmpdir(), "noodle-"));
  writeFileSync(join(dir, "Page 1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d.md"), "# Page\n\n" + "words ".repeat(200));
  execFileSync("zip", ["-q", "inner.zip", "Page 1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d.md"], { cwd: dir });
  execFileSync("zip", ["-q", "outer.zip", "inner.zip"], { cwd: dir });
  const { readFileSync } = await import("node:fs");
  const b = readFileSync(join(dir, "outer.zip"));
  const files = await readZip(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  assert.equal(files.length, 1);
  assert.match(new TextDecoder().decode(files[0].data), /^# Page\n\nwords words/);
});

test("Notion ids come off folder names on import", () => {
  const { data } = importMarkdown({ folders: [{ id: "x", name: "Notes" }], notes: [] }, [{ path: "Work 1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d/Plan.md", text: "hi" }], "Notion");
  assert.deepEqual(data.folders.map((f) => f.name), ["Notes", "Work"]);
});

test("readZip refuses a zip that unpacks past the limit", async () => {
  const { readZip } = await import("./unzip.ts");
  const dir = mkdtempSync(join(tmpdir(), "noodle-"));
  writeFileSync(join(dir, "big.md"), Buffer.alloc(3 * 1024 * 1024, 97));
  execFileSync("zip", ["-q", "b.zip", "big.md"], { cwd: dir });
  const { readFileSync } = await import("node:fs");
  const b = readFileSync(join(dir, "b.zip"));
  const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  await assert.rejects(readZip(ab, 0, { left: 1024 * 1024 }), /too large/);
  assert.equal((await readZip(ab)).length, 1);
});

test("backups with a malformed table are refused", async () => {
  const { parseData, seed, newBlock } = await import("./notes.ts");
  const d = seed();
  d.notes[0].blocks.push({ ...newBlock("table"), db: { columns: "x", rows: [] } as never });
  assert.equal(parseData(JSON.stringify(d)).ok, false);
});
