import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SHORES } from "../js/shores.js";

const page = name => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const links = html => [...html.matchAll(/<a href="shore\.html\?shore=(\w+)">(\w+)<\/a>/g)].map(([, key, facing]) => [key, facing]);

test("both pages link to every shore", () => {
  const shores = Object.values(SHORES).map(({ key, facing }) => [key, facing]);
  for (const name of ["index.html", "shore.html"]) assert.deepEqual(links(/<nav.*?<\/nav>/s.exec(page(name))[0]), shores);
});

test("the title in the shore page has the name of every shore", () => {
  const names = new Function(`return ${/const names = (\{.*?\});/.exec(page("shore.html"))[1]}`)();
  assert.deepEqual(names, Object.fromEntries(Object.values(SHORES).map(({ key, name }) => [key, name])));
});
