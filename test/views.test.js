import assert from "node:assert/strict";
import { test } from "node:test";
import { windUrl } from "../js/origins.js";
import { readWindMap } from "../js/sources.js";

globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.location ??= { pathname: "/", search: "" };
const { layerAt, valuesAt } = await import("../js/views.js");

const HOUR = 3600e3, start = Date.UTC(2026, 11, 30), axes = { latitude: [21, 22], longitude: [-158, -157] };
const grid = (hours, value) => ({ ...axes, time: hours.map(h => (start + h * HOUR) / 1000), values: hours.flatMap(() => [value, value, value, value]) });
const windMap = (hours, east, north) => readWindMap({ Uwind: grid(hours, east), Vwind: grid(hours, north) }, start);
const oahu = windMap([0, 3, 6], -10, 0), hawaii = windMap([0, 3, 6, 9, 12], 0, -5);
const waves = { times: [start], lats: axes.latitude, lons: axes.longitude, heights: [2, 2, 2, 2], directions: [315, 315, 315, 315], periods: [14, 14, 14, 14] };

test("reads the speed of the wind and where it comes from", () => {
  assert.equal(Math.round(oahu.speeds[0]), 22);
  assert.equal(oahu.directions[0], 90);
  assert.equal(hawaii.directions[0], 0);
  assert.throws(() => readWindMap({ Uwind: grid([0], 1), Vwind: grid([0], 1) }, start + HOUR));
});

test("asks both wind models for steps of 3 hours", () => {
  assert.match(windUrl("oahu", start), /wrf_oa\.dods\?Uwind\[.*:3:\(last\)\].*,Vwind\[/);
  assert.match(windUrl("hawaii", start), /wrf_hi\.dods/);
});

test("uses the wind of Oahu until it ends, then the one for all islands", () => {
  const at = hours => layerAt("wind", { wind_map: { oahu, hawaii } }, start + hours * HOUR);
  assert.equal(at(3).grid, oahu);
  assert.equal(at(12).grid, hawaii);
  assert.equal(at(12).step, 4);
  assert.equal(at(40).step, null);
  assert.equal(layerAt("wind", { wind_map: { hawaii } }, start).grid, hawaii);
  assert.deepEqual(layerAt("wind", {}, start), { grid: null, step: null });
});

test("gives the waves and the wind where the reader taps", () => {
  const rows = Object.fromEntries(valuesAt({ waves, wind_map: { oahu } }, start, -157.5, 21.5));
  assert.deepEqual(Object.keys(rows), ["Height", "Period", "Waves from", "Wind", "Wind from"]);
  assert.match(rows.Height, /^6\.6\sft$/);
  assert.match(rows["Waves from"], /^NW/);
  const wave_power = { ...waves, powers: [26.4, 26.4, 26.4, 26.4] };
  const withPower = valuesAt({ waves, wave_power, wind_map: { oahu } }, start, -157.5, 21.5);
  assert.deepEqual(withPower.map(([name]) => name), ["Height", "Period", "Power", "Waves from", "Wind", "Wind from"]);
  assert.match(withPower[2][1], /^26\skW\/m$/);
  const land = { ...waves, heights: [-1, -1, -1, -1].map(() => NaN) };
  assert.deepEqual(valuesAt({ waves: land, wind_map: { oahu } }, start, -157.5, 21.5).map(([name]) => name), ["Wind", "Wind from"]);
  assert.deepEqual(valuesAt({}, start, -157.5, 21.5), [["No data", "for this time"]]);
});
