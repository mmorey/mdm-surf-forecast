import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { MIN_HEIGHT_FT } from "../js/sources.js";
import * as swells from "../js/swells.js";
import { powerText } from "../js/units.js";
import { powerKw } from "../js/waves.js";

const FREQS = Array.from({ length: 30 }, (_, k) => 0.04 + 0.01 * k);
const bump = (center, height, width = 0.012) => FREQS.map(f => height * Math.exp(-(((f - center) / width) ** 2)));
const add = (a, b) => a.map((v, i) => v + b[i]);
const near = (a, b, delta = 1e-9) => assert.ok(Math.abs(a - b) <= delta, `${a} is not within ${delta} of ${b}`);
const twoPeaks = start => FREQS.map((_, k) => [2, 3, 2.8, 3.1, 2][k - start] ?? 0);

test("separate swells keep period and total energy", () => {
  const density = add(bump(0.07, 4), bump(0.2, 2));
  const found = swells.split(FREQS, density, FREQS.map(f => f < 0.13 ? 320 : 40));
  assert.deepEqual(found.map(s => (1 / s.period).toFixed(2)), ["0.07", "0.20"]);
  assert.deepEqual(found.map(s => s.kind), ["main", "chop"]);
  const widths = swells.bandWidths(FREQS);
  near(swells.combine(found.map(s => s.height)), swells.heightFt(density.reduce((total, d, k) => total + d * widths[k], 0)));
});

test("direction average crosses north", () => {
  const [found] = swells.split(FREQS, bump(0.1, 3), FREQS.map((_, k) => k % 2 ? 350 : 10));
  assert.ok(swells.angleBetween(found.direction, 0) < 5);
});

test("shallow valley merges only when directions agree", () => {
  assert.equal(swells.split(FREQS, twoPeaks(9), FREQS.map(() => 10)).length, 1);
  assert.equal(swells.split(FREQS, twoPeaks(9), FREQS.map((_, k) => k < 11 ? 10 : 100)).length, 2);
});

test("one hump is cut where the direction turns sharply", () => {
  const split = step => swells.split(FREQS, bump(0.1, 3, 0.03), FREQS.map(f => f < 0.095 ? 310 : 310 - step));
  assert.deepEqual(split(120).map(s => Math.round(s.direction)).sort(), [190, 310]);
  near(swells.combine(split(120).map(s => s.height)), swells.combine(split(0).map(s => s.height)));
  assert.equal(split(50).length, 1);
});

const mixOfDirections = parts => {
  const moment = (trig, times, shrink) => FREQS.map(() => parts.reduce((total, [share, degrees]) => total + share * shrink * trig(times * degrees * Math.PI / 180), 0));
  return [moment(Math.cos, 1, 0.97), moment(Math.sin, 1, 0.97), moment(Math.cos, 2, 0.97 ** 4), moment(Math.sin, 2, 0.97 ** 4)];
};
const MIXED_DIRS = FREQS.map(() => 250);

test("two directions at one period become two swells", () => {
  const density = bump(0.07, 4), [one] = swells.split(FREQS, density, MIXED_DIRS);
  const both = swells.split(FREQS, density, MIXED_DIRS, mixOfDirections([[0.6, 310], [0.4, 180]]));
  assert.deepEqual(both.map(s => s.direction), [310, 180]);
  near(both[0].height, one.height * Math.sqrt(0.6), 0.01);
  near(swells.combine(both.map(s => s.height)), one.height);
});

test("one direction stays one swell", () => {
  for (const mix of [[[1, 250]], [[0.98, 310], [0.02, 180]]])
    assert.equal(swells.split(FREQS, bump(0.07, 4), MIXED_DIRS, mixOfDirections(mix)).length, 1);
});

test("different kinds never merge", () => {
  for (const [start, kinds] of [[5, ["main", "wind"]], [11, ["chop", "wind"]]])
    assert.deepEqual(swells.split(FREQS, twoPeaks(start), FREQS.map(() => 10)).map(s => s.kind).sort(), kinds);
});

test("long period height ignores short waves", () => {
  const swell = bump(0.07, 4, 0.008);
  near(swells.longPeriodHeight(FREQS, add(swell, bump(0.2, 2, 0.008))), swells.longPeriodHeight(FREQS, swell), 5e-4);
});

