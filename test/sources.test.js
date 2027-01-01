import assert from "node:assert/strict";
import { test } from "node:test";
import { ISLAND, tideUrl } from "../js/origins.js";
import { joinWarnings, loadAll, loadBuoy, loadForecast, loadPacific, loadPacificDirections, loadPacificPower, loadStorms, loadWavePower, loadWaves, chainSources, pacificWaves, preloadShores, readBuoy, readForecast, readObservations, readSurf, readTides, readTidesNow, readWarnings, readWindForecast } from "../js/sources.js";
import { readHealthDepartment, readSafeToSwim, shoresOf, waterWarnings } from "../js/water.js";
import { SHORES } from "../js/shores.js";
import { shareFrom } from "../js/offshore.js";
import { parseBulletin, parseBuoy, parseHeights } from "../js/parse.js";
import { directionAt, ENERGY_TO_AVERAGE, heightAt, highestIn, insideModel, nearestValue, peaksIn, periodAt, powerAt, powerKw, spotFeet, spotPeriod, spotPower, stepAt, windSpeedAt } from "../js/waves.js";

const SPECTRA = `Dataset {
    Int32 waveTime[waveTime = 3];
} cdip/realtime/106p1_rt.nc;
---------------------------------------------
waveTime[3]
1797976800, 1797978600, 1797980400

waveFlagPrimary[3]
1, 4, 1

waveFrequency[2]
0.045, 0.05

waveEnergyDensity.waveEnergyDensity[3][2]
[0], 4.0E-1, 1.529
[1], 9.0, 9.0
[2], 0.5, 1.25

waveA1Value.waveA1Value[3][2]
[0], -999.99, 0.0
[1], 0.5, 0.5
[2], 0.5, 0.0

waveB1Value.waveB1Value[3][2]
[0], -999.99, -0.9
[1], 0.5, 0.5
[2], 0.0, 0.8

waveA2Value.waveA2Value[3][2]
[0], -999.99, 0.1
[1], 0.1, 0.1
[2], 0.1, 0.2

waveB2Value.waveB2Value[3][2]
[0], -999.99, 0.1
[1], 0.1, 0.1
[2], 0.3, 0.4

`;
const BULLETIN = ` Cycle    : 20261231 23 UTC
 | 31 23 | 1.67  4   |   1.13 10.6 180 | * 0.99  6.4 233 |                 |
 |  1  0 | 1.69  4   |   1.22 17.0 140 |                 |                 |
`;

test("buoy spectra skip bad readings and missing directions", () => {
  assert.deepEqual(parseBuoy(SPECTRA).records, [
    { time: "2026-12-22T22:00Z", freqs: [0.045, 0.05], density: [0.4, 1.529], directions: [null, 270], moments: undefined },
    { time: "2026-12-22T23:00Z", freqs: [0.045, 0.05], density: [0.5, 1.25], directions: [0, 90], moments: [[0.5, 0], [0, 0.8], [0.1, 0.2], [0.3, 0.4]] }]);
});

test("water temperature is the newest good reading", () => {
  assert.equal(parseBuoy(SPECTRA).water, null);
  const water = `sstFlagPrimary[3]\n1, 1, 4\n\nsstSeaSurfaceTemperature[3]\n24.3, 24.45, 99.0\n\n`;
  assert.equal(parseBuoy(SPECTRA + water).water, 24.45);
});

test("wave heights alone skip bad readings", () => {
  const reply = "Dataset {\n};\n-----------------\nwaveTime[2]\n1797976800, 1797978600\n\nwaveFlagPrimary[2]\n1, 4\n\nwaveHs[2]\n2.0, 9.0\n";
  assert.deepEqual(parseHeights(reply), [{ time: "2026-12-22T22:00Z", height: 2 * 3.28084 }]);
});

test("buoy request covers the last two days", async () => {
  const urls = [];
  await loadBuoy(SHORES.north.buoy, async url => { urls.push(url); return url.endsWith(".dds") ? "    Int32 waveTime[waveTime = 10275];" : SPECTRA; });
  assert.match(urls[1], /waveTime\[10178:1:10274\],.*waveEnergyDensity\.waveEnergyDensity\[10178:1:10274\]/);
});

test("bulletin crosses month and flips direction", () => {
  const { hours } = parseBulletin(BULLETIN);
  assert.deepEqual(hours.map(h => h.time), ["2026-12-31T23:00Z", "2027-01-01T00:00Z"]);
  assert.deepEqual(hours[0].swells.map(s => s.direction), [0, 53]);
  assert.equal(hours[1].swells[0].direction, 320);
  assert.deepEqual(readForecast({ cycle: "", hours }).hours[0].swells.map(s => s.kind), ["main", "wind"]);
  assert.ok(readForecast({ cycle: "", hours }).hours.every(h => h.swells.every(s => s.energy > 0)));
});

test("bulletin run hour can be padded with a space", () => {
  const { cycle, hours } = parseBulletin(" Cycle    : 20261223  6 UTC\n | 23  6 | 1.67  4   |   1.13 10.6 180 |\n");
  assert.deepEqual([cycle, hours[0].time], ["2026-12-23T06:00Z", "2026-12-23T06:00Z"]);
});

