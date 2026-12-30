import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { AVERAGE_HOURS, MAX_MISS_DEG, MIN_OFFSHORE_FT, NEW_BELOW_SHARE, NEW_FROM_FT, NEW_FROM_S, OFFSHORE_BUOYS, MIN_EXPECTED_FT, SAMOA, SAMOA_DAYS_AHEAD, SAMOA_MAX_MISS_DEG, SAMOA_OLDEST_HOURS, SAMOA_PERIODS, afterWrap, expectedFromSamoa, groupFronts, isNew, shareFrom, shareOfWay, swellsOnTheirWay } from "../js/offshore.js";
import { parseSpectra } from "../js/parse.js";
import { SHORES } from "../js/shores.js";
import { loadOffshore, readSamoa, sourcesFor } from "../js/sources.js";
import { milesBetween, travelMs } from "../js/travel.js";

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

test("the part of a swell that bends to the East Side depends on its direction", () => {
  const { offshore_share: share, wrap } = SHORES.east, near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  near(shareFrom(share, 280), 0.3);
  near(shareFrom(share, 320), 0.4);
  near(shareFrom(share, 0), 0.6);
  near(shareFrom(share, 90), 0.7);
  assert.equal(shareFrom(0.25, 320), 0.25);
  const found = afterWrap([{ height: 5, period: 16, direction: 320 }, { height: 4, period: 14, direction: 10 }, { height: 2, period: 12, direction: 310 }], share, wrap);
  assert.deepEqual(found.map(s => [Number(s.height.toFixed(2)), s.direction, s.offshore.direction]), [[2, 350, 320], [2.6, 10, 10]]);
});

test("the West Side gets less of a swell from the north, and it turns the other way", () => {
  const { offshore_share: share, wrap } = SHORES.west;
  const found = afterWrap([{ height: 4, period: 16, direction: 290 }, { height: 4, period: 14, direction: 330 }, { height: 5, period: 12, direction: 10 }, { height: 3, period: 12, direction: 10 }], share, wrap);
  assert.deepEqual(found.map(s => [Number(s.height.toFixed(2)), s.direction, s.offshore.direction]), [[2, 290, 290], [1.8, 300, 330], [1.5, 300, 10]]);
});

const row = (minute, values) => `2026 12 27 22 ${minute} ${values.map((v, k) => `${v.toFixed(3)} (${FREQS[k].toFixed(3)})`).join(" ")}\n`;
const reply = { density: row(20, record(0, [LONG]).density).replace("22 20", "22 20 0.125"), directions: row(20, record(0, [LONG]).directions) };

test("the second offshore buoy stands in for the first", async () => {
  const asked = [], read = async url => { asked.push(url.slice(-5)); if (asked.length === 1) throw new Error("no"); return reply; };
  assert.equal((await loadOffshore(SHORES.north.buoy, read, NOW)).id, "51001");
  assert.deepEqual(asked, ["51101", "51001"]);
  await assert.rejects(loadOffshore(SHORES.north.buoy, async () => reply, NOW + 4 * HOUR));
});

const SOUTH = SHORES.south.buoy;
/** Readings every 3 hours for 5 days, with a swell that peaks at Samoa some hours ago. */
const atSamoa = (peakHoursAgo, from) => Array.from({ length: 41 }, (_, i) => 120 - 3 * i).map(hoursAgo => ({ time: new Date(NOW - hoursAgo * HOUR).toISOString(), freqs: FREQS,
  density: bump(0.06, 60 * Math.exp(-(((hoursAgo - peakHoursAgo) / 15) ** 2))), directions: FREQS.map(() => from) }));

