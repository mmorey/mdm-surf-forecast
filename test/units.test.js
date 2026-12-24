import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { describeEvent } from "../js/outlook.js";
import * as units from "../js/units.js";

const STEP = { ft: 2, m: 0.6 };
const plain = text => text.replaceAll("\u00a0", " ");
afterEach(() => units.setMetric(false));

test("standard units are feet, miles and mph", () => {
  assert.equal(plain(units.heightText(7.94)), "7.9 ft");
  assert.equal(plain(units.heightText(-0.04)), "0.0 ft");
  assert.equal(plain(units.heightRange(20, 25)), "20 to 25 ft");
  assert.equal(plain(units.heightRange(3, 3)), "3 ft");
  assert.equal(plain(units.tideText(1.25)), "1.3 ft");
  assert.equal(plain(units.speedText(12.6)), "13 mph");
  assert.equal(units.distanceText(8), "8 miles");
  assert.equal(units.bandLabel(7, STEP), "14 ft");
});

test("metric units are meters, kilometers and km/h", () => {
  units.setMetric(true);
  assert.equal(plain(units.heightText(7.94)), "2.4 m");
  assert.equal(plain(units.heightText(-0.04)), "0.0 m");
  assert.equal(plain(units.heightRange(20, 25, "–")), "6.1–7.6 m");
  assert.equal(plain(units.roughHeight(1)), "0.3 m");
  assert.equal(plain(units.tideText(1.25)), "0.38 m");
  assert.equal(plain(units.speedText(12.6)), "20 km/h");
  assert.equal(units.distanceText(8), "13 km");
  assert.equal(units.bandLabel(7, STEP), "4.2 m");
  assert.ok(Math.abs(units.chartHeight(units.bandFeet(STEP) * 7) - 4.2) < 1e-9);
});

test("the outlook sentence follows the units", () => {
  const now = Date.parse("2026-12-24T18:00Z"), event = { builds: now, peak: now + 864e5, height: 10, drops: { t: now + 2 * 864e5, height: 5 } };
  assert.match(describeEvent(event, now, "Pacific/Honolulu"), /drops to 5\sft/);
  units.setMetric(true);
  assert.match(describeEvent(event, now, "Pacific/Honolulu"), /drops to 1\.5\sm/);
});
