import { test } from "node:test";
import assert from "node:assert/strict";
import { buildGraph } from "./graph.ts";
import { newBlock, type Data } from "./notes.ts";

test("buildGraph joins sub-pages and [[links]] once, and reports orphans and broken links", () => {
  const note = (id: string, title: string, blocks = [newBlock()], parentId: string | null = null) => ({ id, title, folderId: "f", parentId, blocks, updatedAt: 1 });
  const data: Data = {
    folders: [{ id: "f", name: "Notes" }],
    notes: [
      note("a", "Alpha", [{ ...newBlock("page"), pageId: "b" }, newBlock("text", "see [[beta]] and [[Gamma]] and [[Nowhere]]")]),
      note("b", "Beta", [newBlock("text", "back to [[Alpha]]")], "a"),
      note("c", "Gamma"),
      note("d", "Lonely"),
    ],
  };
  const g = buildGraph(data);
  assert.deepEqual(g.links.map((l) => `${l.source}-${l.target}:${l.kind}`), ["a-b:page", "a-c:link"]);
  assert.deepEqual(g.orphans.map((n) => n.title), ["Lonely"]);
  assert.deepEqual(g.broken, [{ from: "a", title: "Nowhere" }]);
  assert.equal(g.nodes.find((n) => n.id === "a")!.degree, 2);
});

test("demo data is valid and well connected", async () => {
  const { demoData } = await import("./demo.ts");
  const { isData } = await import("./notes.ts");
  const d = demoData();
  assert.ok(isData(d));
  const g = buildGraph(d);
  assert.equal(new Set(d.notes.map((n) => n.id)).size, d.notes.length);
  assert.deepEqual(g.broken, []);
  assert.ok(g.links.length >= 12, `links: ${g.links.length}`);
});
