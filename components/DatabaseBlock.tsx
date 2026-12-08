"use client";

import { useState } from "react";
import {
  COLUMN_TYPES, changeColumnType, emptyCell, newRow, removeColumn, sortedRows, titleColumn, uid,
  type Cell, type Column, type ColumnType, type Database, type Note, type Row,
} from "@/lib/notes";

type Props = {
  db: Database;
  notes: Note[];
  onChange: (db: Database) => void;
  onDelete: () => void;
  onOpenPage: (id: string) => void;
  onCreatePage: (title: string) => string;
  onRenamePage: (id: string, title: string) => void;
};

// Width per column type; inputs get size 1 so they never widen a column on their own.
const COL_W: Partial<Record<ColumnType, string>> = { checkbox: "w-28", number: "w-24", date: "w-40" };
// Text column: max-w-2xl (672px) with px-12 (48px) in Editor. The table's scroll area spans the editor's full width.
const GUTTER = "max(48px, (100cqw - 672px) / 2 + 48px)";
const BREAKOUT = {
  width: "100cqw",
  marginLeft: `calc(-1 * ${GUTTER})`,
  paddingLeft: GUTTER,
  paddingRight: "48px",
  "--text-w": "min(576px, 100cqw - 96px)",
} as React.CSSProperties;
// The title column stays in view while a wide table scrolls sideways.
const PIN = "sticky left-0 z-10 shadow-[1px_0_0_var(--line)]";
const cellInput = "w-full min-w-0 bg-transparent px-2 py-1.5 text-sm outline-none focus:bg-hover";