test("forecast uses the previous run when the newest is missing", async () => {
  const urls = [];
  const read = async url => {
    urls.push(url);
    if (urls.length === 1) throw Object.assign(new Error("Not Found"), { status: 404 });
    return BULLETIN;
  };
  assert.equal((await loadForecast(SHORES.north.buoy, read, Date.UTC(2027, 0, 1, 3))).cycle, "2026-12-31T23:00Z");
  assert.match(urls[0], /gfs\.20270101\/00\/.*t00z/);
  assert.match(urls[1], /gfs\.20261231\/18\/.*t18z/);
});

test("observations skip missing wind and sort by time", () => {
  const row = (timestamp, speed, gust = null) => ({ properties: { timestamp, windSpeed: { value: speed }, windGust: { value: gust }, windDirection: { value: 75 } } });
  const { history } = readObservations({ features: [row("2026-12-22T23:45:00+00:00", null), row("2026-12-22T22:45:00+00:00", 16.0934, 32.1869),
    row("2026-12-22T21:45:00+00:00", 0), row("2026-12-20T21:45:00+00:00", 5)] });
  assert.deepEqual(history.map(h => h.time), ["2026-12-22T21:45Z", "2026-12-22T22:45Z"]);
  assert.equal(history[1].speed.toFixed(3), "10.000");
  assert.equal(history[1].gust.toFixed(3), "20.000");
  assert.equal(history[0].direction, null);
});

test("wind forecast periods expand to hours", () => {
  const series = (...items) => ({ values: items.map(([validTime, value]) => ({ validTime, value })) });
  const { hours } = readWindForecast({ properties: {
    updateTime: "2026-12-22T16:01:52+00:00",
    windSpeed: series(["2026-12-22T10:00:00+00:00/PT2H", 16.0934], ["2026-12-22T12:00:00+00:00/P1DT1H", 32.1869]),
    windGust: series(["2026-12-22T10:00:00+00:00/PT1H", 32.1869]),
    windDirection: series(["2026-12-22T10:00:00+00:00/P2D", 70]), skyCover: series(["2026-12-22T10:00:00+00:00/PT6H", 40]), temperature: series(["2026-12-22T10:00:00+00:00/PT1H", 25]) } });
  assert.equal(hours.length, 27);
  assert.deepEqual(hours.slice(0, 3).map(h => Math.round(h.speed)), [10, 10, 20]);
  assert.equal(hours[1].gust, null);
  assert.deepEqual(hours.at(-1), { time: "2026-12-23T12:00Z", speed: hours[2].speed, gust: null, direction: 70, clouds: null, celsius: null, rain: null });
  assert.deepEqual([hours[0].clouds, hours[0].celsius, hours[0].rain], [40, 25, null]);
});

test("model swells that would cross the island are left out", () => {
  const swell = (metres, direction, period = 15) => ({ metres, period, direction });
  const hours = [{ time: "", metres: 5, swells: [swell(3, 190), swell(4, 320)] }];
  const south = readForecast({ cycle: "", hours }, SHORES.south.buoy).hours[0];
  assert.deepEqual([south.swells.map(s => s.direction), Math.round(south.height / 0.328084)], [[190], 30]);
  const north = readForecast({ cycle: "", hours }, SHORES.north.buoy).hours[0];
  assert.deepEqual(north.swells.map(s => s.direction), [320]);
  const chop = readForecast({ cycle: "", hours: [{ time: "", metres: 1, swells: [swell(1, 320, 5)] }] }, SHORES.south.buoy).hours[0];
  assert.equal(chop.swells.length, 1);
});

test("the power of the forecast adds the swells that reach the shore", () => {
  const hours = [{ time: "", metres: 5, swells: [{ metres: 3, period: 15, direction: 190 }, { metres: 4, period: 15, direction: 320 }] }];
  const power = shore => readForecast({ cycle: "", hours }, SHORES[shore].buoy).hours[0].power;
  assert.ok(Math.abs(power("south") - powerKw(3, 15)) < 1e-9 && Math.abs(power("north") - powerKw(4, 15)) < 1e-9);
  const mixed = [{ time: "", metres: 2.3, swells: [{ metres: 2, period: 14, direction: 320 }, { metres: 1, period: 7, direction: 50 }] }];
  const [hour] = readForecast({ cycle: "", hours: mixed }, SHORES.north.buoy).hours;
  assert.ok(Math.abs(hour.main_power - powerKw(2, 14)) < 1e-9 && Math.abs(hour.power - powerKw(2, 14) - powerKw(1, 7)) < 1e-9);
});

test("the power at a buoy counts each band with its own period", () => {
  const records = [{ time: "2026-12-22T22:00Z", freqs: [0.05, 0.125], density: [1, 1], directions: [320, 320] }];
  const [{ power, main_power }] = readBuoy({ records }).history;
  // Each band is 0.075 Hz wide, and 1 m² / Hz × 0.075 Hz is a height of 4 × √0.075 m.
  assert.ok(Math.abs(power - 16 * 0.075 * (powerKw(1, 20, 1) + powerKw(1, 8, 1))) < 1e-9);
  assert.ok(Math.abs(main_power - 16 * 0.075 * powerKw(1, 20, 1)) < 1e-9);
});

