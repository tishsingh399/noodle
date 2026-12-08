import { test } from "node:test";
import assert from "node:assert/strict";
import { hasInline, parseInline, toggleWrap, wikiTargets } from "./inline.ts";

test("parseInline finds each style", () => {
  const kinds = (t: string) => parseInline(t).map((s) => s.kind);
  assert.deepEqual(kinds("a **b** *c* ==d== ~~e~~ `f`"), ["text", "bold", "text", "italic", "text", "mark", "text", "strike", "text", "code"]);
  assert.deepEqual(parseInline("see [docs](https://x.dev/a)"), [{ kind: "text", text: "see " }, { kind: "link", text: "docs", href: "https://x.dev/a" }]);
  assert.deepEqual(parseInline("go https://x.dev/a."), [{ kind: "text", text: "go " }, { kind: "link", text: "https://x.dev/a", href: "https://x.dev/a" }, { kind: "text", text: "." }]);
  assert.deepEqual(parseInline("[[ Ideas ]]"), [{ kind: "wiki", text: "Ideas" }]);
});

test("unsafe link schemes stay plain text", () => {
  assert.equal(hasInline("[x](javascript:alert(1))"), false);
  assert.equal(hasInline("2 * 3 * 4"), false);
});

test("toggleWrap wraps and unwraps", () => {
  const w = toggleWrap("hello world", 6, 11, "**");
  assert.deepEqual(w, { text: "hello **world**", start: 8, end: 13 });
  assert.deepEqual(toggleWrap(w.text, w.start, w.end, "**"), { text: "hello world", start: 6, end: 11 });
});

test("wikiTargets", () => assert.deepEqual(wikiTargets("a [[One]] b [[Two ]]"), ["One", "Two"]));

test("a stray [[ before a link doesn't swallow it", () => {
  assert.deepEqual(wikiTargets("type [[ then [[Weekend plan]]"), ["Weekend plan"]);
});