export default function DatabaseBlock({ db, notes, onChange, onDelete, onOpenPage, onCreatePage, onRenamePage }: Props) {
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const rows = sortedRows(db);
  const titleCol = titleColumn(db);
  const pageOf = (r: Row) => (r.pageId ? notes.find((n) => n.id === r.pageId) : undefined);

  // First open creates the row's page, named after the row.
  const openRow = (r: Row) => {
    const page = pageOf(r);
    if (page) return onOpenPage(page.id);
    const v = titleCol ? r.cells[titleCol.id] : "";
    const pageId = onCreatePage(typeof v === "string" ? v : "");
    onChange({ ...db, rows: db.rows.map((x) => (x.id === r.id ? { ...x, pageId } : x)) });
    onOpenPage(pageId);
  };

  const setCell = (rowId: string, colId: string, value: Cell) =>
    onChange({ ...db, rows: db.rows.map((r) => (r.id === rowId ? { ...r, cells: { ...r.cells, [colId]: value } } : r)) });
  const patchColumn = (id: string, patch: Partial<Column>) =>
    onChange({ ...db, columns: db.columns.map((c) => (c.id === id ? { ...c, ...patch } : c)) });

  const addColumn = () => {
    const col: Column = { id: uid(), name: `Column ${db.columns.length + 1}`, type: "text" };
    onChange({ ...db, columns: [...db.columns, col], rows: db.rows.map((r) => ({ ...r, cells: { ...r.cells, [col.id]: emptyCell("text") } })) });
  };

  const sortLabel = (c: Column) => (db.sort?.columnId === c.id ? (db.sort.dir === "asc" ? " ↑" : " ↓") : "");

  return (
    <div className="my-2 w-full">
      {/* Like Notion, a wide table runs past the text column to the page edges (the editor is an inline-size container),
          while its left edge stays lined up with the text. */}
      <div className="overflow-x-auto" style={BREAKOUT}>
        <table className="w-max min-w-[var(--text-w)] table-fixed rounded-md border border-line border-separate border-spacing-0 text-left [&_tbody_tr:not(:last-child)_td]:border-b [&_td]:border-line [&_th]:border-b [&_th]:border-line">
          <thead>
            <tr className="bg-sidebar">
              {db.columns.map((c) => (
                <th key={c.id} scope="col" className={`border-r p-0 font-normal ${c.id === titleCol?.id ? `${PIN} w-64 bg-sidebar` : `relative ${COL_W[c.type] ?? "w-44"}`}`}>
                  <div className="flex items-center">
                    <input size={1}
                      aria-label={`Column name: ${c.name}`}
                      value={c.name}
                      onChange={(e) => patchColumn(c.id, { name: e.target.value })}
                      className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-xs font-semibold text-muted outline-none focus:text-foreground"
                    />
                    {sortLabel(c) && <span className="text-xs text-muted" aria-label={db.sort?.dir === "asc" ? "sorted ascending" : "sorted descending"}>{sortLabel(c)}</span>}
                    <button
                      aria-label={`Options for ${c.name}`}
                      aria-expanded={menuFor === c.id}
                      onClick={() => setMenuFor(menuFor === c.id ? null : c.id)}
                      className="mx-1 rounded px-1 text-muted hover:bg-hover"
                    >
                      ⋯
                    </button>
                  </div>
                  {menuFor === c.id && (
                    <div
                      className="absolute left-0 top-full z-20 mt-1 flex w-48 flex-col gap-1 rounded-lg border border-line bg-panel p-2 text-sm shadow-lg"
                      onKeyDown={(e) => e.key === "Escape" && setMenuFor(null)}
                    >
                      <label className="flex items-center justify-between gap-2 px-1 text-xs text-muted">
                        Type
                        <select
                          autoFocus
                          value={c.type}
                          onChange={(e) => onChange(changeColumnType(db, c.id, e.target.value as ColumnType))}
                          className="rounded border border-line bg-panel px-1 py-0.5 text-sm text-foreground"
                        >
                          {COLUMN_TYPES.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
                        </select>
                      </label>
                      {(["asc", "desc"] as const).map((dir) => (
                        <button key={dir} className="rounded px-2 py-1 text-left hover:bg-hover" onClick={() => { onChange({ ...db, sort: { columnId: c.id, dir } }); setMenuFor(null); }}>
                          Sort {dir === "asc" ? "ascending ↑" : "descending ↓"}
                        </button>
                      ))}
                      {db.sort?.columnId === c.id && (
                        <button className="rounded px-2 py-1 text-left hover:bg-hover" onClick={() => { onChange({ ...db, sort: undefined }); setMenuFor(null); }}>
                          Clear sort
                        </button>
                      )}
                      <button
                        disabled={db.columns.length === 1}
                        className="rounded px-2 py-1 text-left text-danger hover:bg-hover disabled:opacity-40"
                        onClick={() => { onChange(removeColumn(db, c.id)); setMenuFor(null); }}
                      >
                        Delete column
                      </button>
                    </div>
                  )}
                </th>
              ))}
              <th scope="col" className="w-10 p-0">
                <button aria-label="Add column" title="Add column" onClick={addColumn} className="h-full w-full px-2 py-1.5 text-muted hover:bg-hover">+</button>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, k) => (
              <tr key={r.id} className="group/row">
                {db.columns.map((c) => {
                  const v = r.cells[c.id];
                  const label = `${c.name}, row ${k + 1}`;
                  const page = pageOf(r);
                  if (c.id === titleCol?.id) {
                    return (
                      <td key={c.id} className={`${PIN} border-r bg-panel p-0`}>
                        <div className="flex items-center">
                          {page && <span aria-hidden className="pl-2 text-sm">📄</span>}
                          <input size={1}
                            aria-label={label}
                            value={page ? page.title : typeof v === "string" ? v : ""}
                            // A linked row's name is its page's title; renaming the page writes back here.
                            onChange={(e) => (page ? onRenamePage(page.id, e.target.value) : setCell(r.id, c.id, e.target.value))}
                            onKeyDown={(e) => e.key === "Enter" && (e.metaKey || e.ctrlKey) && openRow(r)}
                            className={`${cellInput} font-medium`}
                          />
                          <button
                            aria-label={`Open ${(page?.title || (typeof v === "string" && v)) || `row ${k + 1}`} as a page`}
                            title="Open as page (⌘↵)"
                            onClick={() => openRow(r)}
                            className="mr-1 shrink-0 rounded border border-line bg-panel px-1.5 py-0.5 text-xs text-muted opacity-0 hover:bg-hover hover:text-foreground focus:opacity-100 group-hover/row:opacity-100"
                          >
                            Open
                          </button>
                        </div>
                      </td>
                    );
                  }
                  return (
                    <td key={c.id} className="border-r border-line p-0">
                      {c.type === "checkbox" ? (
                        <div className="px-2 py-1.5">
                          <input type="checkbox" aria-label={label} checked={v === true} onChange={(e) => setCell(r.id, c.id, e.target.checked)} className="h-4 w-4 accent-accent" />
                        </div>
                      ) : (
                        <input size={1}
                          aria-label={label}
                          type={c.type === "number" ? "number" : c.type === "date" ? "date" : "text"}
                          value={typeof v === "string" ? v : ""}
                          onChange={(e) => setCell(r.id, c.id, e.target.value)}
                          className={`${cellInput} ${c.type === "number" ? "text-right tabular-nums" : ""}`}
                        />
                      )}
                    </td>
                  );
                })}
                <td className="p-0 text-center">
                  <button
                    aria-label={`Delete row ${k + 1}`}
                    onClick={() => onChange({ ...db, rows: db.rows.filter((x) => x.id !== r.id) })}
                    className="px-2 py-1.5 text-faint opacity-0 hover:text-danger focus:opacity-100 group-hover/row:opacity-100"
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between pt-1 text-sm text-muted">
        <button onClick={() => onChange({ ...db, rows: [...db.rows, newRow(db.columns)] })} className="rounded px-2 py-1 hover:bg-hover">
          + New row
        </button>
        <span className="flex items-center gap-2">
          {db.rows.length} {db.rows.length === 1 ? "row" : "rows"}
          <button onClick={() => confirm("Delete this database and all its rows?") && onDelete()} className="rounded px-2 py-1 hover:bg-hover hover:text-danger">
            Delete database
          </button>
        </span>
      </div>
    </div>
  );
}