test("trade wind swell is lower at the south shore, and south swell keeps its height", () => {
  const hours = [{ time: "", metres: 2.5, swells: [{ metres: 2, period: 7, direction: 74 }, { metres: 1.5, period: 16, direction: 190 }] }];
  const metres = shore => { const [hour] = readForecast({ cycle: "", hours }, SHORES[shore].buoy).hours; return [hour.height, ...hour.swells.map(s => s.height)].map(h => Math.round(h * 30.48) / 100); };
  assert.deepEqual(metres("south"), [1.8, 1.5, 1]);
  assert.deepEqual(metres("east"), [2.5, 1.5, 2]);
  for (let direction = 100; direction <= 285; direction += 5) assert.equal(shareFrom(SHORES.south.buoy.lee_share, direction), 1);
});

test("reads high and low tides", () => {
  assert.deepEqual(readTides({ predictions: [{ t: "2026-12-21 11:14", v: "1.854", type: "H" }, { t: "2026-12-22 03:12", v: "-0.270", type: "L" }] }).turns, [
    { time: "2026-12-21T11:14Z", height: 1.854, high: true }, { time: "2026-12-22T03:12Z", height: -0.27, high: false }]);
});

test("a kept reply of the tides gives the days of the page, for as long as it covers them", () => {
  const made = Date.parse("2026-12-31T20:00:00Z"), days = new URL(tideUrl("1612668", made)).searchParams, day = name => Date.parse(days.get(name).replace(/(....)(..)(..)/, "$1-$2-$3"));
  const times = Array.from({ length: (day("end_date") - day("begin_date")) / HOUR / 6 + 4 }, (_, i) => day("begin_date") + i * 6 * HOUR);
  const reply = { predictions: times.map((t, i) => ({ t: new Date(t).toISOString().slice(0, 16).replace("T", " "), v: "1", type: i % 2 ? "H" : "L" })) };
  for (const age of [0, 3, 7]) {
    const now = made + age * 24 * HOUR, { turns } = readTidesNow(reply, now);
    assert.ok(Date.parse(turns[0].time) <= now - 72 * HOUR, `past, ${age} days`);
    assert.equal(turns.at(-1).time, new Date(Date.UTC(2027, 0, 9 + age, 18)).toISOString().slice(0, 16) + "Z");
  }
  assert.throws(() => readTidesNow(reply, made + 8 * 24 * HOUR), { status: 502 });
});

test("error reply is not read as tides", () => {
  assert.throws(() => readTides({ error: { message: "No Predictions data was found." } }));
});

test("a failed source keeps its last value and reports the failure", async t => {
  t.mock.method(console, "warn", () => {});
  const sources = { buoy: async () => "new", wind_forecast: async () => { throw new Error("offline"); }, tide: async () => { throw new Error("offline"); } };
  let data;
  await loadAll(SHORES.north, { buoy: "old", wind_forecast: "old" }, latest => { data = latest; }, { sources, waits: [] });
  assert.deepEqual([data.buoy, data.wind_forecast, data.tide], ["new", "old", null]);
  assert.deepEqual(data.errors, ["NOAA wind forecast data could not be updated.", "NOAA tide data could not be updated."]);
});

test("a slow source does not hold back the others", async () => {
  let answer, data;
  const sources = { wind: () => new Promise(resolve => { answer = resolve; }), tide: async () => "new" };
  const loading = loadAll(SHORES.north, null, latest => { data = { ...latest, pending: [...latest.pending] }; }, { sources });
  assert.deepEqual([data.tide, data.pending], [null, ["wind", "tide"]]);
  await new Promise(setImmediate);
  assert.deepEqual([data.wind, data.tide, data.pending], [null, "new", ["wind"]]);
  answer("late");
  await loading;
  assert.deepEqual([data.wind, data.pending], ["late", []]);
});

test("a source that fails once is tried again", async () => {
  let tries = 0, data;
  await loadAll(SHORES.north, null, latest => { data = latest; }, { sources: { tide: async () => { if (!tries++) throw new Error("offline"); return "new"; } }, waits: [0, 0] });
  assert.deepEqual([tries, data.tide, data.errors], [2, "new", []]);
});

test("the last visit shows until each source answers, but never its warnings", async () => {
  const names = ["tide", "surf_warnings", "north_warnings", "brown_water"], page = "test page";
  const first = Object.fromEntries(names.map(name => [name, async () => "old"]));
  await loadAll(SHORES.north, null, () => {}, { sources: first, page });
  const shown = [], failing = Object.fromEntries(names.map(name => [name, async () => { throw new Error("offline"); }]));
  await loadAll(SHORES.north, null, latest => { shown.push({ ...latest, pending: latest.pending.size }); }, { sources: failing, waits: [5], page });
  assert.deepEqual(names.map(name => shown[0][name]), ["old", null, null, null]);
  assert.equal(shown[0].pending, 4);
  assert.deepEqual(names.map(name => shown.at(-1)[name]), ["old", null, null, null]);
  assert.equal(shown.at(-1).errors.length, 4);
});

