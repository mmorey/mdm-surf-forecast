import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { describeEvent } from "../js/outlook.js";
import * as units from "../js/units.js";

const STEP = { ft: 2, m: 0.6 };
const plain = text => text.replaceAll("\u00a0", " ");
afterEach(() => units.setMetric(false));

test("weak swells show one decimal of their power, and strong ones none", () => {
  assert.deepEqual([40.4, 9.96, 4.84, 1, 0.84, 0.05, 0.02].map(kw => plain(units.powerText(kw, 1))), ["40 kW/m", "10 kW/m", "4.8 kW/m", "1 kW/m", "0.8 kW/m", "0.1 kW/m", "<0.1 kW/m"]);
  assert.equal(plain(units.powerText(4.84)), "5 kW/m");
});

test("standard units are feet, miles and mph", () => {
  assert.equal(plain(units.heightText(7.94)), "7.9 ft");
  assert.equal(plain(units.heightText(-0.04)), "0.0 ft");
  assert.equal(plain(units.heightRange(20, 25)), "20 to 25 ft");
  assert.equal(plain(units.heightRange(3, 3)), "3 ft");
  assert.equal(plain(units.tideText(1.25)), "1.3 ft");
  assert.equal(plain(units.speedText(12.6)), "13 mph");
  assert.equal(units.distanceText(8), "8 miles");
  assert.equal(units.distanceText(2800), "2,800 miles");
  assert.equal(plain(units.temperatureText(24.45)), "76 °F");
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
  assert.equal(plain(units.temperatureText(24.45)), "24.4 °C");
  assert.equal(plain(units.temperatureText(24.45, 0)), "24 °C");
  assert.equal(units.bandLabel(7, STEP), "4.2 m");
  assert.ok(Math.abs(units.chartHeight(units.bandFeet(STEP) * 7) - 4.2) < 1e-9);
});

test("a height gap matches the heights that the reader sees", () => {
  assert.equal(plain(units.heightGap(9.44, 7.96)), "1.4 ft too low");
  assert.equal(plain(units.heightGap(2, 3.5)), "1.5 ft too high");
  assert.equal(units.heightGap(5.01, 5.04), "the same");
  units.setMetric(true);
  assert.equal(plain(units.heightGap(9.84, 6.56)), "1.0 m too low");
});

test("the outlook sentence follows the units", () => {
  const now = Date.parse("2026-12-24T18:00Z"), event = { builds: now, peak: now + 864e5, height: 10, drops: { t: now + 2 * 864e5, height: 5 } };
  assert.match(describeEvent(event, now, "Pacific/Honolulu"), /drops to 5\sft/);
  units.setMetric(true);
  assert.match(describeEvent(event, now, "Pacific/Honolulu"), /drops to 1\.5\sm/);
});
