import assert from "node:assert/strict";
import { test } from "node:test";
import { READING, RIM, placeReadings, polar } from "../js/readings.js";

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
