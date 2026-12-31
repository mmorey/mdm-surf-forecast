import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SAMOA_DAYS_AHEAD, shareFrom } from "../js/offshore.js";
import { SHORES } from "../js/shores.js";
import { FEET } from "../js/swells.js";
import { swellMph } from "../js/travel.js";
import { powerText } from "../js/units.js";
import { ENERGY_PERIOD_SHARE, ENERGY_TO_AVERAGE, powerKw } from "../js/waves.js";

globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.location ??= { pathname: "/", search: "" };
const { COAST_POWER, colorOf } = await import("../js/bands.js");

test("the contents of the method page list every section in order", () => {
  const page = readFileSync(new URL("../method.html", import.meta.url), "utf8");
  const sections = [...page.matchAll(/<section id="([^"]+)">\s*<h2>([^<]+)<\/h2>/g)].map(m => [m[1], m[2]]);
  const listed = [...page.split('<nav class="contents"')[1].split("</nav>")[0].matchAll(/<a href="#([^"]+)">([^<]+)<\/a>/g)].map(m => [m[1], m[2]]);
  assert.equal(sections.length, page.match(/<section/g).length);
  assert.deepEqual(listed, sections);
});

test("the method page gives the corrections and limits of every shore", () => {
  const page = readFileSync(new URL("../method.html", import.meta.url), "utf8"), shores = ["north", "south", "west", "east"].map(key => SHORES[key]);
  const row = (name, cell) => assert.ok(page.includes(`<tr><td>${name}</td>${shores.map(shore => `<td>${cell(shore)}</td>`).join("")}</tr>`), name);
  const parts = ({ offshore_share: share, samoa_share }) => (Array.isArray(share) ? share.map(([, part]) => part) : [share ?? samoa_share]).map(part => Math.round(part * 100));
  assert.deepEqual(Object.keys(SHORES).sort(), shores.map(({ key }) => key).sort());
  row("Open sea at the buoy", ({ buoy: { open_sea: [from, to] } }) => `${from}° to ${to}°`);
  row("Forecast groundswell that we keep", ({ buoy: { open_sea: [from, to] } }) => `${(from + 330) % 360}° to ${(to + 30) % 360}°`);
  row("Forecast trade wind swell", ({ buoy: { lee_share } }) => lee_share ? `${shareFrom(lee_share, 60) * 100}%` : "Full height");
  row("Part of that height that we show", shore => { const all = parts(shore), [low, high] = [Math.min(...all), Math.max(...all)]; return low === high ? `${low}%` : `${low}% to ${high}%`; });
  row("Big waves are over", ({ big_wave }) => `${big_wave.feet} ft`);
  row("Big waves count from", ({ big_wave }) => `${big_wave.from} s`);
  row("The beach faces", ({ beach }) => `${beach.faces}°`);
  const lee = [150, 295, 60, 80, 90].map(direction => `<td>${Math.round(shareFrom(SHORES.south.buoy.lee_share, direction) * 100)}%</td>`).join("");
  assert.ok(page.includes(`<tr><td>Part of the height</td>${lee}</tr>`));
  assert.ok(page.includes(`${swellMph(1).toFixed(2)} mph × period`) && page.includes(`in the next ${SAMOA_DAYS_AHEAD} days`));
  assert.ok(page.includes(`× ${ENERGY_PERIOD_SHARE} × period at the peak`) && page.includes(`${powerKw(1, 1).toFixed(2)} × height² × period`) && page.includes(`2 m at 15 seconds carries ${powerKw(2, 15).toFixed(1)} kW/m`));
  assert.ok(page.includes(`${powerKw(1, 1, 1).toFixed(2)} × height² × period, with the height of the band`));
  assert.ok(page.includes(`× ${ENERGY_TO_AVERAGE} × average period`) && page.includes(`${powerKw(1, 1, ENERGY_TO_AVERAGE).toFixed(2)} × height² × average period`) && page.includes(`average period of 10 seconds carry ${powerKw(2, 10, ENERGY_TO_AVERAGE).toFixed(1)} kW/m`));
});

test("the table of wave power matches the code and the colors of the maps", () => {
  const page = readFileSync(new URL("../method.html", import.meta.url), "utf8"), table = page.match(/<table class="powers">[^]*?<\/table>/)[0];
  const periods = [...table.matchAll(/<th>(\d+) s<\/th>/g)].map(m => Number(m[1])), rows = [...table.matchAll(/<th>(\d+) ft<\/th>(.*?)<\/tr>/g)];
  assert.ok(periods.length === 6 && rows.length === 7);
  for (const [, feet, cells] of rows) for (const [i, [, color, shown]] of [...cells.matchAll(/background:(#\w+);color:#\w+">([\d,]+)</g)].entries()) {
    const kw = powerKw(feet / FEET, periods[i]);
    assert.equal(`${shown}\u00a0kW/m`, powerText(kw));
    assert.equal(color, colorOf(Math.log2(kw), COAST_POWER), `${feet} ft at ${periods[i]} s`);
  }
});

test("the report pages link to sections of the method page that exist", () => {
  const read = name => readFileSync(new URL(`../${name}`, import.meta.url), "utf8"), page = read("method.html");
  const wanted = ["index.html", "shore.html", "js/views.js", "method.html"].flatMap(name => [...read(name).matchAll(name === "method.html" ? /href="#([\w-]+)"/g : /method\.html[^"`#\s]*#([\w-]+)/g)].map(m => m[1]));
  assert.ok(wanted.length > 40);
  for (const id of wanted) assert.ok(page.includes(`id="${id}"`), id);
});

test("each \"?\" has a short explanation, and its links go to sections that exist", () => {
  const read = name => readFileSync(new URL(`../${name}`, import.meta.url), "utf8"), help = read("js/help.js"), page = read("method.html");
  const marks = ["index.html", "shore.html"].flatMap(name => [...read(name).matchAll(/class="how" href="method\.html#([\w-]+)"/g)].map(m => m[1]));
  const explained = [...help.matchAll(/^  (\w+): \(\) =>/gm)].map(m => m[1]);
  assert.deepEqual([...new Set(marks)].sort(), explained.sort());
  const links = [...help.matchAll(/more\("([\w-]+)"/g)].map(m => m[1]);
  assert.ok(links.length > 8);
  for (const id of links) assert.ok(page.includes(`id="${id}"`), id);
});
