"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from "react";
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from "d3-force";
import { buildGraph, type GraphNode } from "@/lib/graph";
import type { Data } from "@/lib/notes";

type N = GraphNode & SimulationNodeDatum;
type L = { source: N; target: N; kind: "page" | "link" };

// Folder colours: mid-tones that read on both the light and dark background.
const HUES = ["#6f8f12", "#2f6fb3", "#c2652f", "#7a4fb3", "#1f8a7a", "#b3367a", "#8a7420", "#4d6a8a"];
const radius = (n: GraphNode) => 5 + Math.min(Math.sqrt(n.degree) * 3, 12);

export default function GraphView({ data, onOpen }: { data: Data; onOpen: (id: string) => void }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [onlyFolder, setOnlyFolder] = useState<string | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [px, setPx] = useState(0);
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPx(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Templates are blueprints, not notes, so they stay out of the graph.
  const graph = useMemo(() => {
    const tpl = data.folders.find((f) => f.name.toLowerCase() === "templates")?.id;
    return buildGraph(tpl ? { ...data, notes: data.notes.filter((n) => n.folderId !== tpl) } : data);
  }, [data]);
  const color = useMemo(() => new Map(data.folders.map((f, i) => [f.id, HUES[i % HUES.length]])), [data.folders]);
  const title = useMemo(() => new Map(data.notes.map((n) => [n.id, n.title || "Untitled"])), [data.notes]);

  // Lay out once per change, without animation: each folder pulls its notes toward its own spot on a ring,
  // so folders read as clusters instead of one tangle (the idea behind Sentinel's graph).
  const layout = useMemo(() => {
    const nodes: N[] = graph.nodes.map((n) => ({ ...n }));
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const links: L[] = graph.links.map((l) => ({ source: byId.get(l.source)!, target: byId.get(l.target)!, kind: l.kind }));
    const used = data.folders.filter((f) => nodes.some((n) => n.folderId === f.id));
    const ring = used.length > 1 ? 90 + 30 * Math.sqrt(nodes.length) : 0;
    const center = new Map(used.map((f, i) => {
      const a = (i / used.length) * Math.PI * 2 - Math.PI / 2;
      return [f.id, { x: Math.cos(a) * ring, y: Math.sin(a) * ring }];
    }));
    const sim = forceSimulation(nodes)
      .force("link", forceLink<N, L>(links).distance(70).strength(0.15))
      .force("charge", forceManyBody().strength(-160).distanceMax(360))
      .force("x", forceX<N>((n) => center.get(n.folderId)?.x ?? 0).strength(0.14))
      .force("y", forceY<N>((n) => center.get(n.folderId)?.y ?? 0).strength(0.14))
      .force("collide", forceCollide<N>((n) => radius(n) + 26).iterations(3))
      .stop();
    for (let i = 0; i < 320; i++) sim.tick();
    const xs = nodes.map((n) => n.x ?? 0);
    const ys = nodes.map((n) => n.y ?? 0);
    const pad = 70;
    const box = nodes.length
      ? { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad, w: Math.max(...xs) - Math.min(...xs) + pad * 2, h: Math.max(...ys) - Math.min(...ys) + pad * 2 }
      : { x: -100, y: -100, w: 200, h: 200 };
    return { nodes, links, box };
  }, [graph, data.folders]);

  const [view, setView] = useState(layout.box);
  const [lastBox, setLastBox] = useState(layout.box);
  if (lastBox !== layout.box) {
    setLastBox(layout.box);
    setView(layout.box);
  }

  const near = useMemo(() => {
    if (!hover) return null;
    const s = new Set([hover]);
    for (const l of layout.links) {
      if (l.source.id === hover) s.add(l.target.id);
      if (l.target.id === hover) s.add(l.source.id);
    }
    return s;
  }, [hover, layout.links]);
  const lit = (n: N) => (near ? near.has(n.id) : onlyFolder ? n.folderId === onlyFolder : true);

  // Pan by dragging, zoom with the wheel or trackpad around the pointer.
  const scale = () => view.w / (svgRef.current?.clientWidth || 1);
  const onWheel = (e: WheelEvent<SVGSVGElement>) => {
    const r = svgRef.current!.getBoundingClientRect();
    const k = Math.min(Math.max(Math.exp(e.deltaY * 0.0015), 0.5), 2);
    const px = view.x + ((e.clientX - r.left) / r.width) * view.w;
    const py = view.y + ((e.clientY - r.top) / r.height) * view.h;
    const w = Math.min(Math.max(view.w * k, 80), layout.box.w * 4);
    const f = w / view.w;
    setView({ x: px - (px - view.x) * f, y: py - (py - view.y) * f, w, h: view.h * f });
  };
  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest("[data-node]")) return;
    drag.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!drag.current) return;
    const s = scale();
    setView((v) => ({ ...v, x: v.x - (e.clientX - drag.current!.x) * s, y: v.y - (e.clientY - drag.current!.y) * s }));
    drag.current = { x: e.clientX, y: e.clientY };
  };

  const showAllLabels = layout.nodes.length <= 40;
  // Labels keep the same on-screen size at any zoom.
  const k = px ? view.w / px : 1;

  return (
    <div className="flex h-full min-h-0">
      <div className="relative min-w-0 flex-1">
        <h1 className="sr-only">Graph of your notes</h1>
        <svg
          ref={svgRef}
          role="group"
          aria-label={`${graph.nodes.length} notes and ${graph.links.length} connections. Tab through notes, Enter opens one.`}
          viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
          className="h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
          onWheel={onWheel}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={() => (drag.current = null)}
        >
          {layout.links.map((l, i) => {
            const on = !near || (near.has(l.source.id) && near.has(l.target.id));
            return (
              <line
                key={i}
                x1={l.source.x} y1={l.source.y} x2={l.target.x} y2={l.target.y}
                stroke="var(--muted)"
                strokeOpacity={on ? (near ? 0.9 : 0.45) : 0.08}
                strokeWidth={near && on ? 1.6 : 1}
                strokeDasharray={l.kind === "link" ? "4 3" : undefined}
              />
            );
          })}
          {layout.nodes.map((n) => {
            const on = lit(n);
            const label = showAllLabels || n.degree >= 3 || near?.has(n.id);
            return (
              <g
                key={n.id}
                data-node
                role="button"
                tabIndex={0}
                aria-label={`${n.title}, ${n.degree} ${n.degree === 1 ? "connection" : "connections"}`}
                transform={`translate(${n.x} ${n.y})`}
                className="cursor-pointer outline-none [&:focus-visible>circle]:stroke-[var(--foreground)] [&:focus-visible>circle]:stroke-[3px]"
                opacity={on ? 1 : 0.18}
                onMouseEnter={() => setHover(n.id)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(n.id)}
                onBlur={() => setHover(null)}
                onClick={() => onOpen(n.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpen(n.id);
                  }
                }}
              >
                <circle r={radius(n)} fill={color.get(n.folderId) ?? "var(--muted)"} stroke="var(--panel)" strokeWidth={1.5} />
                {label && (
                  <text
                    y={radius(n) + 14 * k}
                    textAnchor="middle"
                    fontSize={12 * k}
                    fill="var(--foreground)"
                    stroke="var(--panel)"
                    strokeWidth={3 * k}
                    paintOrder="stroke"
                    className="pointer-events-none"
                  >
                    {n.title.length > 22 ? n.title.slice(0, 21) + "…" : n.title}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        <div className="pointer-events-none absolute bottom-3 left-4 text-xs text-muted">
          Drag to move · scroll to zoom · solid line = page inside a page · dashed = [[link]]
        </div>
        <button
          onClick={() => setView(layout.box)}
          className="absolute right-3 top-3 rounded-md border border-line bg-panel px-2.5 py-1 text-xs text-muted hover:text-foreground"
        >
          Fit to screen
        </button>
      </div>

      <aside className="w-60 shrink-0 overflow-y-auto border-l border-line p-4 text-sm" aria-label="Graph details">
        <p className="text-muted">
          {graph.nodes.length} notes · {graph.links.length} connections
        </p>

        <h2 className="mb-1 mt-5 text-xs font-semibold uppercase tracking-wide text-muted">Folders</h2>
        <ul>
          {data.folders.filter((f) => graph.nodes.some((n) => n.folderId === f.id)).map((f) => (
            <li key={f.id}>
              <button
                aria-pressed={onlyFolder === f.id}
                onClick={() => setOnlyFolder((x) => (x === f.id ? null : f.id))}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-hover ${onlyFolder === f.id ? "bg-selected" : ""}`}
              >
                <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color.get(f.id) }} />
                <span className="truncate">{f.name}</span>
              </button>
            </li>
          ))}
        </ul>

        <h2 className="mb-1 mt-5 text-xs font-semibold uppercase tracking-wide text-muted">Not linked ({graph.orphans.length})</h2>
        {graph.orphans.length === 0 ? (
          <p className="px-2 text-muted">Every note is connected.</p>
        ) : (
          <ul>
            {graph.orphans.map((n) => (
              <li key={n.id}>
                <button onClick={() => onOpen(n.id)} className="w-full truncate rounded-md px-2 py-1 text-left hover:bg-hover">{n.title}</button>
              </li>
            ))}
          </ul>
        )}

        <h2 className="mb-1 mt-5 text-xs font-semibold uppercase tracking-wide text-muted">Broken links ({graph.broken.length})</h2>
        {graph.broken.length === 0 ? (
          <p className="px-2 text-muted">None.</p>
        ) : (
          <ul>
            {graph.broken.map((b, i) => (
              <li key={i}>
                <button onClick={() => onOpen(b.from)} className="w-full rounded-md px-2 py-1 text-left hover:bg-hover">
                  <span className="font-mono text-xs">[[{b.title}]]</span>
                  <span className="block truncate text-xs text-muted">in {title.get(b.from)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}
