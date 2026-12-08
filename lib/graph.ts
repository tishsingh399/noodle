// Note graph: sub-pages and [[links]] as edges, plus the notes nothing connects to and links that point nowhere.
import { wikiTargets } from "./inline.ts";
import type { Data } from "./notes.ts";

export type GraphNode = { id: string; title: string; folderId: string; degree: number };
export type GraphLink = { source: string; target: string; kind: "page" | "link" };

export function buildGraph(data: Data) {
  const byTitle = new Map(data.notes.map((n) => [n.title.trim().toLowerCase(), n.id]));
  const ids = new Set(data.notes.map((n) => n.id));
  const seen = new Set<string>();
  const links: GraphLink[] = [];
  const broken: { from: string; title: string }[] = [];
  const add = (source: string, target: string, kind: GraphLink["kind"]) => {
    const key = source < target ? `${source}|${target}` : `${target}|${source}`;
    if (source === target || !ids.has(target) || seen.has(key)) return;
    seen.add(key);
    links.push({ source, target, kind });
  };
  for (const n of data.notes) {
    for (const b of n.blocks) {
      if (b.pageId) add(n.id, b.pageId, "page");
      for (const r of b.db?.rows ?? []) if (r.pageId) add(n.id, r.pageId, "page");
      const cells = b.db?.rows.flatMap((r) => Object.values(r.cells).filter((c): c is string => typeof c === "string")) ?? [];
      for (const t of [b.text, ...cells].flatMap(wikiTargets)) {
        const target = byTitle.get(t.toLowerCase());
        if (target) add(n.id, target, "link");
        else broken.push({ from: n.id, title: t });
      }
    }
    if (n.parentId) add(n.parentId, n.id, "page");
  }
  const degree = new Map<string, number>();
  for (const l of links) for (const id of [l.source, l.target]) degree.set(id, (degree.get(id) ?? 0) + 1);
  const nodes: GraphNode[] = data.notes.map((n) => ({ id: n.id, title: n.title || "Untitled", folderId: n.folderId, degree: degree.get(n.id) ?? 0 }));
  return { nodes, links, broken, orphans: nodes.filter((n) => !n.degree) };
}
