import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SAMOA_DAYS_AHEAD, shareFrom } from "../js/offshore.js";
import { SHORES } from "../js/shores.js";
import { swellMph } from "../js/travel.js";
import { ENERGY_PERIOD_SHARE, ENERGY_TO_AVERAGE, powerKw } from "../js/waves.js";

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
  assert.ok(page.includes(`× ${ENERGY_TO_AVERAGE} × average period`) && page.includes(`${powerKw(1, 1, ENERGY_TO_AVERAGE).toFixed(2)} × height² × average period`) && page.includes(`average period of 10 seconds carry ${powerKw(2, 10, ENERGY_TO_AVERAGE).toFixed(1)} kW/m`));
});
