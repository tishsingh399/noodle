"use client";

import { useState } from "react";
import { Button } from "@clementine-ds/react";
import Icon from "./Icon";
import { notePreview, type Burned } from "@/lib/notes";

/** The burned gallery: every deleted note waits here until it's restored or deleted for good. */
export default function BurnedView({ burned, onRestore, onForget }: {
  burned: Burned[];
  onRestore: (id: string) => void;
  onForget: (id: string) => void;
}) {
  const [arming, setArming] = useState<string | null>(null); // "Delete forever" asks once, on the button itself

  return (
    <div className="h-full overflow-y-auto px-10 py-10">
      <div className="mx-auto max-w-4xl">
        <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight">
          <Icon name="flame" size={26} className="text-[#e8590c]" /> Burned
        </h1>
        <p className="mt-1 text-sm text-muted">
          {burned.length ? "Deleted notes wait here. Restore one, or delete it for good." : "Nothing burned. When you delete a note, it waits here so you can bring it back."}
        </p>
        <ul className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
          {burned.map((n, i) => (
            <li
              key={n.id}
              className="ash-card flex flex-col rounded-lg border border-line bg-background p-4 shadow-sm"
              style={{ "--tilt": `${(i % 3) - 1}deg` } as React.CSSProperties}
            >
              <h2 className="truncate font-semibold">{n.title || "Untitled"}</h2>
              <p className="mt-1 line-clamp-3 flex-1 text-sm text-muted">{notePreview(n)}</p>
              <p className="mt-3 font-mono text-[11px] text-muted">
                Burned {new Date(n.burnedAt).toLocaleDateString([], { month: "short", day: "numeric" })}
              </p>
              <div className="mt-3 flex gap-2">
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
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
