import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("the contents of the method page list every section in order", () => {
  const page = readFileSync(new URL("../method.html", import.meta.url), "utf8");
  const sections = [...page.matchAll(/<section id="([^"]+)">\s*<h2>([^<]+)<\/h2>/g)].map(m => [m[1], m[2]]);
  const listed = [...page.split('<nav class="contents"')[1].split("</nav>")[0].matchAll(/<a href="#([^"]+)">([^<]+)<\/a>/g)].map(m => [m[1], m[2]]);
  assert.equal(sections.length, page.match(/<section/g).length);
  assert.deepEqual(listed, sections);
});
