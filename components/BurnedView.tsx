"use client";

import { useState } from "react";
import { Button } from "@clementine-ds/react";
import Icon from "./Icon";
import { notePreview, type Block, type Burned } from "@/lib/notes";
import { parseInline } from "@/lib/inline";

const plain = (text: string) => parseInline(text).map((s) => s.text).join("");

/** A burned note, read-only: enough to decide whether to bring it back. */
function ReadOnlyBlock({ b, n }: { b: Block; n: number }) {
  const t = plain(b.text);
  switch (b.type) {
    case "h1": return <h2 className="mt-5 text-2xl font-bold">{t}</h2>;
    case "h2": return <h3 className="mt-4 text-xl font-semibold">{t}</h3>;
    case "h3": return <h4 className="mt-3 text-lg font-semibold">{t}</h4>;
    case "todo": return <p className={b.checked ? "text-muted line-through" : ""}><span aria-hidden className="mr-2">{b.checked ? "☑" : "☐"}</span>{t}</p>;
    case "bullet": return <p><span aria-hidden className="mr-2">•</span>{t}</p>;
    case "numbered": return <p><span className="mr-2 text-muted">{n}.</span>{t}</p>;
    case "quote": return <p className="border-l-[3px] border-foreground/60 pl-4 italic">{t}</p>;
    case "callout": return <p className="rounded-lg bg-hover px-4 py-3">{t}</p>;
    case "code": return <pre className="rounded-lg bg-hover px-4 py-3 font-mono text-[13px] whitespace-pre-wrap">{b.text}</pre>;
    case "divider": return <hr className="my-3 border-line" />;
    case "page": return <p className="text-muted">↳ A page inside this note</p>;
    case "table": return <p className="text-muted">Database with {b.db?.rows.length ?? 0} rows</p>;
    case "drawing": return <p className="text-muted">A drawing</p>;
    default: return t ? <p>{t}</p> : null;
  }
}

/** The burned gallery: every deleted note waits here until it's restored or deleted for good. */
export default function BurnedView({ burned, onRestore, onForget }: {
  burned: Burned[];
  onRestore: (id: string) => void;
  onForget: (id: string) => void;
}) {
  const [arming, setArming] = useState<string | null>(null); // "Delete forever" asks once, on the button itself
  const [openId, setOpenId] = useState<string | null>(null);
  const open = burned.find((n) => n.id === openId);
  const burnedOn = (n: Burned) => new Date(n.burnedAt).toLocaleDateString([], { month: "short", day: "numeric" });

  const actions = (n: Burned) => (
    <div className="flex gap-2">
      <Button size="sm" variant="outline" onClick={() => onRestore(n.id)}>
        <Icon slot="start" name="reset" size={14} /> Restore
      </Button>
      <Button
        size="sm"
        variant={arming === n.id ? "destructive" : "subtle"}
        onClick={() => (arming === n.id ? onForget(n.id) : setArming(n.id))}
        onBlur={() => setArming(null)}
      >
        {arming === n.id ? "Delete for good?" : "Delete forever"}
      </Button>
    </div>
  );

  if (open) {
    // Each numbered item's number: one more than the item above, if that one is numbered too.
    const nums = open.blocks.reduce<number[]>((acc, b, i) => [...acc, b.type === "numbered" ? (acc[i - 1] ?? 0) + 1 : 0], []);
    return (
      <div className="note-in h-full overflow-y-auto px-10 py-8">
        <div className="mx-auto max-w-2xl">
          <button onClick={() => setOpenId(null)} className="rounded px-2 py-1 text-sm text-muted hover:bg-hover">← Burned</button>
          <article className="ash-card mt-4 rounded-xl border border-line bg-background p-8 shadow-sm">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[#c2410c]">
              <Icon name="flame" size={13} /> Burned {burnedOn(open)} · read-only
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">{open.title || "Untitled"}</h1>
            <div className="mt-4 flex flex-col gap-1.5 text-[15px] leading-7">
              {open.blocks.map((b, i) => <ReadOnlyBlock key={b.id} b={b} n={nums[i]} />)}
            </div>
            <div className="mt-8 border-t border-line pt-4">{actions(open)}</div>
          </article>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto px-10 py-10">
      <div className="mx-auto max-w-4xl">
        <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight">
          <Icon name="flame" size={26} className="text-[#e8590c]" /> Burned
        </h1>
        <p className="mt-1 text-sm text-muted">
          {burned.length ? "Deleted notes wait here, apart from your notes. Open one to read it, restore it, or delete it for good." : "Nothing burned. When you delete a note, it waits here so you can bring it back."}
        </p>
        <ul className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
          {burned.map((n, i) => (
            <li
              key={n.id}
              className="ash-card flex flex-col rounded-lg border border-line bg-background p-4 shadow-sm"
              style={{ "--tilt": `${(i % 3) - 1}deg` } as React.CSSProperties}
            >
              <button onClick={() => setOpenId(n.id)} className="flex flex-1 flex-col rounded text-left" aria-label={`Open ${n.title || "Untitled"}`}>
                <h2 className="truncate font-semibold">{n.title || "Untitled"}</h2>
                <p className="mt-1 line-clamp-3 flex-1 text-sm text-muted">{notePreview(n)}</p>
                <p className="mt-3 font-mono text-[11px] text-muted">Burned {burnedOn(n)} · Open ›</p>
              </button>
              <div className="mt-3">{actions(n)}</div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
