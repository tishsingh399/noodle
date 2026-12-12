// Sample workspace for ?demo: shows every block, inline style, [[link]], sub-page and a database in one place.
import { uid, type Block, type BlockType, type Column, type Data, type Note } from "./notes.ts";
import type { Drawing, InkColor, Pen } from "./drawing.ts";

// Sample strokes from a function x(t), y(t), t in 0..1, so the demo sketch looks hand-drawn without storing a file.
const curve = (pen: Pen, color: InkColor, n: number, f: (t: number) => [number, number]) =>
  ({ pen, color, points: Array.from({ length: n }, (_, i) => f(i / (n - 1))).flat().map(Math.round) });
const sketch: Drawing = {
  height: 320,
  strokes: [
    curve("highlighter", "yellow", 30, (t) => [70 + 330 * t, 236 + 6 * Math.sin(t * 9)]),
    // The Noodle squiggle: two humps, like the logo.
    curve("felt", "ink", 80, (t) => [80 + 300 * t, 160 - 70 * Math.sin(t * Math.PI * 3) * (0.8 + 0.2 * Math.cos(t * 7))]),
    curve("pen", "red", 50, (t) => [335 + 62 * Math.cos(t * 6.6 - 1), 100 + 48 * Math.sin(t * 6.6 - 1)]),
    curve("felt", "blue", 24, (t) => [520 + 80 * t, 250 + 14 * Math.sin(t * 12)]),
    // Annotation marks: an arrow, a box and a text label.
    { pen: "arrow", color: "red", points: [500, 196, 410, 132] },
    { pen: "text", color: "red", points: [452, 204], text: "lower this hump" },
    { pen: "box", color: "green", points: [92, 72, 212, 178] },
    { pen: "text", color: "green", points: [96, 44], text: "keep" },
  ],
};

const b = (type: BlockType, text = "", extra: Partial<Block> = {}): Block => ({ id: uid(), type, text, ...extra });

