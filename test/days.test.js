import assert from "node:assert/strict";
import test from "node:test";
import { dayParts, midnight, rainText, skyName, surfAt } from "../js/days.js";

const at = text => Date.parse(`${text}:00-10:00`);
const period = (day, half, low) => ({ day, half, low, high: low + 2 });

test("a surf period covers its own half of the day in Hawaii", () => {
  const surf = { issued: "2026-12-25T13:25Z", periods: [period("Today", "AM", 1), period("Today", "PM", 2), period("Saturday", "AM", 3), period("Saturday", "PM", 4)] };
  assert.equal(surfAt(surf, at("2026-12-25T07:00")).low, 1);
  assert.equal(surfAt(surf, at("2026-12-25T12:00")).low, 2);
  assert.equal(surfAt(surf, at("2026-12-26T07:00")).low, 3);
  assert.equal(surfAt(surf, at("2026-12-26T17:00")).low, 4);
  assert.equal(surfAt(surf, at("2026-12-27T07:00")), null);
});

test("the numbers for tonight do not count for the next morning", () => {
  const surf = { issued: "2026-12-26T01:25Z", periods: [period("Tonight", "PM", 1), period("Tonight", "AM", 2), period("Saturday", "AM", 3), period("Saturday", "PM", 4)] };
  assert.equal(surfAt(surf, at("2026-12-25T20:00")).low, 1);
  assert.equal(surfAt(surf, at("2026-12-26T02:00")).low, 2);
  assert.equal(surfAt(surf, at("2026-12-26T07:00")).low, 3);
});

test("the schedule leaves out parts that are over and starts tomorrow in the evening", () => {
  const start = midnight(at("2026-12-25T10:00"));
  const hours = Array.from({ length: 60 }, (_, i) => ({ time: new Date(start + i * 36e5).toISOString(), swells: [{ kind: "main", height: i }, { kind: "chop", height: 99 }] }));
  const names = now => dayParts(hours, now).map(d => d.parts.map(p => p.name));
  assert.deepEqual(names(at("2026-12-25T11:59")), [["Morning", "Afternoon", "Evening"], ["Morning", "Afternoon", "Evening"], ["Morning"]]);
  assert.deepEqual(names(at("2026-12-25T12:00")), [["Afternoon", "Evening"], ["Morning", "Afternoon", "Evening"], ["Morning"]]);
  assert.deepEqual(names(at("2026-12-25T20:00")), [["Morning", "Afternoon", "Evening"], ["Morning"]]);
  assert.equal(dayParts(hours, at("2026-12-25T10:00"))[0].biggest, 17);
});

test("the sky and the chance of rain read as words", () => {
  assert.deepEqual([0, 25, 26, 50, 69, 87, 100].map(skyName), ["Sunny", "Sunny", "Mostly sunny", "Mostly sunny", "Partly sunny", "Mostly cloudy", "Cloudy"]);
  assert.deepEqual([3, 5, 18, 50].map(chance => rainText(chance).replaceAll("\u00a0", " ")), ["rain under 5%", "rain 5%", "rain 20%", "rain 50%"]);
});
