import assert from "node:assert/strict";
import { test } from "node:test";
import { loadAll, loadBuoy, loadForecast, readForecast, readObservations, readSurf, readTides, readWarnings, readWindForecast } from "../js/sources.js";
import { SHORES } from "../js/shores.js";
import { parseBulletin, parseBuoy } from "../js/parse.js";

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
    windDirection: series(["2026-12-22T10:00:00+00:00/P2D", 70]) } });
  assert.equal(hours.length, 27);
  assert.deepEqual(hours.slice(0, 3).map(h => Math.round(h.speed)), [10, 10, 20]);
  assert.equal(hours[1].gust, null);
  assert.deepEqual(hours.at(-1), { time: "2026-12-23T12:00Z", speed: hours[2].speed, gust: null, direction: 70 });
});

test("model swells that would cross the island are left out", () => {
  const swell = (metres, direction, period = 15) => ({ metres, period, direction });
  const hours = [{ time: "", metres: 5, swells: [swell(3, 190), swell(4, 320)] }];
  const south = readForecast({ cycle: "", hours }, SHORES.south.buoy.open_sea).hours[0];
  assert.deepEqual([south.swells.map(s => s.direction), Math.round(south.height / 0.328084)], [[190], 30]);
  const north = readForecast({ cycle: "", hours }, SHORES.north.buoy.open_sea).hours[0];
  assert.deepEqual(north.swells.map(s => s.direction), [320]);
  const chop = readForecast({ cycle: "", hours: [{ time: "", metres: 1, swells: [swell(1, 320, 5)] }] }, SHORES.south.buoy.open_sea).hours[0];
  assert.equal(chop.swells.length, 1);
});

test("reads high and low tides", () => {
  assert.deepEqual(readTides({ predictions: [{ t: "2026-12-21 11:14", v: "1.854", type: "H" }, { t: "2026-12-22 03:12", v: "-0.270", type: "L" }] }).turns, [
    { time: "2026-12-21T11:14Z", height: 1.854, high: true }, { time: "2026-12-22T03:12Z", height: -0.27, high: false }]);
});

test("error reply is not read as tides", () => {
  assert.throws(() => readTides({ error: { message: "No Predictions data was found." } }));
});

test("a failed source keeps its last value and reports the failure", async t => {
  t.mock.method(console, "warn", () => {});
  const sources = { buoy: async () => "new", wind_forecast: async () => { throw new Error("offline"); }, tide: async () => { throw new Error("offline"); } };
  let data;
  await loadAll(SHORES.north, { buoy: "old", wind_forecast: "old" }, latest => { data = latest; }, sources, []);
  assert.deepEqual([data.buoy, data.wind_forecast, data.tide], ["new", "old", null]);
  assert.deepEqual(data.errors, ["NOAA wind forecast data could not be updated.", "NOAA tide data could not be updated."]);
});

test("a slow source does not hold back the others", async () => {
  let answer, data;
  const sources = { wind: () => new Promise(resolve => { answer = resolve; }), tide: async () => "new" };
  const loading = loadAll(SHORES.north, null, latest => { data = { ...latest, pending: [...latest.pending] }; }, sources);
  assert.deepEqual([data.tide, data.pending], [null, ["wind", "tide"]]);
  await new Promise(setImmediate);
  assert.deepEqual([data.wind, data.tide, data.pending], [null, "new", ["wind"]]);
  answer("late");
  await loading;
  assert.deepEqual([data.wind, data.pending], ["late", []]);
});

test("a source that fails once is tried again", async () => {
  let tries = 0, data;
  await loadAll(SHORES.north, null, latest => { data = latest; }, { tide: async () => { if (!tries++) throw new Error("offline"); return "new"; } }, [0, 0]);
  assert.deepEqual([tries, data.tide, data.errors], [2, "new", []]);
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
  assert.throws(() => readSurf({ issuanceTime: "2026-12-23T06:12:00+00:00", productText: SURF.replace("Oahu-", "Maui-") }, "North"), /no table/);
});

test("warnings come before advisories, and cancelled ones are dropped", () => {
  const row = (event, extra = {}) => ({ properties: { event, status: "Actual", messageType: "Alert", onset: "2026-12-23T06:00:00-10:00", ends: null,
    description: "...HEADLINE...\n\n* WHAT...Surf of\n20 feet.", instruction: "Stay out.", ...extra } });
  const { list } = readWarnings({ features: [row("Coastal Flood Statement"), row("High Surf Advisory"), row("High Surf Warning"), row("High Surf Watch", { messageType: "Cancel" })] });
  assert.deepEqual(list.map(w => w.event), ["High Surf Warning", "High Surf Advisory", "Coastal Flood Statement"]);
  assert.deepEqual(list[0], { event: "High Surf Warning", starts: "2026-12-23T16:00Z", ends: null, text: ["What: Surf of 20 feet.", "Stay out."] });
});