test("energy matches a published reading", () => {
  // Surfline listed 263.8 kJ for 4.2 ft at 1/0.110 Hz on 2026-12-22.
  near(swells.energyKj(4.2, 1 / 0.110), 263.8, 7);
});

test("the swell with the most power comes first, also when one with a longer period holds more energy in each wave", () => {
  const tall = { height: 6, period: 10, kind: "main" }, long = { height: 4, period: 18, kind: "main" };
  assert.ok(swells.energyKj(long.height, long.period) > swells.energyKj(tall.height, tall.period));
  assert.deepEqual(swells.rank([long, tall]), [tall, long]);
  assert.equal(swells.strongestMain([long, tall]), tall);
});

test("strongest main skips shorter swells", () => {
  const wind = { height: 9, period: 9, kind: "wind" }, small = { height: 2, period: 11, kind: "main" }, big = { height: 2, period: 18, kind: "main" };
  assert.equal(swells.strongestMain([wind, small, big]), big);
  assert.equal(swells.strongestMain([wind]), null);
});

test("bands add up to the height of all waves", () => {
  const density = add(bump(0.07, 4), bump(0.2, 2)), widths = swells.bandWidths(FREQS);
  const bands = swells.bandDetails(FREQS, density, FREQS.map(() => 320));
  near(swells.combine(bands.map(b => b.height)), swells.heightFt(density.reduce((total, d, k) => total + d * widths[k], 0)));
  assert.equal(bands[3].direction, 320);
  const [found] = swells.split(FREQS, density, FREQS.map(() => 320));
  near(bands.slice(found.lo, found.hi).reduce((total, b) => total + swells.shareOf(b, found, bands), 0), 1);
});

test("flat sea has no swells", () => {
  assert.deepEqual(swells.split(FREQS, FREQS.map(() => 0), FREQS.map(() => null)), []);
});

test("method page states the settings in use", async () => {
  const page = await readFile(new URL("../method.html", import.meta.url), "utf8");
  for (const text of [`${swells.MERGE_VALLEY_RATIO * 100}% or more`, `within ${swells.MERGE_ANGLE_DEG}°`, `${swells.TURN_ANGLE_DEG}° or more`, `at least ${swells.TURN_MIN_HEIGHT_FT} ft`, `below ${swells.AGREEMENT_BELOW}`, `at least ${swells.FIT_MIN_HEIGHT_FT} ft`, `${swells.MAIN_FROM_S} seconds or longer`,
    `under ${swells.CHOP_BELOW_S} seconds`, `smaller than ${MIN_HEIGHT_FT} ft`]) assert.ok(page.includes(text), text);
});

test("narrow bands are averaged without losing energy or direction", () => {
  const freqs = Array.from({ length: 100 }, (_, k) => 0.025 + 0.005 * k), directions = freqs.map((_, k) => k % 2 ? 350 : 10);
  const density = freqs.map(f => 3 * Math.exp(-(((f - 0.17) / 0.03) ** 2)));
  const standard = swells.toStandardBands({ freqs, density, directions });
  const height = s => swells.heightFt(s.density.reduce((total, d, k) => total + d * swells.bandWidths(s.freqs)[k], 0));
  assert.equal(standard.freqs.length, 64);
  near(height(standard), height({ freqs, density }), 0.02);
  assert.ok(swells.angleBetween(standard.directions[21], 0) < 6);
});

test("method page example matches the code", async () => {
  const page = await readFile(new URL("../method.html", import.meta.url), "utf8");
  const { freqs, density, directions } = JSON.parse(await readFile(new URL("fixtures/waimea-2026-12-23T23.json", import.meta.url), "utf8"));
  const found = swells.split(freqs, density, directions);
  for (const swell of found.filter(s => s.kind !== "chop")) {
    const cells = [`${swell.height.toFixed(1)} ft`, `${swell.period.toFixed(0)} s`, `${swell.direction.toFixed(0)}°`, powerText(powerKw(swell.height / swells.FEET, swell.period), 1).replace("\u00a0", " ")];
    assert.match(page.replaceAll("&nbsp;", " "), new RegExp(cells.join(".*")));
  }
  const chop = swells.combine(found.filter(s => s.kind === "chop").map(s => s.height));
  assert.ok(page.includes(`<td>Chop</td><td>${chop.toFixed(1)} ft</td>`));
  assert.ok(page.includes(`<strong>${swells.combine(found.map(s => s.height)).toFixed(1)} ft</strong>`));
});
