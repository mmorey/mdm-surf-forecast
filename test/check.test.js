import assert from "node:assert/strict";
import { test } from "node:test";
import { checkRows, lastDay } from "../js/check.js";

const HOUR = 36e5, NOW = Date.parse("2026-12-24T20:20Z");
const every = (hours, height) => Array.from({ length: hours + 1 }, (_, i) => ({ time: new Date(NOW - i * HOUR).toISOString().slice(0, 14) + "00Z", height: typeof height === "function" ? height(i) : height })).reverse();

test("each old forecast is averaged over the last 24 hours only", () => {
  const measured = every(121, 6);
  const runs = [{ days: 1, hours: every(26, 7) }, { days: 3, hours: every(76, i => i < 30 ? 4 : 50) }, { days: 5, hours: every(124, i => i % 2 ? 5 : 7) }];
  const rows = checkRows({ measured, runs }, NOW);
  assert.equal(rows.length, 121);
  assert.equal(rows[0].before1, null);
  assert.equal(rows.at(-1).time, "2026-12-24T20:00:00.000Z");
  assert.deepEqual(lastDay(rows), { measured: 6, before1: 7, before3: 4, before5: 6 });
});

test("a buoy with no recent readings has nothing to compare", () => {
  const rows = checkRows({ measured: [], runs: [1, 3, 5].map(days => ({ days, hours: every(24 * days, 5) })) }, NOW);
  assert.equal(lastDay(rows), null);
});
