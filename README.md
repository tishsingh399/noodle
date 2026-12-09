<p align="center"><img src="public/noodle-logo.svg" alt="Noodle" width="480"></p>

# Noodle

A quiet notes app for people who think in blocks. Pages inside pages, tables with real columns, and a slash menu for everything. No account, no server: your notes stay in your browser.

**[Try it in your browser →](https://tishsingh399.github.io/noodle/)** · **[See the live demo →](https://tishsingh399.github.io/noodle/?demo)** · **[About Noodle →](https://tishsingh399.github.io/noodle-site/)** Nothing to install, and your notes stay on your device. The demo keeps its sample notes separate from yours.

## What it does

- **Type `/` for anything**: three heading sizes, to-dos, bulleted and numbered lists, quotes, callouts, code, dividers, sub-pages and tables. Start typing to filter.
- **Markdown as you type**: `#` `##` `###` headings, `[]` to-do, `-` bullet, `1.` numbered, `>` quote, `---` divider, ` ``` ` code.
- **Style words**: `⌘B` bold, `⌘I` italic, `⌘E` code, `⌘⇧H` highlight, `⌘⇧X` strikethrough. Paste a link over selected words to link them.
- **`[[Links]]` between notes**: click one to open (or create) that note; each note lists what links to it.
- **Your notes are portable**: export everything as Markdown (opens as an Obsidian vault), or import Markdown files and folders from Obsidian or Notion.
- **Works offline** and installs as an app from your browser.
- **`⌘K` finds anything**: jump to any note by title or text, or run a command (new note, graph, import, export, back up).
- **Graph view**: every note as a dot, grouped by folder; solid lines for pages inside pages, dashed for `[[links]]`. Lists notes nothing links to and links that point nowhere.
- **Daily notes and templates**: `⌥D` opens today's note. Any note in a **Templates** folder is a template: start a note from it or insert it with `⌘K`; `{{date}}`, `{{time}}` and `{{title}}` fill themselves in. A template named "Daily" shapes every daily note.
- **Import from Notion** straight from its export `.zip` (Markdown & CSV), or an **Obsidian vault** folder.
- **Draw in your notes, or on a picture**: type `/draw` (or `/image`) for a sketch area with a pen, felt-tip, highlighter and eraser in five colours. Add, paste or drop an image to mark it up; pictures are shrunk to fit browser storage. Works with a mouse, finger or stylus; `⌘Z` undoes a stroke. Drawings export to Markdown as SVG.
- **Pages inside pages**, with breadcrumbs however deep you go.
- **Tables** with text, number, checkbox and date columns. Sort any column, and open any row as its own page (`⌘↵`).
- **Folders and search** across every note (`⌘K`).
- **Your layout**: drag the edge of the sidebar or note list to resize it (or focus the edge and use ← →; double-click resets). Hide either panel, or press `⌘\` for focus mode. Noodle remembers it.
- **Arrange your folders**: drag a folder to reorder it, or focus it and press `⌥↑` / `⌥↓`.
- **Keyboard first**: `⌥N` new note, `⌘⇧↑` / `⌘⇧↓` move a block.

## Privacy

Noodle has no backend. Notes are saved in your browser's `localStorage` on your own device. Nothing is sent anywhere. That also means notes don't sync between browsers or devices, and clearing site data deletes them. Use **Back up notes** (bottom of the sidebar) to download everything as a file, and **Restore from backup** to load it in any browser.

## Run it

Needs Node.js 20 or newer.

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # unit tests for the block logic
```

To run it as a local app, build once and serve it:

```bash
npm run build
npm start -- -p 4117
```

Notes are tied to the address you open, so keep using the same host and port.

## Built on Clementine

Noodle is the first app built on [Clementine](https://github.com/tishsingh399/clementine-ds), my open-source design system. Its colours, light and dark themes, buttons, search, alerts and theme switch all come from Clementine, using Noodle's own brand (lime and warm grey):

- [`@clementine-ds/tokens`](https://www.npmjs.com/package/@clementine-ds/tokens): design tokens as CSS variables, one file per brand
- [`@clementine-ds/elements`](https://www.npmjs.com/package/@clementine-ds/elements): accessible web components (Lit), usable in any framework
- [`@clementine-ds/react`](https://www.npmjs.com/package/@clementine-ds/react): React wrappers for those components

Also built with Next.js, React and Tailwind CSS. Type is Geist.

## Licence

MIT © 2026 Tina Singh
