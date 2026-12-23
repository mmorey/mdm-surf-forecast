import assert from "node:assert/strict";
import { test } from "node:test";
import { loadAll, loadBuoy, loadForecast, readForecast, readObservations, readTides, readWindForecast } from "../js/sources.js";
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

waveMeanDirection.waveMeanDirection[3][2]
[0], -999.99, 340.5
[1], 1.0, 1.0
[2], 338.0, 341.0

`;
const BULLETIN = ` Cycle    : 20261231 23 UTC
 | 31 23 | 1.67  4   |   1.13 10.6 180 | * 0.99  6.4 233 |                 |
 |  1  0 | 1.69  4   |   1.22 17.0 140 |                 |                 |
`;

test("buoy spectra skip bad readings and missing directions", () => {
  assert.deepEqual(parseBuoy(SPECTRA).records, [
    { time: "2026-12-22T22:00Z", freqs: [0.045, 0.05], density: [0.4, 1.529], directions: [null, 340.5] },
    { time: "2026-12-22T23:00Z", freqs: [0.045, 0.05], density: [0.5, 1.25], directions: [338, 341] }]);
});

test("buoy request covers the last two days", async () => {
  const urls = [];
  await loadBuoy(async url => { urls.push(url); return url.endsWith(".dds") ? "    Int32 waveTime[waveTime = 10275];" : SPECTRA; });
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
  assert.equal((await loadForecast(read, Date.UTC(2027, 0, 1, 3))).cycle, "2026-12-31T23:00Z");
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
  await loadAll({ buoy: "old", wind_forecast: "old" }, latest => { data = latest; }, sources, []);
  assert.deepEqual([data.buoy, data.wind_forecast, data.tide], ["new", "old", null]);
  assert.deepEqual(data.errors, ["NOAA wind forecast data could not be updated.", "NOAA tide data could not be updated."]);
});

test("a slow source does not hold back the others", async () => {
  let answer, data;
  const sources = { wind: () => new Promise(resolve => { answer = resolve; }), tide: async () => "new" };
  const loading = loadAll(null, latest => { data = { ...latest, pending: [...latest.pending] }; }, sources);
  assert.deepEqual([data.tide, data.pending], [null, ["wind", "tide"]]);
  await new Promise(setImmediate);
  assert.deepEqual([data.wind, data.tide, data.pending], [null, "new", ["wind"]]);
  answer("late");
  await loading;
  assert.deepEqual([data.wind, data.pending], ["late", []]);
});

test("a source that fails once is tried again", async () => {
  let tries = 0, data;
  await loadAll(null, latest => { data = latest; }, { tide: async () => { if (!tries++) throw new Error("offline"); return "new"; } }, [0, 0]);
  assert.deepEqual([tries, data.tide, data.errors], [2, "new", []]);
});
