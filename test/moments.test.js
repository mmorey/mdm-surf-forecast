import assert from "node:assert/strict";
import { test } from "node:test";
import { moments, windAt } from "../js/moments.js";

const at = hour => `2026-12-26T${String(hour).padStart(2, "0")}:00Z`, t = hour => Date.parse(at(hour));
const station = { winds: [{ name: "Kii" }] };

test("the forecast starts after the newest buoy reading", () => {
  const all = moments({ buoy: { history: [{ time: at(9) }, { time: at(12) }] }, forecast: { hours: [{ time: at(11) }, { time: at(12) }, { time: at(13) }] } });
  assert.deepEqual(all.map(h => [h.t, h.source]), [[t(9), "measured"], [t(12), "measured"], [t(13), "forecast"]]);
  assert.deepEqual(moments({}), []);
});

test("wind is measured for the past and forecast for the future", () => {
  const data = { station, wind: { history: [{ time: at(8), speed: 5 }] }, wind_forecast: { hours: [{ time: at(8), speed: 9 }, { time: at(14), speed: 12 }] } };
  const wind = hour => { const { speed, source } = windAt(data, t(hour), t(10)); return [speed, source]; };
  assert.deepEqual(wind(9), [5, "at Kii"]);
  assert.deepEqual(wind(11), [9, "forecast"]);
  assert.deepEqual(wind(15), [12, "forecast"]);
  assert.equal(windAt({ station }, t(9), t(10)), null);
});