test("without an answer, data up to a day old shows with its time, but never old warnings", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: 1e12 });
  const names = ["tide", "north_warnings", "brown_water"], page = "saved page";
  await loadAll(SHORES.north, null, () => {}, { sources: Object.fromEntries(names.map(name => [name, async () => "old"])), page });
  const offline = Object.fromEntries(names.map(name => [name, async () => { throw new Error("offline"); }]));
  t.mock.timers.tick(20 * 36e5);
  const saved = await loadAll(SHORES.north, null, () => {}, { sources: offline, waits: [], page });
  assert.deepEqual([...names.map(name => saved[name]), saved.reached, saved.savedAt], ["old", null, null, false, 1e12]);
  const again = await loadAll(SHORES.north, saved, () => {}, { sources: offline, waits: [], page });
  assert.deepEqual([again.tide, again.savedAt], ["old", 1e12]);
  const back = await loadAll(SHORES.north, again, () => {}, { sources: { tide: async () => "new" }, page });
  assert.deepEqual([back.tide, back.reached, back.savedAt], ["new", true, null]);
  t.mock.timers.tick(24 * 36e5);
  const late = await loadAll(SHORES.north, null, () => {}, { sources: offline, waits: [], page });
  assert.deepEqual([late.tide, late.savedAt], [null, null]);
});

test("saved data shows while the sources are slow, and gives way to the answer", async t => {
  const now = Date.now(), shown = [];
  t.mock.timers.enable({ apis: ["Date"], now: now - 5 * 36e5 });
  await loadAll(SHORES.north, null, () => {}, { sources: { tide: async () => "old" }, page: "slow page" });
  t.mock.timers.setTime(now);
  let answer;
  const loading = loadAll(SHORES.north, null, latest => { shown.push([latest.tide, latest.savedAt]); },
    { sources: { tide: () => new Promise(resolve => { answer = resolve; }) }, page: "slow page", savedAfter: 5 });
  await new Promise(resolve => setTimeout(resolve, 60));
  answer("new");
  await loading;
  assert.deepEqual(shown, [[null, null], ["old", now - 5 * 36e5], ["new", null]]);
});

test("a new value is never replaced by the one from the last visit", async () => {
  await loadAll(SHORES.north, null, () => {}, { sources: { tide: async () => "old" }, page: "quick" });
  let data;
  await loadAll(SHORES.north, null, latest => { data = latest; }, { sources: { tide: () => "new" }, page: "quick" });
  assert.equal(data.tide, "new");
});

const SURF = `.DISCUSSION...
Another large, long-
period swell arrives
Friday.

Trade winds continue.

HIZ003-029-
Kauai-
                       Today                     Thursday

Shores                  Surf                       Surf     
                     AM     PM                  AM     PM 
__________________________________________________________________

North Facing       12-16  12-16               15-20  15-20 
$$
HIZ006-007-
Oahu-
807 PM HST Tue Dec 22 2026

__________________________________________________________________
                      Tonight                    Wednesday

Shores                  Surf                       Surf     
                     PM     AM                  AM     PM 
__________________________________________________________________

North Facing        9-12   9-12               10-14  14-18 
West Facing          7-9    7-9                 8-12  12-14 
$$
`;

test("surf forecast reads Oahu's north-facing shores", () => {
  const surf = readSurf({ issuanceTime: "2026-12-23T06:12:00+00:00", productText: SURF }, "North");
  assert.equal(surf.issued, "2026-12-23T06:12Z");
  assert.deepEqual(surf.periods, [{ day: "Tonight", half: "PM", low: 9, high: 12 }, { day: "Tonight", half: "AM", low: 9, high: 12 },
    { day: "Wednesday", half: "AM", low: 10, high: 14 }, { day: "Wednesday", half: "PM", low: 14, high: 18 }]);
  assert.deepEqual(surf.discussion, ["Another large, long-period swell arrives Friday.", "Trade winds continue."]);
  assert.equal(readSurf({ issuanceTime: "2026-12-23T06:12:00+00:00", productText: SURF }, "West").periods[3].high, 14);
  const holiday = SURF.replace("Wednesday", "Christmas Day");
  assert.equal(readSurf({ issuanceTime: "2026-12-23T06:12:00+00:00", productText: holiday }, "North").periods[2].day, "Christmas Day");
  const unspaced = SURF.replace(/ +Tonight +Wednesday/, "Tonight Wednesday");
  assert.deepEqual(readSurf({ issuanceTime: "2026-12-23T06:12:00+00:00", productText: unspaced }, "North").periods, surf.periods);
  assert.throws(() => readSurf({ issuanceTime: "2026-12-23T06:12:00+00:00", productText: SURF.replace("Oahu-", "Maui-") }, "North"), /no table/);
});

test("warnings come before advisories, and cancelled ones are dropped", () => {
  const row = (event, extra = {}) => ({ properties: { event, status: "Actual", messageType: "Alert", onset: "2026-12-23T06:00:00-10:00", ends: null,
    description: "...HEADLINE...\n\n* WHAT...Surf of\n20 feet.", instruction: "Stay out.", ...extra } });
  const { list } = readWarnings({ features: [row("Coastal Flood Statement"), row("High Surf Advisory"), row("High Surf Warning"), row("High Surf Watch", { messageType: "Cancel" })] });
  assert.deepEqual(list.map(w => w.event), ["High Surf Warning", "High Surf Advisory", "Coastal Flood Statement"]);
  assert.deepEqual(list[0], { event: "High Surf Warning", starts: "2026-12-23T16:00Z", ends: null, text: ["What: Surf of 20 feet.", "Stay out."] });
});

