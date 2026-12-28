import test from "node:test";
import assert from "node:assert/strict";
import { centersIn, isobars } from "../js/storms.js";

const axis = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const field = (lats, lons, at) => ({ lats, lons, pressures: lats.flatMap(lat => lons.map(lon => at(lon, lat))) });
const everywhere = () => true;

test("a pressure line runs where the pressure is exactly its value", () => {
  const pieces = isobars(field([0, 1], [0, 1, 2], lon => 1001 + 2 * lon), 0, 4);
  assert.deepEqual(pieces, [[1.5, 0, 1.5, 1]]);
});

test("a line around a round low is closed", () => {
  const low = field(axis(0, 10), axis(0, 10), (lon, lat) => 970.5 + (lon - 5) ** 2 + (lat - 5) ** 2), ends = new Map();
  for (const [a, b, c, d] of isobars(low, 0, 8).filter(([a, b]) => Math.hypot(a - 5, b - 5) < 3)) for (const end of [[a, b], [c, d]]) {
    const key = end.map(v => v.toFixed(6)).join();
    ends.set(key, (ends.get(key) ?? 0) + 1);
  }
  assert.ok(ends.size > 8);
  assert.ok([...ends.values()].every(count => count === 2));
});

test("the centers are the deepest lows and the strongest high in the area", () => {
  const dip = (lon, lat, x, y, depth) => depth * Math.exp(-((lon - x) ** 2 + (lat - y) ** 2) / 20);
  const map = field(axis(0, 40), axis(0, 60), (lon, lat) => 1012 - dip(lon, lat, 10, 20, 44) - dip(lon, lat, 35, 20, 30) + dip(lon, lat, 52, 10, 20) - dip(lon, lat, 35, 39, 60));
  const found = centersIn(map, 0, [0, 0, 60, 30], everywhere).map(({ kind, lon, lat }) => [kind, lon, lat]);
  assert.deepEqual(found, [["low", 10, 20], ["low", 35, 20], ["high", 52, 10]]);
  assert.equal(centersIn(map, 0, [0, 0, 60, 30], ({ lon }) => lon > 20).filter(c => c.kind === "low").length, 1, "land is left out");
});
