"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from "react";
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from "d3-force";
import Icon from "./Icon";
import { buildGraph, type GraphNode } from "@/lib/graph";
import { notePreview, type Data } from "@/lib/notes";

type N = GraphNode & SimulationNodeDatum & { w: number };
type L = { source: N; target: N; kind: "page" | "link" };
type Box = { x: number; y: number; w: number; h: number };

// Folder colours: mid-tones that hold 3:1 against both the light and the dark panel.
const HUES = ["#5f8a00", "#2f6fb3", "#c2652f", "#7a4fb3", "#1f8a7a", "#b3367a", "#8a7420", "#4d6a8a"];
// Above this many notes, labelled pills become a wall of text, so the graph switches to dots.
const PILL_LIMIT = 60;
const PILL_H = 34;
const label = (t: string) => (t.length > 24 ? t.slice(0, 23) + "…" : t);
const pillW = (t: string) => Math.min(230, 40 + label(t).length * 7.4);
const dotR = (n: GraphNode) => 5 + Math.min(Math.sqrt(n.degree) * 3, 12);

export default function GraphView({ data, onOpen }: { data: Data; onOpen: (id: string) => void }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [folder, setFolder] = useState("all");
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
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
  const folders = useMemo(() => data.folders.filter((f) => graph.nodes.some((n) => n.folderId === f.id)), [data.folders, graph.nodes]);
  const color = useMemo(() => new Map(data.folders.map((f, i) => [f.id, HUES[i % HUES.length]])), [data.folders]);
  const byId = useMemo(() => new Map(data.notes.map((n) => [n.id, n])), [data.notes]);
  const pills = graph.nodes.length <= PILL_LIMIT;

  // Lay out once per change, without animation: each folder pulls its notes toward its own spot on a ring,
  // so folders read as clusters instead of one tangle (the idea behind Sentinel's graph).
  const layout = useMemo(() => {
    const nodes: N[] = graph.nodes.map((n) => ({ ...n, w: pillW(n.title) }));
    const index = new Map(nodes.map((n) => [n.id, n]));
    const links: L[] = graph.links.map((l) => ({ source: index.get(l.source)!, target: index.get(l.target)!, kind: l.kind }));
    const ring = folders.length > 1 ? (pills ? 110 : 90) + (pills ? 38 : 30) * Math.sqrt(nodes.length) : 0;
    const center = new Map(folders.map((f, i) => {
      const a = (i / folders.length) * Math.PI * 2 - Math.PI / 2;
      return [f.id, { x: Math.cos(a) * ring, y: Math.sin(a) * ring }];
    }));
    const sim = forceSimulation(nodes)
      .force("link", forceLink<N, L>(links).distance(pills ? 90 : 70).strength(0.14))
      .force("charge", forceManyBody().strength(pills ? -220 : -160).distanceMax(pills ? 420 : 360))
      .force("x", forceX<N>((n) => center.get(n.folderId)?.x ?? 0).strength(0.12))
      .force("y", forceY<N>((n) => center.get(n.folderId)?.y ?? 0).strength(0.16))
      .force("collide", forceCollide<N>((n) => (pills ? n.w / 2 + 4 : dotR(n) + 26)).iterations(4))
      .stop();
    for (let i = 0; i < 360; i++) sim.tick();
    const pad = pills ? 60 : 70;
    const box: Box = nodes.length
      ? (() => {
          const x0 = Math.min(...nodes.map((n) => (n.x ?? 0) - (pills ? n.w / 2 : 0))) - pad;
          const x1 = Math.max(...nodes.map((n) => (n.x ?? 0) + (pills ? n.w / 2 : 0))) + pad;
          const y0 = Math.min(...nodes.map((n) => n.y ?? 0)) - pad - 30;
          const y1 = Math.max(...nodes.map((n) => n.y ?? 0)) + pad;
          return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
        })()
      : { x: -100, y: -100, w: 200, h: 200 };
    // Folder names sit just above each cluster.
    const titles = folders.map((f) => {
      const mine = nodes.filter((n) => n.folderId === f.id);
      return { id: f.id, name: f.name, x: mine.reduce((s, n) => s + (n.x ?? 0), 0) / mine.length, y: Math.min(...mine.map((n) => n.y ?? 0)) - (pills ? 40 : 30) };
    });
    return { nodes, links, box, titles };
  }, [graph, folders, pills]);

  const [view, setView] = useState<Box>(layout.box);
  const [lastBox, setLastBox] = useState(layout.box);
  if (lastBox !== layout.box) {
    setLastBox(layout.box);
    setView(layout.box);
  }

  const adjacency = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const l of layout.links) {
      for (const [a, b] of [[l.source.id, l.target.id], [l.target.id, l.source.id]]) {
        if (!m.has(a)) m.set(a, new Set());
        m.get(a)!.add(b);
      }
    }
    return m;
  }, [layout.links]);
  const focusId = hover ?? selected;
  const near = focusId ? new Set([focusId, ...(adjacency.get(focusId) ?? [])]) : null;
  const lit = (n: N) => (near ? near.has(n.id) : folder === "all" || n.folderId === folder);

  // Pan by dragging; zoom with the wheel, trackpad or the +/- buttons.
  const zoomBy = (f0: number, cx = view.x + view.w / 2, cy = view.y + view.h / 2) => {
    const w = Math.min(Math.max(view.w * f0, layout.box.w / 6), layout.box.w * 4);
    const f = w / view.w;
    setView({ x: cx - (cx - view.x) * f, y: cy - (cy - view.y) * f, w, h: view.h * f });
  };
  const onWheel = (e: WheelEvent<SVGSVGElement>) => {
    const r = svgRef.current!.getBoundingClientRect();
    zoomBy(Math.min(Math.max(Math.exp(e.deltaY * 0.0015), 0.5), 2), view.x + ((e.clientX - r.left) / r.width) * view.w, view.y + ((e.clientY - r.top) / r.height) * view.h);
  };
  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest("[data-node]")) return;
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const s = view.w / (svgRef.current?.clientWidth || 1);
    const moved = d.moved || Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 2;
    setView((v) => ({ ...v, x: v.x - (e.clientX - d.x) * s, y: v.y - (e.clientY - d.y) * s }));
    drag.current = { x: e.clientX, y: e.clientY, moved };
  };
  const onUp = () => {
    // A click on empty canvas (not a drag) clears the selection.
    if (drag.current && !drag.current.moved) setSelected(null);
    drag.current = null;
  };

  const k = px ? view.w / px : 1; // world units per screen pixel, so text and rings keep their size
  const zoom = Math.round((layout.box.w / view.w) * 100);
  const sel = selected ? byId.get(selected) : undefined;
  const selConnections = selected ? [...(adjacency.get(selected) ?? [])] : [];
  const folderName = (id: string) => data.folders.find((f) => f.id === id)?.name ?? "";
  const shown = folder === "all" ? graph.nodes.length : graph.nodes.filter((n) => n.folderId === folder).length;
  const healthy = graph.orphans.length === 0 && graph.broken.length === 0;

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-5 py-3">
          <h1 className="text-xl font-semibold tracking-tight">Graph</h1>
          <label className="flex items-center gap-2 text-sm">
            <span className="sr-only">Show folder</span>
            {/* Native select for its accessible popup; appearance-none so the arrow gets proper room instead of hugging the edge. */}
            <span className="relative">
            <select value={folder} onChange={(e) => setFolder(e.target.value)} className="appearance-none rounded-md border border-input-line bg-panel py-1.5 pl-3 pr-9 text-sm">
              <option value="all">All folders</option>
              {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
            <Icon name="chevron" size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
            </span>
          </label>
          <p className="font-mono text-xs text-muted">
            {folder === "all" ? `${graph.nodes.length} notes` : `${shown} of ${graph.nodes.length} notes`} · {graph.links.length} connections
          </p>
          <div className="flex items-center gap-3 text-xs text-muted">
            <span className="flex items-center gap-1.5"><svg aria-hidden width="22" height="2"><line x1="0" y1="1" x2="22" y2="1" stroke="currentColor" strokeWidth="1.5" /></svg>page inside a page</span>
            <span className="flex items-center gap-1.5"><svg aria-hidden width="22" height="2"><line x1="0" y1="1" x2="22" y2="1" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 3" /></svg>[[link]]</span>
          </div>
          <button onClick={() => setView(layout.box)} className="ml-auto flex items-center gap-1.5 rounded-full border border-input-line px-3 py-1 text-sm hover:bg-hover">
            <Icon name="fit" size={15} /> Fit to screen
          </button>
        </div>

        <div className="relative min-h-0 flex-1">
          <svg
            ref={svgRef}
            role="group"
            aria-label={`Graph of ${graph.nodes.length} notes. Tab to a note and press Enter to select it; its connections are listed in Graph details.`}
            viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
            className="h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
            onWheel={onWheel}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onKeyDown={(e) => e.key === "Escape" && setSelected(null)}
          >
            {pills && layout.titles.map((t) => (
              <text key={t.id} x={t.x} y={t.y} textAnchor="middle" fontSize={11 * k} letterSpacing={1.2 * k} fill="var(--muted)" stroke="var(--panel)" strokeWidth={5 * k} paintOrder="stroke" className="pointer-events-none font-mono uppercase" opacity={folder === "all" || folder === t.id ? 1 : 0.3}>
                {t.name}
              </text>
            ))}
            {layout.links.map((l, i) => {
              const on = near ? near.has(l.source.id) && near.has(l.target.id) : lit(l.source) && lit(l.target);
              return (
                <line
                  key={i}
                  x1={l.source.x} y1={l.source.y} x2={l.target.x} y2={l.target.y}
                  stroke="var(--muted)"
                  strokeOpacity={on ? (near ? 0.95 : 0.55) : 0.1}
                  strokeWidth={(near && on ? 1.8 : 1.1) * k}
                  strokeDasharray={l.kind === "link" ? `${5 * k} ${4 * k}` : undefined}
                />
              );
            })}
            {layout.nodes.map((n) => {
              const isSel = n.id === selected;
              const onKey = (e: KeyboardEvent) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                if (isSel && e.key === "Enter") onOpen(n.id);
                else setSelected(n.id);
              };
              return (
                <g
                  key={n.id}
                  data-node
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSel}
                  aria-label={`${n.title}, ${folderName(n.folderId)}, ${n.degree} ${n.degree === 1 ? "connection" : "connections"}${isSel ? ". Press Enter to open" : ""}`}
                  transform={`translate(${n.x} ${n.y})`}
                  className="group cursor-pointer outline-none"
                  opacity={lit(n) ? 1 : 0.2}
                  onMouseEnter={() => setHover(n.id)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => setSelected(n.id)}
                  onDoubleClick={() => onOpen(n.id)}
                  onKeyDown={onKey}
                >
                  {pills ? (
                    <>
                      {isSel && <rect x={-n.w / 2 - 5} y={-PILL_H / 2 - 5} width={n.w + 10} height={PILL_H + 10} rx={12} fill="none" stroke="var(--brand)" strokeWidth={3} />}
                      <rect
                        x={-n.w / 2} y={-PILL_H / 2} width={n.w} height={PILL_H} rx={9}
                        fill={isSel ? "var(--foreground)" : "var(--panel)"}
                        stroke={near?.has(n.id) && !isSel ? "var(--muted)" : "var(--input-line)"}
                        strokeWidth={1.2}
                        className="group-focus-visible:stroke-[var(--accent)] group-focus-visible:[stroke-width:3]"
                      />
                      <circle cx={-n.w / 2 + 16} r={4} fill={isSel ? "var(--brand)" : color.get(n.folderId)} />
                      <text x={-n.w / 2 + 28} y={4.5} fontSize={13} fill={isSel ? "var(--panel)" : "var(--foreground)"} fontWeight={isSel ? 500 : 400} className="pointer-events-none">
                        {label(n.title)}
                      </text>
                    </>
                  ) : (
                    <>
                      {isSel && <circle r={dotR(n) + 5 * k} fill="none" stroke="var(--brand)" strokeWidth={3 * k} />}
                      <circle r={dotR(n)} fill={color.get(n.folderId)} stroke="var(--panel)" strokeWidth={1.5} className="group-focus-visible:stroke-[var(--accent)] group-focus-visible:[stroke-width:3]" />
                      {(n.degree >= 3 || near?.has(n.id) || isSel) && (
                        <text y={dotR(n) + 14 * k} textAnchor="middle" fontSize={12 * k} fill="var(--foreground)" stroke="var(--panel)" strokeWidth={3 * k} paintOrder="stroke" className="pointer-events-none">{label(n.title)}</text>
                      )}
                    </>
                  )}
                </g>
              );
            })}
          </svg>
          <p className="pointer-events-none absolute bottom-3 left-5 text-xs text-muted">Drag to explore · select a note to follow its connections · double-click to open</p>
          <div className="absolute bottom-2 right-4 flex items-center gap-1 rounded-full border border-line bg-panel px-1 py-0.5" role="group" aria-label="Zoom">
            <button aria-label="Zoom out" onClick={() => zoomBy(1.25)} className="grid h-8 w-8 place-items-center rounded-full hover:bg-hover"><Icon name="minus" size={16} /></button>
            <span className="w-11 text-center font-mono text-xs">{zoom}%</span>
            <button aria-label="Zoom in" onClick={() => zoomBy(0.8)} className="grid h-8 w-8 place-items-center rounded-full hover:bg-hover"><Icon name="plus" size={16} /></button>
          </div>
        </div>
      </div>

      <aside className="flex w-[264px] shrink-0 flex-col gap-6 overflow-y-auto border-l border-line p-5 text-sm" aria-labelledby="gd-title">
        <h2 id="gd-title" className="text-lg font-semibold">Graph details</h2>

        <section aria-labelledby="gd-folders">
          <h3 id="gd-folders" className="mb-2 font-mono text-[11px] uppercase tracking-wider text-muted">Folders</h3>
          <ul className="flex flex-col gap-1.5">
            {folders.map((f) => (
              <li key={f.id} className="flex items-center gap-2">
                <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: color.get(f.id) }} />
                {f.name}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="gd-health" className={`rounded-lg p-3 ${healthy ? "bg-banner" : "border border-line"}`}>
          <h3 id="gd-health" className="flex items-center gap-1.5 font-medium">
            {healthy && <Icon name="check" size={16} />} {healthy ? "All connected" : "Needs a look"}
          </h3>
          {healthy ? (
            <p className="mt-1">Every note links to another, and no link points nowhere.</p>
          ) : (
            <>
              {graph.orphans.length > 0 && <p className="mt-2 text-muted">Not linked ({graph.orphans.length})</p>}
              <ul>
                {graph.orphans.map((n) => (
                  <li key={n.id}><button onClick={() => setSelected(n.id)} className="w-full truncate rounded px-1 py-0.5 text-left hover:bg-hover">{n.title}</button></li>
                ))}
              </ul>
              {graph.broken.length > 0 && <p className="mt-2 text-muted">Links to missing notes ({graph.broken.length})</p>}
              <ul>
                {graph.broken.map((b, i) => (
                  <li key={i}>
                    <button onClick={() => onOpen(b.from)} className="w-full rounded px-1 py-0.5 text-left hover:bg-hover">
                      <span className="font-mono text-xs">[[{b.title}]]</span> <span className="text-muted">in {byId.get(b.from)?.title || "Untitled"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section aria-labelledby="gd-sel" aria-live="polite">
          <h3 id="gd-sel" className="mb-2 font-mono text-[11px] uppercase tracking-wider text-muted">Selected note</h3>
          {sel ? (
            <>
              <p className="text-xl font-semibold leading-tight tracking-tight">{sel.title || "Untitled"}</p>
              <p className="mt-2 font-mono text-xs text-muted">
                {folderName(sel.folderId)} · {new Date(sel.updatedAt).toLocaleDateString([], { month: "short", day: "numeric" })}
              </p>
              <p className="mt-3 line-clamp-3 text-muted">{notePreview(sel)}</p>
              <p className="mt-4 font-medium">{selConnections.length} {selConnections.length === 1 ? "connection" : "connections"}</p>
              <ul className="mt-1">
                {selConnections.map((id) => (
                  <li key={id}>
                    <button onClick={() => setSelected(id)} className="flex w-full items-center justify-between gap-2 rounded px-1 py-1 text-left hover:bg-hover">
                      <span className="truncate">{byId.get(id)?.title || "Untitled"}</span>
                      <Icon name="arrow" size={14} className="text-muted" />
                    </button>
                  </li>
                ))}
              </ul>
              <button onClick={() => onOpen(sel.id)} className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border border-foreground px-3 py-1.5 font-medium hover:bg-hover">
                Open note <Icon name="arrow" size={15} />
              </button>
            </>
          ) : (
            <p className="text-muted">Select a note to see what it connects to.</p>
          )}
        </section>

        <p className="mt-auto text-xs text-muted">A new connection starts with a [[link]] in any note.</p>
      </aside>
    </div>
  );
}
