// A small set of line icons (24px grid, drawn for Noodle). Decorative: callers give the text label.
const PATHS = {
  search: "M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14Zm5-2 4.5 4.5",
  plus: "M12 5v14M5 12h14",
  graph: "M6 7a2 2 0 1 0 0-.01M18 6a2 2 0 1 0 0-.01M12 18a2 2 0 1 0 0-.01M7.6 8.2 10.6 16M16.6 7.6 13.2 16.2M8 6.6h8",
  folder: "M3.5 7.5a1.5 1.5 0 0 1 1.5-1.5h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5Z",
  notes: "M6 4h9l3 3v13H6ZM9 10h6M9 14h6M9 17h3",
  template: "M5 4h14v5H5ZM5 12h6v8H5ZM14 12h5v8h-5Z",
  daily: "M5 6h14v14H5ZM5 10h14M9 3v4M15 3v4",
  transfer: "M12 4v10m0-10-4 4m4-4 4 4M5 15v4h14v-4",
  reset: "M5 12a7 7 0 1 0 2-4.9M5 4v4h4",
  arrow: "M5 12h14m-5-5 5 5-5 5",
  chevron: "m6 9 6 6 6-6",
  fit: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  minus: "M5 12h14",
  check: "m5 12.5 4.5 4.5L19 7.5",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  moon: "M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z",
  system: "M4 5h16v11H4ZM9 20h6M12 16v4",
  panel: "M4 5h16v14H4ZM9.5 5v14",
  undo: "M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3",
  redo: "M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  flame: "M12 21c-3.6 0-6.5-2.5-6.5-6 0-3.2 2.2-5 3.4-7.6.8 1.8 1.8 2.8 2.9 3.3.4-2.4.3-4.8-.4-6.7 3.8 2.2 7.1 6.2 7.1 11 0 3.5-2.9 6-6.5 6ZM12 21c-1.5 0-2.7-1-2.7-2.5 0-1.6 1.3-2.4 2-3.9.4.9 1 1.4 1.6 1.7.2-.7.4-1.3.3-2 1.5 1 2.5 2.4 2.5 4.2 0 1.5-1.2 2.5-2.7 2.5",
  image: "M4 5h16v14H4ZM4 16l5-5 4 4 2-2 5 5M15 9h.01",
} as const;

export type IconName = keyof typeof PATHS;

// `slot` places the icon in a Clementine element (e.g. slot="start" in a Button).
export default function Icon({ name, size = 18, className = "", slot }: { name: IconName; size?: number; className?: string; slot?: string }) {
  return (
    <svg aria-hidden slot={slot} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`}>
      <path d={PATHS[name]} />
    </svg>
  );
}