const advisory = (location, extra = {}) => ({ type: "Brown Water Advisory", status: "Open", island: "Oʻahu", statewide: false, islandWide: false,
  title: `Brown Water Advisory at ${location}, Oʻahu`, location, issuanceDate: "2026-12-04T02:13:02.3500000Z", cause: "Rain.", ...extra });
const waterFrom = (...active) => ({ list: readSafeToSwim({ dohReachable: true, active }) });

test("only open brown water advisories for Oahu count", () => {
  const { list } = waterFrom(advisory("Waimea Bay"), advisory("Waimea Bay Landing", { island: "Kauaʻi" }), advisory("Sunset Beach", { status: "Closed" }),
    advisory("Kailua Beach", { type: "Sewage Spill" }), advisory("", { island: "", statewide: true, title: "Brown Water Advisory, Statewide" }));
  assert.deepEqual(list, [{ place: "Waimea Bay", everywhere: false, posted: "2026-12-04T02:13Z", cause: "Rain" }, { place: "Statewide", everywhere: true, posted: "2026-12-04T02:13Z", cause: "Rain" }]);
  assert.throws(() => readSafeToSwim({ dohReachable: false, active: [] }), /no advisories/);
});

test("the Department of Health and Safe to Swim Hawaii give the same advisories", () => {
  const event = (locationName, extra = {}) => ({ type: "Brown Water Advisory", status: "Open", isStatewide: false, isIslandWide: false, island: { name: "O‘ahu", cleanName: "Oahu" },
    title: `Brown Water Advisory at ${locationName}, O‘ahu`, locationName, postedDate: "2026-12-04T02:13:02.3500000", cause: "Rain", createdBy: "someone@example.com", ...extra });
  const list = [event("Waimea Bay"), event("Kalihiwai Bay", { island: { cleanName: "Kauai" } }), event("Sunset Beach", { status: "Closed" }), event("Kailua Beach", { type: "Sewage Spill" }),
    event(null, { island: null, isStatewide: true, title: "Brown Water Advisory, Statewide" }), event(null, { isIslandWide: true, title: "Brown Water Advisory, Island of O‘ahu" })];
  assert.deepEqual(readHealthDepartment({ list }), [...waterFrom(advisory("Waimea Bay"), advisory("", { island: "", statewide: true, title: "Brown Water Advisory, Statewide" })).list,
    { place: "Island of O‘ahu", everywhere: true, posted: "2026-12-04T02:13Z", cause: "Rain" }]);
  assert.throws(() => readHealthDepartment({}), /no advisories/);
});

test("brown water advisories go to the shores that they name", () => {
  const shores = place => shoresOf({ place, everywhere: false }).join(" ");
  assert.equal(shores("Ka'ena Point to Waialua"), "north");
  assert.equal(shores("Pua‘ena Pt Beach"), "north");
  assert.equal(shores("Kahe Point to Yokohama Beach"), "west");
  assert.equal(shores("Oneawa at Castles to Lanikai"), "east");
  assert.equal(shores("Wai‘alae Beach Co. Park"), "south");
  assert.equal(shores("Makapuu Beach Park"), "south east");
  assert.equal(shores("East/Southeast Shores"), "south east");
  assert.equal(shores("A new place"), "north south west east");
});

test("open brown water advisories join into one warning", () => {
  const water = waterFrom(advisory("Waimea Bay"), advisory("Haleiwa"), advisory("Kailua Beach"), advisory("Makaha Beach"));
  const where = key => waterWarnings(water, key, () => "December 3").map(w => w.where);
  assert.deepEqual(where("north"), ["at Waimea Bay and Haleiwa"]);
  assert.deepEqual(where("south"), []);
  assert.deepEqual(where(null), ["at Waimea Bay, Haleiwa, Kailua Beach and 1 more"]);
  assert.equal(waterWarnings(water, "east", () => "December 3")[0].text[0], "Kailua Beach: posted December 3. Cause: Rain.");
  assert.deepEqual(waterWarnings(waterFrom(advisory("Oʻahu", { islandWide: true })), "west", () => "").map(w => w.where), ["for all of Oahu"]);
});

const HOUR = 36e5;
const START = Date.parse("2026-12-24T00:00:00Z");
function gridReply(names, times, lats, lons, valueAt) {
  const size = times.length * lats.length * lons.length, chunks = [];
  const array = (values, bytes, write) => {
    const view = new DataView(new ArrayBuffer(8 + values.length * bytes));
    view.setUint32(0, values.length);
    view.setUint32(4, values.length);
    values.forEach((v, i) => view[write](8 + i * bytes, v));
    chunks.push(new Uint8Array(view.buffer));
  };
  const dims = `[time = ${times.length}][depth = 1][latitude = ${lats.length}][longitude = ${lons.length}]`;
  const header = names.map(name => `  GRID {\n    ARRAY:\n      Float32 ${name}${dims};\n    MAPS:\n      Float64 time[time = ${times.length}];\n      Float32 depth[depth = 1];\n      Float32 latitude[latitude = ${lats.length}];\n      Float32 longitude[longitude = ${lons.length}];\n  } ${name};\n`).join("");
  chunks.push(new TextEncoder().encode(`Dataset {\n${header}} swan_oahu;\n\nData:\n`));
  for (const name of names) {
    array(Array.from({ length: size }, (_, i) => valueAt(name, Math.floor(i / lats.length / lons.length), Math.floor(i / lons.length) % lats.length, i % lons.length)), 4, "setFloat32");
    array(times.map(t => t / 1000), 8, "setFloat64");
    for (const values of [[0], lats, lons]) array(values, 4, "setFloat32");
  }
  return Buffer.concat(chunks);
}
const toArrayBuffer = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);

