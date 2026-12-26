import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../", import.meta.url), worker = readFileSync(new URL("sw.js", root), "utf8");
const { FILES, PHOTOS } = new Function(`${worker.slice(worker.indexOf("const FILES"), worker.indexOf("const COPY"))} return { FILES, PHOTOS };`)();
const list = folder => readdirSync(new URL(folder, root)).map(name => `${folder}${name}`);

test("the copy for use without a connection has every file of the site", () => {
  const files = [...list("./").map(name => name.slice(2)).filter(name => /\.(html|css|webmanifest)$/.test(name)), ...list("js/"), ...list("icons/")];
  assert.deepEqual([...FILES].sort(), files.sort());
});

test("the photo sizes in the copy match the photos", () => {
  const photos = list("photos/").filter(name => !/install-|share/.test(name));
  assert.deepEqual(PHOTOS, Object.fromEntries(photos.map(name => [name, statSync(new URL(name, root)).size])));
});
