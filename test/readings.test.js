import assert from "node:assert/strict";
import { test } from "node:test";
import { READING, RIM, lineDistances, placeReadings, polar, reachOf } from "../js/readings.js";

const wedge = (direction, to) => ({ direction, from: 0, to });
const apart = spots => spots.every((a, i) => spots.every((b, j) => i === j || Math.abs(a.x - b.x) >= 2 * READING.halfWidth || Math.abs(a.y - b.y) >= 2 * READING.halfHeight));
const clear = (spots, marks) => spots.every(s => marks.every(m => {
  for (let reach = 4; reach < m.to; reach += 2) {
    const [x, y] = polar(m.direction, reach);
    if (Math.abs(x - s.x) < READING.halfWidth && Math.abs(y - s.y) < READING.halfHeight) return false;
  }
  return true;
}));

test("each reading has its own spot, clear of the wedges", () => {
  for (const marks of [[wedge(333, 99), wedge(18, 48)], [wedge(146, 99), wedge(161, 57), wedge(157, 57)], [wedge(357, 99), wedge(14, 51), wedge(32, 48)], [wedge(302, 99), wedge(196, 48)]]) {
    const spots = placeReadings(marks, []);
    assert.ok(spots.length === marks.length && spots.every(Boolean));
    assert.ok(apart(spots) && clear(spots, marks), JSON.stringify(spots));
  }
});

test("five swells in one group still have a reading each", () => {
  for (let start = 0; start < 360; start += 15) for (const step of [5, 12, 30]) {
    const marks = [99, 80, 65, 50, 48].map((to, i) => wedge((start + i * step) % 360, to)), spots = placeReadings(marks, []);
    assert.ok(spots.length === 5 && spots.every(Boolean), `${start}, ${step}`);
    assert.ok(apart(spots) && clear(spots, marks), `${start}, ${step}`);
  }
});

test("a reading stays on its own side of the next wedge", () => {
  const [first, second] = placeReadings([wedge(340, 99), wedge(20, 99)], []);
  assert.ok(first.x < 0 && second.x > 0);
});

test("a compass without marks has no readings", () => assert.deepEqual(placeReadings([], []), []));

test("the readings stay inside the rim", () => {
  for (const { x, y } of placeReadings([wedge(90, 99), { direction: 95, from: RIM - 20, to: RIM - 20 }], [])) assert.ok(Math.hypot(x, y) < RIM);
});

test("a swell with more energy starts farther out, inside the rim", () => {
  assert.ok(reachOf(0.05) < reachOf(0.5) && reachOf(0.5) < reachOf(1) && reachOf(1) < RIM);
});

test("the lines of a swell move in without a jump, and a longer period has wider gaps", () => {
  const start = lineDistances(14, 100, 0), end = lineDistances(14, 100, 1);
  assert.equal(end[0], 0);
  assert.deepEqual(end.slice(1), start.slice(0, -1));
  assert.ok(start.at(-1) >= 100);
  assert.ok(lineDistances(14, 100, 0)[0] > lineDistances(8, 100, 0)[0]);
});

test("the strongest swells keep their readings near them when many swells come from one side", () => {
  const island = [[-8, -4, 24, 20], [14, 8, 20, 14]], directions = [26, 5, 56, 5, 25], energies = [243, 240, 228, 169, 139];
  const marks = directions.map((direction, i) => wedge(direction, reachOf(energies[i] / energies[0]))), spots = placeReadings(marks, island);
  assert.ok(apart(spots));
  for (const i of [0, 1]) {
    const [x, y] = polar(directions[i], marks[i].to);
    assert.ok(Math.hypot(spots[i].x - x, spots[i].y - y) < 60, `${i}`);
  }
});