test("nearshore waves are read from the binary reply", async () => {
  const lats = Array.from({ length: 56 }, (_, i) => 21.2 + i * 0.01), lons = Array.from({ length: 75 }, (_, i) => 201.65 + i * 0.01);
  let asked;
  const waves = await loadWaves([-158.35, 21.2, -157.61, 21.75], undefined, async url => {
    asked = url;
    return toArrayBuffer(gridReply(["shgt", "pdir", "pper"], [START, START + 3 * HOUR], lats, lons, (name, t, y, x) => name === "pdir" ? 315 : name === "pper" ? 14 : x < 5 ? NaN : 1 + t));
  }, START);
  assert.match(asked, /\?shgt\[\(2026-12-22T00:00:00Z\):3:\(last\)\].*,pdir\[.*,pper\[/);
  assert.deepEqual(waves.times, [START, START + 3 * HOUR]);
  assert.ok(Math.abs(heightAt(waves, 1, -158, 21.5).ft - 6.56) < 0.01);
  assert.equal(heightAt(waves, 0, -158.33, 21.5), null);
  assert.equal(directionAt(waves, 0, -158, 21.5), 315);
  assert.ok(Math.abs(spotFeet(waves, 0, -158, 21.5) - 3.28) < 0.01);
  // The rounded coordinates must not move the last points off the grid.
  assert.ok(heightAt(waves, 0, waves.lons.at(-1) - 1e-6, waves.lats.at(-1) - 1e-6));
});

test("the power near Oahu joins the heights with the average periods at fewer points", async () => {
  const lats = Array.from({ length: 21 }, (_, i) => 21.4 + i * 0.01), lons = Array.from({ length: 21 }, (_, i) => -158.1 + i * 0.01);
  const waves = { times: [START, START + 3 * HOUR, START + 6 * HOUR], lats, lons, heights: [2, 1, 2].flatMap(m => lats.flatMap(() => lons.map((_, i) => i < 3 ? NaN : m))) };
  let asked;
  const power = await loadWavePower([-158.1, 21.4, -157.9, 21.6], waves, async url => {
    asked = url;
    return toArrayBuffer(gridReply(["mper"], [START, START + 3 * HOUR], lats.filter((_, i) => i % 2 === 0), lons.filter((_, i) => i % 2 === 0).map(lon => lon + 360), (_, t, y, x) => x < 1 ? NaN : 10 + 2 * t));
  }, START);
  assert.match(asked, /swan_oahu\.dods\?mper\[[^,]*\[\(21\.4\):4:\(21\.6\)\]/);
  const near = (found, expected) => assert.ok(Math.abs(found - expected) < 0.01, `${found} is not ${expected}`);
  near(powerAt(power, 0, -158, 21.5), powerKw(2, 10, ENERGY_TO_AVERAGE));
  near(powerAt(power, 1, -157.985, 21.505), powerKw(1, 12, ENERGY_TO_AVERAGE));
  near(spotPower(power, 0, -158, 21.5), powerKw(2, 10, ENERGY_TO_AVERAGE));
  near(powerAt(power, 0, -157.9001, 21.5999), powerKw(2, 10, ENERGY_TO_AVERAGE));
  assert.equal(powerAt(power, 0, -158.095, 21.5), null);
  assert.equal(powerAt(power, 2, -158, 21.5), null);
});

test("a period is always that of one swell, not an average of two", () => {
  const lats = Array.from({ length: 21 }, (_, i) => 21.4 + i * 0.01), lons = Array.from({ length: 21 }, (_, i) => -158.1 + i * 0.01);
  const grid = { lats, lons, periods: lats.flatMap(() => lons.map((_, i) => i < 3 ? NaN : i < 12 ? 18 : 6)) };
  assert.equal(periodAt(grid, 0, -157.986, 21.5), 18);
  assert.equal(periodAt(grid, 0, -157.984, 21.5), 6);
  assert.equal(periodAt(grid, 0, -158.078, 21.5), 18);
  assert.equal(periodAt(grid, 0, -158.095, 21.5), null);
  assert.equal(spotPeriod(grid, 0, -158, 21.5), 18);
});

test("a reply without the period sends the page to the source", async () => {
  const reply = toArrayBuffer(gridReply(["shgt", "pdir"], [START], [21.2, 21.3], [202, 202.1], () => 1));
  await assert.rejects(loadWaves([-158, 21.2, -157.9, 21.3], undefined, async () => reply, START), { status: 502 });
});

test("an old nearshore run is an error", async () => {
  const reply = toArrayBuffer(gridReply(["shgt", "pdir", "pper"], [START], [21.2, 21.3], [202, 202.1], () => 1));
  await assert.rejects(loadWaves([-158, 21.2, -157.9, 21.3], undefined, async () => reply, START + HOUR), /not run recently/);
});

test("the Pacific keeps east longitudes and has a step at the current hour", async () => {
  let asked;
  const waves = await loadPacific(async url => {
    asked = url;
    return toArrayBuffer(gridReply(["Thgt"], [START, START + 12 * HOUR], [-1, 0, 1], [179, 180, 181, 182], (_, t, y, x) => x === 0 ? NaN : t + x));
  }, START + 0.4 * HOUR);
  assert.match(asked, /\?Thgt\[\(2026-12-22T00:00:00Z\):12:\(last\)\]\[\(0\.0\)\]\[\(-58\):2:\(60\)\]\[\(120\):2:\(290\)\]$/);
  const { feet, lon, lat } = highestIn(waves, 1, [178, 0, 181, 1]);
  assert.ok(Math.abs(feet - 9.84) < 0.01);
  assert.deepEqual([lon, lat], [181, 0]);
  await assert.rejects(loadPacific(async () => toArrayBuffer(gridReply(["Thgt"], [START], [0, 1], [179, 180], () => 1)), START + HOUR), /not run recently/);
});

test("each area of high waves has one peak, highest first", () => {
  const lons = [0, 2, 4, 6, 8, 10, 12], metres = [5, 9, 6, NaN, 7, 6, 3];
  const peaks = peaksIn({ lats: [0], lons, heights: metres }, 0, 15, 4);
  assert.deepEqual(peaks.map(p => p.lon), [2, 8]);
  assert.deepEqual(peaksIn({ lats: [0], lons, heights: metres }, 0, 40, 4), []);
});

test("the Pacific directions start at the same time as the heights", async () => {
  let asked;
  const directions = await loadPacificDirections({ times: [START, START + 12 * HOUR] }, async url => {
    asked = url;
    return toArrayBuffer(gridReply(["Tdir", "Tper"], [START, START + 12 * HOUR], [-2, 2], [178, 182], (name, t, y, x) => name === "Tper" ? 14 : x ? 300 + t : NaN));
  });
  assert.match(asked, /\?Tdir\[\(2026-12-24T00:00:00Z\):12:\(last\)\]\[\(0\.0\)\]\[\(-58\):8:\(60\)\]\[\(120\):8:\(290\)\],Tper\[/);
  assert.equal(nearestValue(directions, directions.periods, 0, 182, 2), 14);
  assert.equal(directionAt(directions, 1, 182, 2), 301);
  assert.equal(directionAt(directions, 1, 178, 2), null);
  assert.equal(directionAt(directions, 2, 182, 2), null);
});

test("the steps between on the Pacific load once for each start time and model run", async t => {
  const from = Date.parse("2026-12-31T03:00:00Z"), day = 24 * HOUR, asked = [];
  t.mock.method(Date, "now", () => from + 2 * day);
  t.mock.method(globalThis, "fetch", async url => {
    asked.push(new URL(url).pathname);
    return new Response(toArrayBuffer(gridReply(["Thgt"], [from, from + 7 * day], [0, 1], [179, 180], () => 1)));
  });
  const first = await pacificWaves({ from, ends: from + 7 * day });
  assert.equal(first.times[0], from);
  assert.equal(await pacificWaves({ from, ends: from + 7 * day + 9 * HOUR }), first);
  await pacificWaves({ from, ends: from + 8 * day });
  assert.deepEqual(asked, Array(2).fill(`/pacific/heights/${from / HOUR}`));
});

test("the map of all islands has the same shape of data as the map of Oahu", async t => {
  const now = Date.now(), times = [now - 3 * HOUR, now + 3 * HOUR], sea = { Thgt: 2, Tdir: 320, Tper: 14, Uwind: -3, Vwind: 0, shgt: 2, sper: 14, whgt: 1, wper: 7 };
  t.mock.method(globalThis, "fetch", async url => {
    const path = new URL(url).pathname, names = { waves: ["Thgt", "Tdir", "Tper"], wind: ["Uwind", "Vwind"], power: ["shgt", "sper", "whgt", "wper"] }[path.split("/").at(-1)];
    return new Response(toArrayBuffer(gridReply(names, times, [18, 23], path.endsWith("wind") ? [-161, -154] : [199, 206], name => sea[name])));
  });
  const { waves, wind_map, wave_power } = chainSources(), data = { waves: await waves(), wind_map: await wind_map(), wave_power: await wave_power() };
  assert.deepEqual([data.waves, data.wind_map.hawaii, data.wave_power].map(grid => stepAt(grid, now + 3 * HOUR)), [1, 1, 1]);
  assert.equal(heightAt(data.waves, 1, -158, 20).ft.toFixed(1), "6.6");
  assert.equal(windSpeedAt(data.wind_map.hawaii, 1, -158, 20).toFixed(1), "6.7");
  assert.equal(powerAt(data.wave_power, 1, -158, 20).toFixed(1), (powerKw(2, 14) + powerKw(1, 7)).toFixed(1));
  assert.deepEqual([data.waves, data.wind_map.hawaii, data.wave_power].map(grid => grid.lons), Array(3).fill([-161, -154]));
});

test("the Pacific power adds the swell and the wind waves, and works with only one of them", async () => {
  const values = { shgt: [2, 2, NaN, NaN], sper: [15, 15, NaN, NaN], whgt: [1, NaN, 1, NaN], wper: [6, NaN, 6, NaN] };
  const power = await loadPacificPower({ times: [START] }, async url => {
    assert.match(url, /\?shgt\[\(2026-12-24T00:00:00Z\):12:\(last\)\]\[\(0\.0\)\]\[\(-58\):4:\(60\)\].*,sper\[.*,whgt\[.*,wper\[/);
    return toArrayBuffer(gridReply(["shgt", "sper", "whgt", "wper"], [START], [0, 2], [180, 182], (name, t, y, x) => values[name][2 * y + x]));
  });
  const swell = powerKw(2, 15), wind = powerKw(1, 6);
  assert.ok(Math.abs(swell - 26.5) < 0.1);
  assert.deepEqual(power.powers, [swell + wind, swell, wind, NaN]);
});

test("the wind and pressure turn north up and start at the same time as the heights", async () => {
  let asked;
  const values = { ugrd10m: [0, 10, 0, 0], vgrd10m: [-10, 0, 0, 10], prmslmsl: [96800, 100000, 101000, 103100] };
  const storms = await loadStorms({ times: [START, START + 12 * HOUR] }, async url => {
    asked = url;
    return toArrayBuffer(gridReply(Object.keys(values), [START], [60, 58], [120, 122], (name, t, y, x) => values[name][y * 2 + x]));
  });
  assert.match(asked, /ncep_global\.dods\?ugrd10m\[\(2026-12-24T00:00:00Z\):4:\(last\)\]\[\(60\):4:\(-58\)\]\[\(120\):4:\(290\)\],vgrd10m\[/);
  assert.deepEqual(storms.lats, [58, 60]);
  assert.deepEqual(storms.pressures, [1010, 1031, 968, 1000]);
  assert.equal(directionAt(storms, 0, 120, 60), 0, "wind that blows south comes from the north");
  assert.equal(directionAt(storms, 0, 122, 60), 270);
  assert.equal(directionAt(storms, 0, 122, 58), 180);
  assert.ok(Math.abs(windSpeedAt(storms, 0, 121, 59.999) - 22.37) < 0.02);
});

test("the model time must be close to the chosen time", () => {
  const waves = { times: [START, START + 3 * HOUR] };
  assert.equal(stepAt(waves, START + 2 * HOUR), 1);
  assert.equal(stepAt(waves, START + 7 * HOUR), null);
});

test("a warning for several shores shows once", () => {
  const flood = text => ({ event: "Coastal Flood Statement", starts: null, ends: "2026-12-26T18:00:00Z", text });
  const surf = { event: "High Surf Warning", starts: null, ends: "2026-12-26T04:00:00Z", text: ["Big"] };
  const joined = joinWarnings([["North Shore", { list: [flood(["Tides", "North"])] }], ["West Side", { list: [surf, flood(["Tides", "West"])] }]]);
  assert.deepEqual(joined.map(w => [w.event, w.where, w.text]), [
    ["High Surf Warning", "for the west side", ["Big"]], ["Coastal Flood Statement", "for all shores", ["Tides", "North", "West"]]]);
});

test("every map uses the same model points", () => {
  for (const { map: { model } } of Object.values(SHORES)) for (const edge of [0, 1]) {
    const steps = (model[edge] - ISLAND[edge]) / 0.01;
    assert.ok(Math.abs(steps - Math.round(steps)) < 1e-6);
  }
});

test("a place outside the model takes the nearest place inside it", () => {
  const waves = { times: [0], lats: [21, 22], lons: [-158, -157], heights: [1, 2, 3, 4], directions: [10, 20, 30, 40] };
  const place = insideModel(waves, -150, 25);
  assert.ok(Math.abs(heightAt(waves, 0, ...place).ft - 4 * 3.28084) < 0.001);
  assert.equal(directionAt(waves, 0, ...place), 40);
  assert.deepEqual(insideModel(waves, -157.5, 21.5), [-157.5, 21.5]);
});

test("the overview loads the shore pages ahead, but never their warnings, and not again too soon", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: 1e12 });
  const asked = [];
  const source = (name, fails) => async () => { asked.push(name); if (fails) throw new Error("offline"); return `new ${name}`; };
  const sourcesOf = () => ({ tide: source("tide"), wind: source("wind", true), surf_warnings: source("surf_warnings"), brown_water: source("brown_water"), waves: source("waves"), wave_power: source("wave_power") });
  const shores = { ahead: { key: "ahead" } };
  await preloadShores(shores, sourcesOf);
  assert.deepEqual(asked, ["tide", "wind"]);

  let first = null, answer;
  const slow = new Promise(resolve => { answer = resolve; });
  await loadAll({ key: "ahead" }, null, latest => { first ??= latest.tide; answer("newer"); }, { sources: { tide: () => slow }, page: "ahead" });
  assert.equal(first, "new tide");

  t.mock.timers.tick(29 * 6e4);
  await preloadShores(shores, sourcesOf);
  assert.deepEqual(asked, ["tide", "wind", "wind"]);
  t.mock.timers.tick(6e4);
  await preloadShores(shores, sourcesOf);
  assert.deepEqual(asked, ["tide", "wind", "wind", "tide", "wind"]);
});
