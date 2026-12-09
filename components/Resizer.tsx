"use client";

import { useRef } from "react";

// A vertical drag handle that sets a panel's width. Arrow keys move it 16px, Home/End jump to the limits, double-click resets.
export function Resizer({
  label, value, min, max, reset, onChange, className = "", style,
}: {
  label: string; value: number; min: number; max: number; reset: number; onChange: (w: number) => void; className?: string; style?: React.CSSProperties;
}) {
  const drag = useRef<{ x: number; w: number } | null>(null);
  const set = (w: number) => onChange(Math.round(Math.min(max, Math.max(min, w))));
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      style={style}
      title="Drag to resize · double-click to reset"
      className={`absolute inset-y-0 z-20 w-1.5 cursor-col-resize touch-none outline-none before:absolute before:inset-y-0 before:left-1/2 before:w-0.5 before:-translate-x-1/2 before:transition-colors hover:before:bg-accent/50 focus-visible:before:bg-accent ${className}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, w: value };
      }}
      onPointerMove={(e) => drag.current && set(drag.current.w + e.clientX - drag.current.x)}
      onPointerUp={() => (drag.current = null)}
      onDoubleClick={() => set(reset)}
      onKeyDown={(e) => {
        const w = { ArrowLeft: value - 16, ArrowRight: value + 16, Home: min, End: max }[e.key];
        if (w === undefined) return;
        e.preventDefault();
        set(w);
      }}
    />
  );
}
