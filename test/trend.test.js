import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pastDay, powerTrend as trendOf, TREND_HOURS, TREND_LEAST_KW, TREND_MEAN_HOURS, TREND_SHARE } from "../js/trend.js";

const HOUR = 36e5, powerTrend = rows => trendOf(pastDay(rows));
/** One reading every half hour, on straight lines between [hour, power]. */
const readings = (...points) => Array.from({ length: points.at(-1)[0] * 2 + 1 }, (_, i) => {
  const hour = i / 2, n = Math.max(1, points.findIndex(([h]) => h >= hour)), [[h0, p0], [h1, p1]] = [points[n - 1], points[n]];
  return { t: hour * HOUR, power: p0 + (p1 - p0) * (hour - h0) / (h1 - h0) };
});

test("a swell that built and faded in the past day is down from its high, also when yesterday was the same", () => {
  const { up, from, t } = powerTrend(readings([0, 40], [26, 40], [30, 76], [38, 76], [48, 40]));
  assert.equal(up, false);
  assert.ok(from > 74 && from <= 76 && t / HOUR >= 32 && t / HOUR <= 39);
});

test("a swell that builds is up from its last low", () => {
  const { up, from, t } = powerTrend(readings([0, 50], [30, 16], [36, 16], [48, 70]));
  assert.ok(up && from < 18 && t / HOUR >= 32 && t / HOUR <= 37);
});

test("small changes, small waves and one wrong reading are steady", () => {
  assert.equal(powerTrend(readings([0, 40], [30, 34], [48, 40])), null);
  assert.equal(powerTrend(readings([0, 3], [40, 3], [48, 1.5])), null);
  const rows = readings([0, 40], [48, 40]);
  rows[90].power = 70;
  assert.equal(powerTrend(rows), null);
});

test("no readings and a single reading have no trend", () => {
  assert.equal(powerTrend([]), null);
  assert.equal(powerTrend([{ t: 0, power: 5 }]), null);
});

test("the method page names the settings of the trend", () => {
  const page = readFileSync(new URL("../method.html", import.meta.url), "utf8");
  for (const text of [`in the past ${TREND_HOURS} hours`, `average of the last ${TREND_MEAN_HOURS} hours`, `at least ${TREND_SHARE * 100}% of the larger value, and by ${TREND_LEAST_KW} kW/m`]) assert.ok(page.includes(text), text);
});
