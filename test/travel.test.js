import assert from "node:assert/strict";
import { test } from "node:test";
import { bearing, bestAimed, crossesLand, milesBetween, placeAlong, swellMph, travelMs } from "../js/travel.js";

const OAHU = [202.03, 21.47], STORM = [161, 43];
const near = (value, expected, within) => assert.ok(Math.abs(value - expected) <= within, `${value} is not within ${within} of ${expected}`);

test("distance and direction follow the shortest way", () => {
  near(milesBetween([0, 0], [90, 0]), 6218, 1);
  near(milesBetween(STORM, OAHU), milesBetween(OAHU, STORM), 1e-6);
  near(bearing([200, 0], [210, 0]), 90, 1e-9);
  near(bearing([200, 10], [200, 0]), 180, 1e-9);
  const [lon, lat] = placeAlong(STORM, OAHU, 0.5);
  near(milesBetween(STORM, [lon, lat]), milesBetween([lon, lat], OAHU), 1e-6);
});

test("longer periods arrive first", () => {
  near(swellMph(15), 26.2, 0.05);
  near(travelMs(1000, 15) / 36e5, 38.2, 0.1);
  near(travelMs(1000, 12) / travelMs(1000, 18), 1.5, 1e-9);
});

test("a path over a wide coast crosses land, and one over open water does not", () => {
  const lats = Array.from({ length: 41 }, (_, i) => i), lons = Array.from({ length: 61 }, (_, i) => 150 + i);
  const water = (isLand) => ({ lats, lons, heights: lats.flatMap(lat => lons.map(lon => isLand(lon, lat) ? NaN : 2)) });
  assert.equal(crossesLand(water(() => false), [155, 20], [205, 20]), false);
  assert.equal(crossesLand(water(lon => lon >= 175 && lon <= 180), [155, 20], [205, 20]), true);
});

test("the best aimed waves around a storm count, and low waves do not", () => {
  const lats = [-4, 0, 4], lons = [176, 180, 184], size = lats.length * lons.length;
  const heights = Array(size).fill(10), directions = Array(size).fill(90), periods = Array(size).fill(14);
  const target = [210, 0], at = (lon, lat) => lats.indexOf(lat) * lons.length + lons.indexOf(lon);
  const best = () => bestAimed({ lats, lons, heights }, { lats, lons, directions, periods }, 0, [179, 0], target);
  near(best().gap, 180, 10);
  directions[at(180, 0)] = 260;
  near(best().gap, 10, 1e-6);
  directions[at(176, 0)] = 270;
  heights[at(176, 0)] = 3;
  near(best().gap, 10, 1e-6);
  assert.equal(best().period, 14);
});
