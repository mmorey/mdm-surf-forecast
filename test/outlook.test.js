import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as outlook from "../js/outlook.js";
import { HORIZON_DEG, TWILIGHT_DEG, daylight, sunDays } from "../js/sun.js";

const HOUR = 36e5, ZONE = "Pacific/Honolulu", WAIMEA = [21.642, -158.066];
const NOW = Date.parse("2026-12-23T22:00Z");
const hoursOf = heights => heights.map((height, i) => ({ time: new Date(NOW + i * HOUR).toISOString(),
  swells: [].concat(height).map((h, k) => ({ kind: "main", height: h, period: 14, direction: k ? 190 : 330 })) }));
const ramp = (from, to, hours) => Array.from({ length: hours }, (_, i) => from + (to - from) * i / hours);
const eventsOf = heights => outlook.swellEvents(hoursOf(heights), NOW);
const textOf = event => outlook.describeEvent(event, NOW, ZONE).replaceAll("\u00a0", " ");

test("each rise and fall is one event", () => {
  const found = eventsOf([...ramp(2, 8, 24), ...ramp(8, 4, 22), ...ramp(4, 10, 24), ...ramp(10, 3, 48)]);
  assert.equal(found.length, 2);
  for (const [i, hour] of [24, 70].entries()) assert.ok(Math.abs(found[i].peak - NOW - hour * HOUR) <= 2 * HOUR);
  assert.deepEqual(found.map(e => Math.max(...e.curve.map(h => h.height)) === e.height), [true, true]);
  assert.equal(found[0].curve.at(-1).t, found[1].curve[0].t);
  assert.deepEqual([found[0].curve[0].t, found[1].curve.at(-1).t], [NOW, NOW + 117 * HOUR]);
  assert.equal(textOf(found[0]), "Building now, peaks tomorrow afternoon, drops to 4 ft by Friday morning.");
  assert.match(textOf(found[1]), /^Builds from Friday morning, peaks around Saturday, drops to 3 ft around Monday\.$/);
});

test("a new swell with a longer period is an event, even while the last one still fades", () => {
  const old = [...ramp(4, 10, 24), ...ramp(10, 3, 72)], fresh = [...ramp(0, 0, 54), ...ramp(0, 6, 24), ...ramp(6, 5, 18)];
  const hours = old.map((h, i) => ({ time: new Date(NOW + i * HOUR).toISOString(), swells: [{ kind: "main", height: h, period: 13, direction: 340 }, { kind: "main", height: fresh[i], period: 19, direction: 325 }] }));
  const found = outlook.swellEvents(hours, NOW);
  assert.equal(found.length, 2);
  assert.ok(Math.abs(found[0].peak - NOW - 24 * HOUR) <= 2 * HOUR);
  assert.equal(found[1].period, 19);
});

test("a peak in an hour without a swell takes the nearest one", () => {
  const hours = hoursOf([...ramp(2, 8, 24), 8, 8, 8, ...ramp(8, 2, 24)]);
  hours[25].swells = [];
  const [event] = outlook.swellEvents(hours.map((h, i) => i === 24 || i === 26 ? { ...h, swells: h.swells.map(s => ({ ...s, height: 14 })) } : h), NOW);
  assert.equal(event.peak, NOW + 25 * HOUR);
  assert.equal(event.period, 14);
});

test("small wobbles do not make events", () => {
  assert.equal(eventsOf([...ramp(2, 8, 24), ...ramp(8, 7.4, 6), ...ramp(7.4, 8.4, 6), ...ramp(8.4, 3, 24)]).length, 1);
});

test("north and south groundswell are separate events", () => {
  const north = [...ramp(3, 6, 30), ...ramp(6, 3, 30)], south = [...ramp(1, 3, 12), ...ramp(3, 1, 48)];
  assert.deepEqual(eventsOf(north.map((h, i) => [h, south[i]])).map(e => e.direction), [190, 330]);
});

test("swell that only falls, only rises or stays level", () => {
  assert.match(textOf(eventsOf(ramp(8, 3, 60))[0]), /^At its peak now, drops to 3 ft/);
  assert.match(textOf(eventsOf(ramp(3, 8, 60))[0]), /^Building now, and still building when the forecast ends\.$/);
  assert.match(textOf(eventsOf(ramp(4, 4, 60))[0]), /^Stays near this height/);
  assert.match(textOf(eventsOf(ramp(2.4, 1.6, 60))[0]), /drops slightly/);
  assert.deepEqual(eventsOf(ramp(0.5, 0.8, 60)), []);
  assert.deepEqual(eventsOf([]), []);
});

test("sunrise and sunset match the US Naval Observatory", () => {
  const { rise, set } = sunDays(NOW, NOW, WAIMEA).find(d => d.rise < NOW && d.set > NOW);
  assert.ok(Math.abs(rise - Date.parse("2026-12-23T17:07Z")) < 90e3);
  assert.ok(Math.abs(set - Date.parse("2026-12-24T03:56Z")) < 90e3);
});

test("first and last light match the US Naval Observatory's civil twilight", () => {
  for (const [date, dawn, dusk] of [["2026-12-25", "06:44", "18:21"], ["2026-06-21", "05:26", "19:43"], ["2026-03-20", "06:14", "19:06"]]) {
    const at = time => Date.parse(`${date}T${time}:00-10:00`), day = sunDays(at("12:00"), at("12:00"), WAIMEA).find(d => d.rise < at("12:00") && d.set > at("12:00"));
    assert.ok(Math.abs(day.dawn - at(dawn)) < 90e3, `${date} dawn`);
    assert.ok(Math.abs(day.dusk - at(dusk)) < 90e3, `${date} dusk`);
  }
});

test("daylight is cut to the span", () => {
  const noon = Date.parse("2026-12-25T12:00:00-10:00"), found = daylight(noon, noon + 48 * HOUR, WAIMEA);
  assert.equal(found.length, 3);
  assert.equal(found[0][0], noon);
  assert.equal(found[2][1], noon + 48 * HOUR);
  assert.deepEqual(daylight(noon + 8 * HOUR, noon + 9 * HOUR, WAIMEA), []);
});

test("method page states the outlook settings", async () => {
  const page = await readFile(new URL("../method.html", import.meta.url), "utf8");
  for (const text of [`at least ${outlook.EVENT_MIN_HEIGHT_FT} ft`, `at least ${outlook.EVENT_MIN_RISE_SHARE * 100}%`, `next ${outlook.EXACT_DAYS} days`]) assert.ok(page.includes(text), text);
});

test("method page sun example matches the code", async () => {
  const page = await readFile(new URL("../method.html", import.meta.url), "utf8");
  const { rise, set } = sunDays(NOW, NOW, WAIMEA).find(d => d.rise < NOW && d.set > NOW);
  const clock = t => new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hour: "numeric", minute: "2-digit" }).format(t).replace("\u202f", " ");
  for (const text of [`sunrise at ${clock(rise)} and sunset at ${clock(set)}`, `The result is ${clock((rise + set) / 2)}`, `${-HORIZON_DEG}° below`, `${-TWILIGHT_DEG}° below`]) assert.ok(page.includes(text), text);
});