export function demoData(): Data {
  const personal = { id: uid(), name: "Personal" };
  const work = { id: uid(), name: "Studio" };
  const reading = { id: uid(), name: "Reading" };
  const templates = { id: uid(), name: "Templates" };
  const ids = Object.fromEntries(
    ["whatsnew", "welcome", "weekend", "packing", "launch", "brand", "landing", "ideas", "reads", "atomic", "design", "rest", "recipes", "ramen", "designread", "tdaily", "tmeet", "scratch"].map((k) => [k, uid()]),
  );
  const t = Date.now();
  const note = (key: string, title: string, folderId: string, blocks: Block[], parentId: string | null = null, ago = 0): Note =>
    ({ id: ids[key], title, folderId, parentId, blocks, updatedAt: t - ago * 3_600_000 });

  const cols: Column[] = [
    { id: uid(), name: "Title", type: "text" },
    { id: uid(), name: "Author", type: "text" },
    { id: uid(), name: "Pages", type: "number" },
    { id: uid(), name: "Finished", type: "checkbox" },
    { id: uid(), name: "Started", type: "date" },
  ];
  const row = (pageId: string | undefined, ...v: (string | boolean)[]) => ({ id: uid(), pageId, cells: Object.fromEntries(cols.map((c, i) => [c.id, v[i]])) });

  return {
    folders: [personal, work, reading, templates],
    notes: [
      note("whatsnew", "What's new in Noodle", personal.id, [
        b("callout", "Three new things this week. Try each one right here; nothing leaves this demo."),
        b("h2", "1. Burn a note away"),
        b("text", "Press **Delete** at the top right of any note and it burns away from the bottom up. Changed your mind? **Undo** in the toast, or find it later in **Burned** in the sidebar."),
        b("todo", "Click **Burned** in the sidebar and open the old grocery list to read it"),
        b("todo", "Burn [[Scratch note]], then bring it back from Burned"),
        b("h2", "2. Small motion"),
        b("text", "Notes slide in when you open them, to-dos pop when you tick them, ⌘K glides open. With Reduce Motion on, it all becomes a gentle fade."),
        b("todo", "Tick me"),
        b("h2", "3. Noodle for Mac"),
        b("text", "A real Mac app: ⌘N for a new note, ⌘T for today's note, the Noodle squiggle in the menu bar, and **⌃⌥N** to drop a line into today's note from any app. Notes are saved to a file on your Mac, with no browser storage limit."),
        b("quote", "Same notes app, now it feels at home on the desktop."),
      ], null, 0),
      note("scratch", "Scratch note", personal.id, [
        b("text", "Nothing important here. Press **Delete** (top right) and watch it burn."),
      ], null, 0.5),

      note("welcome", "Welcome to Noodle", personal.id, [
        b("text", "This is a **demo workspace**. Click around, type anywhere, break things. It all stays in this demo."),
        b("callout", "Press ⌘K to jump to any note or run a command. Open **Graph view** (top left) to see how these notes connect."),
        b("h2", "Try these"),
        b("todo", "Type / on an empty line to pick a block", { checked: true }),
        b("todo", "Select some words and press ⌘B, ⌘I or ⌘⇧H"),
        b("todo", "Type [[ and a note's name to link it, like [[Weekend plan]]"),
        b("todo", "Open the database in [[Reading list]] and sort a column"),
        b("todo", "Press ⌥D for today's note: it starts from the Daily template"),
        b("todo", "Type /draw to sketch, or drop in a picture and mark it up with arrows, boxes and labels, like the logo in [[Brand]]"),
        b("h3", "Bring your notes"),
        b("text", "Import & export (bottom left) takes a Notion export `.zip`, an Obsidian vault, or plain Markdown files. Export gives you Markdown back, any time."),
        b("divider"),
        b("quote", "Notes that stay yours, with pages inside pages and tables that sort themselves."),
      ], null, 1),

      note("weekend", "Weekend plan", personal.id, [
        b("h2", "Saturday"),
        b("numbered", "Farmers market before 10"),
        b("numbered", "Ramen from [[Recipes]] for dinner"),
        b("numbered", "Finish ~~two~~ one chapter of [[Atomic Habits]]"),
        b("h2", "Sunday"),
        b("bullet", "Long walk, no phone"),
        b("bullet", "==Pack for the trip== (list below)"),
        b("page", "", { pageId: ids.packing }),
      ], null, 2),
      note("packing", "Packing list", personal.id, [
        b("todo", "Charger and adapter", { checked: true }),
        b("todo", "Rain jacket"),
        b("todo", "The book from [[Reading list]]"),
      ], ids.weekend, 3),

      note("launch", "Noodle launch", work.id, [
        b("callout", "Ship date: **5 January**. Everything below is the plan."),
        b("h2", "Workstreams"),
        b("bullet", "Brand and logo: [[Brand]]"),
        b("page", "", { pageId: ids.landing }),
        b("h2", "Open questions"),
        b("bullet", "Free tier forever, paid for sync? See [[Ideas inbox]]"),
        b("bullet", "Which Notion users switch first?"),
      ], null, 1),
      note("brand", "Brand", work.id, [
        b("text", "Ink `#1d1d1f`, lime `#c6f432`, one squiggle. Nothing else."),
        b("code", ":root {\n  --ink: #1d1d1f;\n  --lime: #c6f432;\n}"),
        b("h3", "Logo sketch"),
        b("drawing", "", { drawing: sketch }),
        b("text", "Keep the second hump lower. Feels friendlier."),
      ], null, 0.5), // top level, so the annotated sketch shows in the notes list
      note("landing", "Landing page", work.id, [
        b("todo", "Hero with falling blocks", { checked: true }),
        b("todo", "Accessibility pass", { checked: true }),
        b("todo", "Live demo link (you're in it)"),
        b("text", "Reference: [[Brand]]"),
      ], ids.launch, 4),
      note("ideas", "Ideas inbox", work.id, [
        b("bullet", "Daily notes with one shortcut"),
        b("bullet", "Templates for meetings and trips"),
        b("bullet", "Pixel mascot that greets you each morning"),
        b("bullet", "Sync as the paid plan, encrypted end to end"),
        b("text", "Related: [[Noodle launch]], [[Design reading]]"),
      ], null, 6),

      note("reads", "Reading list", reading.id, [
        b("text", "Click a row's ↗ to open the book as its own page. Sort any column."),
        { ...b("table"), db: { columns: cols, rows: [
          row(ids.atomic, "Atomic Habits", "James Clear", "320", true, "2026-10-02"),
          row(ids.design, "The Design of Everyday Things", "Don Norman", "368", false, "2026-11-14"),
          row(ids.rest, "Rest", "Alex Pang", "304", false, ""),
        ] } },
        b("text", ""),
      ], null, 8),
      note("atomic", "Atomic Habits", reading.id, [
        b("quote", "You do not rise to the level of your goals. You fall to the level of your systems."),
        b("text", "Linked from [[Weekend plan]]: one chapter a weekend is a system."),
      ], ids.reads, 9),
      note("design", "The Design of Everyday Things", reading.id, [
        b("text", "Notes for [[Design reading]]."),
        b("bullet", "Affordances vs *signifiers*"),
      ], ids.reads, 10),
      note("rest", "Rest", reading.id, [b("text", "Not started yet.")], ids.reads, 11),
      note("recipes", "Recipes", personal.id, [b("page", "", { pageId: ids.ramen })], null, 12),
      note("ramen", "Quick ramen", personal.id, [
        b("numbered", "Soft-boil eggs, 6½ minutes"),
        b("numbered", "Miso + butter + a splash of soy"),
        b("numbered", "Noodles, 3 minutes. Obviously."),
      ], ids.recipes, 13),
      note("tdaily", "Daily", templates.id, [
        b("h3", "Top three"),
        b("todo", "One thing that matters today"),
        b("todo", "Something small and kind"),
        b("h3", "Notes"),
        b("text", ""),
      ], null, 20),
      note("tmeet", "Meeting", templates.id, [
        b("callout", "**{{title}}**, {{date}} at {{time}}"),
        b("h3", "Agenda"),
        b("numbered", ""),
        b("h3", "Decisions"),
        b("bullet", ""),
        b("h3", "Next steps"),
        b("todo", ""),
      ], null, 21),
      note("designread", "Design reading", reading.id, [b("text", "A note with nothing linking out, so the graph shows a quiet corner.")], null, 14),
    ],
    // Already burned, so the Burned gallery has something to open and restore.
    burned: [
      { ...note("grocery", "Old grocery list", personal.id, [
        b("todo", "Oat milk", { checked: true }),
        b("todo", "Miso paste"),
        b("todo", "Spring onions"),
        b("text", "Ramen night got moved, so this list is done."),
      ], null, 30), id: uid(), burnedAt: t - 20 * 3_600_000 },
      { ...note("tweet", "Launch post (first draft)", work.id, [
        b("h2", "Draft"),
        b("quote", "Noodle is here: notes that think in blocks."),
        b("text", "Too vague. Rewrote it in [[Noodle launch]]."),
      ], null, 50), id: uid(), burnedAt: t - 44 * 3_600_000 },
    ],
  };
}