test("a swell that passed Samoa peaks at Oahu after its travel time, with the usual share of its height", () => {
  const { peaks } = expectedFromSamoa(atSamoa(50, 200), SOUTH.at, 0.5, NOW), full = expectedFromSamoa(atSamoa(50, 200), SOUTH.at, 1, NOW).peaks;
  assert.equal(peaks.length, 1);
  assert.equal(Math.round(peaks[0].period), 17);
  const due = NOW - 50 * HOUR + travelMs(milesBetween(SAMOA.at, SOUTH.at), 1 / 0.06);
  assert.ok(Math.abs(peaks[0].arrives - due) <= 4 * HOUR, String((peaks[0].arrives - due) / HOUR));
  assert.ok(Math.abs(full[0].height - 2 * peaks[0].height) < 1e-9);
});

test("leaves out a swell at Samoa that misses Oahu, has arrived already, or comes from an old reading", () => {
  assert.deepEqual(expectedFromSamoa(atSamoa(50, 120), SOUTH.at, 0.5, NOW).peaks, []);
  assert.deepEqual(expectedFromSamoa(atSamoa(105, 200), SOUTH.at, 0.5, NOW).peaks, []);
  assert.throws(() => readSamoa({ records: atSamoa(50, 200) }, SOUTH, 0.5, NOW + (SAMOA_OLDEST_HOURS + 1) * HOUR));
});

test("the East page follows north and northwest swell, and leaves out what Oahu blocks", async () => {
  assert.ok("offshore" in sourcesFor(SHORES.east));
  const from = async direction => {
    const directions = reply.directions.replaceAll(/[\d.]+ \(/g, `${direction}.000 (`);
    return (await loadOffshore(SHORES.east.buoy, async () => ({ ...reply, directions }), NOW)).swells.length;
  };
  assert.deepEqual([await from(340), await from(280)], [1, 0]);
});

test("the method page has the settings for the offshore buoys", () => {
  const text = readFileSync(new URL("../method.html", import.meta.url), "utf8").replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
  for (const words of [`last ${AVERAGE_HOURS} hours`, `less than ${MAX_MISS_DEG}°`, `${MIN_OFFSHORE_FT} ft or more`, `${NEW_FROM_S} seconds or longer and ${NEW_FROM_FT} ft or more`, NEW_BELOW_SHARE === 0.5 && "less than half", ...OFFSHORE_BUOYS.map(b => b.id),
    `CDIP ${SAMOA.cdip}`, `less than ${SAMOA_MAX_MISS_DEG}°`, `${SAMOA_PERIODS.from} to ${SAMOA_PERIODS.to} seconds`, `next ${SAMOA_DAYS_AHEAD} days`, `peaks of ${MIN_EXPECTED_FT} ft or more`, `last ${SAMOA_OLDEST_HOURS} hours`, SHORES.south.samoa_share === 0.5 && "about half of the height"])
    assert.ok(text.includes(words), words);
});

test("a swell moves from the first buoy to the shore, and is gone when it arrives", () => {
  assert.equal(shareOfWay(100, 200, 100), 0);
  assert.equal(shareOfWay(100, 200, 150), 0.5);
  assert.equal(shareOfWay(100, 200, 90), 0);
  assert.equal(shareOfWay(100, 200, 200), null);
});

test("swells close together share a label", () => {
  const fronts = [{ period: 13, share: 0.5 }, { period: 20, share: 0.1 }, { period: 17, share: 0.15 }, { period: 15, share: null }];
  assert.deepEqual(groupFronts(fronts, 200).map(group => group.map(f => f.period)), [[20, 17], [13]]);
});

for (const [name, id] of [["east", "wrap"], ["west", "wrap-west"]]) test(`the method page has the part of a swell that bends to the ${name} side`, () => {
  const page = readFileSync(new URL("../method.html", import.meta.url), "utf8").split(`<h3 id="${id}">`)[1].split("<h3")[0], { offshore_share: share, wrap } = SHORES[name];
  assert.ok(page.includes(share.map(([, part]) => `<td>${Math.round(part * 100)}%</td>`).join("")));
  assert.ok(page.includes(share.map(([direction]) => `<th>${direction}°`).join("</th>")));
  assert.ok(page.includes(`from about ${wrap.from}°`) && page.includes(`under ${MIN_EXPECTED_FT} ft there`));
});
