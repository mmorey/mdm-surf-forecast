import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { AVERAGE_HOURS, MAX_MISS_DEG, MIN_OFFSHORE_FT, NEW_BELOW_SHARE, NEW_FROM_FT, NEW_FROM_S, OFFSHORE_BUOYS, isNew, swellsOnTheirWay } from "../js/offshore.js";
import { parseSpectra } from "../js/parse.js";
import { SHORES } from "../js/shores.js";
import { loadOffshore } from "../js/sources.js";
import { milesBetween } from "../js/travel.js";

const HOUR = 36e5, NOW = Date.UTC(2026, 11, 27, 22, 20), WAIMEA = SHORES.north.buoy.at, FROM = OFFSHORE_BUOYS[0].at;
const FREQS = Array.from({ length: 30 }, (_, k) => 0.035 + 0.005 * k);
const bump = (center, size) => FREQS.map(f => size * Math.exp(-(((f - center) / 0.006) ** 2)));
const record = (hoursAgo, swells) => ({ t: NOW - hoursAgo * HOUR, freqs: FREQS,
  density: FREQS.map((_, k) => swells.reduce((total, s) => total + bump(s.freq, s.size)[k], 0)),
  directions: FREQS.map(f => swells.reduce((a, b) => Math.abs(a.freq - f) < Math.abs(b.freq - f) ? a : b).from) });
const LONG = { freq: 0.05, size: 8, from: 325 }, SHORT = { freq: 0.08, size: 30, from: 340 };

test("reads the spectra of an NDBC buoy", () => {
  const records = parseSpectra({
    density: "#YY  MM DD hh mm Sep_Freq  < spec_1 (freq_1) ... >\n2026 12 27 22 20 0.125 0.000 (0.033) 2.060 (0.038)\n2026 12 27 21 50 0.125 1.000 (0.033) 3.000 (0.038)\n2026 12 27 21 20 0.125 1.000 (0.033) 3.000 (0.038)\n",
    directions: "#YY  MM DD hh mm alpha1_1 (freq_1) ... >\n2026 12 27 22 20 999.0 (0.033) 356.0 (0.038)\n2026 12 27 21 50 12.0 (0.033) 348.0 (0.038)\n" });
  assert.deepEqual(records, [
    { t: NOW - HOUR / 2, freqs: [0.033, 0.038], density: [1, 3], directions: [12, 348] },
    { t: NOW, freqs: [0.033, 0.038], density: [0, 2.06], directions: [null, 356] }]);
  assert.throws(() => parseSpectra({ density: "", directions: "" }));
});

test("gives the time when each groundswell reaches Oahu, longest period first", () => {
  const { time, miles, swells } = swellsOnTheirWay([record(1, [LONG, SHORT]), record(0, [LONG, SHORT])], FROM, WAIMEA);
  assert.equal(time, NOW);
  assert.equal(Math.round(miles), Math.round(milesBetween(FROM, WAIMEA)));
  assert.deepEqual(swells.map(s => Math.round(s.period)), [20, 13]);
  const hours = swells.map(s => (s.arrives - NOW) / HOUR);
  assert.ok(hours[0] > 7 && hours[0] < 10 && hours[1] > hours[0], String(hours));
});

test("leaves out a swell that passes Oahu, and readings from before the average", () => {
  assert.deepEqual(swellsOnTheirWay([record(0, [{ ...LONG, from: 200 }])], FROM, WAIMEA).swells, []);
  assert.deepEqual(swellsOnTheirWay([record(AVERAGE_HOURS + 1, [LONG]), record(0, [SHORT])], FROM, WAIMEA).swells.length, 1);
});

test("a swell is new until the buoy near the shore has half of its usual height", () => {
  const swell = { period: 20, height: 4 }, near = height => [{ period: 20, height }, { period: 8, height: 9 }];
  assert.equal(isNew(swell, near(1.9), 1), true);
  assert.equal(isNew(swell, near(2.1), 1), false);
  assert.equal(isNew(swell, near(0.6), 0.25), false);
  assert.equal(isNew({ ...swell, period: 12 }, near(0), 1), false);
  assert.equal(isNew({ ...swell, height: 1 }, near(0), 1), false);
});

const row = (minute, values) => `2026 12 27 22 ${minute} ${values.map((v, k) => `${v.toFixed(3)} (${FREQS[k].toFixed(3)})`).join(" ")}\n`;
const reply = { density: row(20, record(0, [LONG]).density).replace("22 20", "22 20 0.125"), directions: row(20, record(0, [LONG]).directions) };

test("the second offshore buoy stands in for the first", async () => {
  const asked = [], read = async url => { asked.push(url.slice(-5)); if (asked.length === 1) throw new Error("no"); return reply; };
  assert.equal((await loadOffshore(SHORES.north.buoy, read, NOW)).id, "51001");
  assert.deepEqual(asked, ["51101", "51001"]);
  await assert.rejects(loadOffshore(SHORES.north.buoy, async () => reply, NOW + 4 * HOUR));
});

test("the method page has the settings for the offshore buoys", () => {
  const text = readFileSync(new URL("../method.html", import.meta.url), "utf8").replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
  for (const words of [`last ${AVERAGE_HOURS} hours`, `less than ${MAX_MISS_DEG}°`, `${MIN_OFFSHORE_FT} ft or more`, `${NEW_FROM_S} seconds or longer and ${NEW_FROM_FT} ft or more`, NEW_BELOW_SHARE === 0.5 && "less than half", ...OFFSHORE_BUOYS.map(b => b.id)])
    assert.ok(text.includes(words), words);
});
