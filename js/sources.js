import { DAYS_BEFORE } from "./check.js";
import { expectedFromSamoa, OFFSHORE_BUOYS, OLDEST_HOURS, SAMOA, SAMOA_OLDEST_HOURS, shareFrom, swellsOnTheirWay } from "./offshore.js";
import { powerKw, powersOf } from "./waves.js";
import { averagePeriodUrl, buoyText, bulletinText, chainUrl, FROM_SAMOA, heightsText, helperPath, HISTORY, HISTORY_HOURS, ISLAND, LATEST, oceanStart, oceanUrl, THINNED, tideUrl, WAVE_NAMES, wavesUrl, WIND_MODELS, windUrl } from "./origins.js";
import { parseBulletin, parseBuoy, parseGrids, parseHeights, parseSpectra, parseSurfForecast, parseWarning, stamp } from "./parse.js";
import { cached, recall, recallEntry, remember } from "./store.js";
import * as swells from "./swells.js";
import { readSafeToSwim } from "./water.js";

// When our helper does not answer, this independent site passes on the advisories of the Department of Health.
const SAFE_TO_SWIM = "https://safetoswimhawaii.com/.netlify/functions/api";
// Our own helper on Cloudflare (worker/helper.js) keeps the slow sources ready, and passes on the offshore buoys of NDBC.
const HELPER = "https://ndbc.matthew-morey.workers.dev";
const MPH_PER_KMH = 0.621371;
const HOUR = 36e5, DAY = 24 * HOUR;
export const MIN_HEIGHT_FT = 0.3;

const mph = kmh => kmh == null ? null : kmh * MPH_PER_KMH;

async function request(url, patience = 45000) {
  const response = await fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(patience) });
  if (!response.ok) throw Object.assign(new Error(`${response.status} from ${url}`), { status: response.status });
  return response;
}
const fetchJson = async url => (await request(url)).json();
const fetchText = async (url, patience) => (await request(url, patience)).text();
const fetchBytes = async url => (await request(url)).arrayBuffer();

const HELPER_PATIENCE_MS = 10000, HELPER_REST_MS = 10 * 60 * 1000;
let helperBackAt = 0;
/** Ask our helper first. When it fails or its reply is no good, ask the source itself, so that the site does not depend on the helper. */
async function helped(path, how, understand, direct) {
  if (Date.now() >= helperBackAt) try {
    return understand(await (await request(HELPER + path, HELPER_PATIENCE_MS))[how]());
  } catch (error) {
    console.warn("helper", path, error);
    // The helper answers 502 when only the source has a fault.
    if (error.status !== 502) helperBackAt = Date.now() + HELPER_REST_MS;
  }
  return understand(await direct());
}

export const loadBuoy = async ({ cdip }, read = fetchText, part = HISTORY) => parseBuoy(await buoyText(cdip, part, read));
// A reading normally reaches us 30 to 90 minutes after the buoy took it.
const BUOY_LATE_MS = 2 * HOUR;
const LATE_PATIENCE_MS = 5000;
const newestOf = ({ records }) => Date.parse(records.at(-1).time);
async function loadBuoyFast({ cdip }, part) {
  const buoy = await helped(helperPath.buoy(cdip, part), "text", parseBuoy, () => buoyText(cdip, part, fetchText));
  if (Date.now() - newestOf(buoy) <= BUOY_LATE_MS) return buoy;
  // The helper gives its last copy when CDIP does not answer it, but CDIP can still answer the browser.
  try {
    const own = parseBuoy(await buoyText(cdip, part, url => fetchText(url, LATE_PATIENCE_MS)));
    return newestOf(own) >= newestOf(buoy) ? own : buoy;
  } catch (error) {
    console.warn("buoy", cdip, error);
    return buoy;
  }
}

const loadHeights = async ({ cdip }, hours) => parseHeights(await heightsText(cdip, hours, fetchText));

export const loadForecast = async ({ ndbc }, read = fetchText, now = Date.now()) => parseBulletin(await bulletinText(ndbc, read, now));
const loadForecastFast = ({ ndbc }) => helped(helperPath.forecast(ndbc), "text", parseBulletin, () => bulletinText(ndbc, fetchText, Date.now()));

/** `area` is west, south, east, north in degrees. */
export const loadWaves = async (area, names = WAVE_NAMES, read = fetchBytes, now = Date.now()) => readWaves(parseGrids(await read(wavesUrl(area, names, now))), now);
const loadWavesFast = area => helped(helperPath.waves(area), "arrayBuffer", bytes => readWaves(parseGrids(bytes)), () => fetchBytes(wavesUrl(area, WAVE_NAMES, Date.now())));

export function readWaves({ shgt, pdir, pper }, now = Date.now()) {
  // Our helper can still have a reply from before it asked for the period. The status sends the page to the source, without a rest for the helper.
  if (!pper) throw Object.assign(new Error("the reply has no wave period"), { status: 502 });
  const times = shgt.time.map(t => t * 1000);
  if (times.at(-1) < now) throw new Error("the nearshore wave model has not run recently");
  return { times, lats: shgt.latitude, lons: shgt.longitude.map(lon => lon - 360), heights: shgt.values, directions: pdir.values, periods: pper.values };
}

// The model runs once a day and its server is small, so the pages share one reply and do not ask again for a while.
const WAVES_KEEP_MS = 2 * HOUR;
const keptMap = (key, load) => Object.assign(() => cached(key, WAVES_KEEP_MS, load), { saved: () => recallEntry(key, SAVED_MS) });

const MPH_PER_MS = 2.236936;
const windOf = (east, north) => ({ speeds: east.map((u, k) => Math.hypot(u, north[k]) * MPH_PER_MS), directions: east.map((u, k) => (Math.atan2(-u, -north[k]) * 180 / Math.PI + 360) % 360) });

export function readWindMap({ Uwind, Vwind }, now = Date.now()) {
  const times = Uwind.time.map(t => t * 1000);
  if (times.at(-1) < now) throw new Error("the wind model has not run recently");
  return { times, lats: Uwind.latitude, lons: Uwind.longitude, ...windOf(Uwind.values, Vwind.values) };
}

/** The wind of both models, or of the one that answers. */
async function loadWindMap() {
  const found = {};
  let problem;
  for (const model of Object.keys(WIND_MODELS)) try {
    found[model] = await helped(helperPath.wind(model), "arrayBuffer", bytes => readWindMap(parseGrids(bytes)), () => fetchBytes(windUrl(model, Date.now())));
  } catch (error) { problem = error; }
  if (!Object.keys(found).length) throw problem;
  return found;
}

/** The power at the points of `waves`. Only the average periods are new, because the page has the heights. */
export const loadWavePower = async (area, waves, read = fetchBytes, now = Date.now()) => readWavePower(parseGrids(await read(averagePeriodUrl(area, now))), waves);
const loadWavePowerFast = (area, waves) => helped(helperPath.averagePeriod(area), "arrayBuffer", bytes => readWavePower(parseGrids(bytes), waves), () => fetchBytes(averagePeriodUrl(area, Date.now())));
function readWavePower({ mper }, { times, lats, lons, heights }) {
  const average = { times: mper.time.map(t => t * 1000), lats: mper.latitude, lons: mper.longitude.map(lon => lon - 360), periods: mper.values };
  return { times, lats, lons, powers: powersOf({ times, lats, lons, heights }, average) };
}

/** The waves, their power and the wind of a map. Each waits for the one before, because the server of PacIOOS gets one request at a time. */
function mapSources(area) {
  let wavesDone, windDone;
  const wavesReady = new Promise(resolve => { wavesDone = resolve; }), windReady = new Promise(resolve => { windDone = resolve; }), wavesKey = `waves ${area} ${WAVE_NAMES}`;
  const waves = keptMap(wavesKey, () => loadWavesFast(area)), wind = keptMap("wind map", loadWindMap);
  const power = keptMap(`wave power ${area}`, async () => {
    const kept = await recall(wavesKey, SAVED_MS);
    if (!kept) throw new Error("no waves to calculate the power from");
    return loadWavePowerFast(area, kept);
  });
  return { waves: Object.assign(() => waves().finally(wavesDone), waves), wind_map: Object.assign(() => wavesReady.then(wind).finally(windDone), wind),
    wave_power: Object.assign(() => windReady.then(power), power) };
}

export const loadPacific = async (read = fetchBytes, now = Date.now()) => readPacific(parseGrids(await read(oceanUrl("heights", oceanStart(now)))), now);
function readPacific({ Thgt }, now = Date.now()) {
  const times = Thgt.time.map(t => t * 1000);
  if (times.at(-1) < now) throw new Error("the ocean wave model has not run recently");
  return { times, lats: Thgt.latitude, lons: Thgt.longitude, heights: Thgt.values };
}

/** The directions that the strongest waves come from, and their periods, at the times of the heights. */
export const loadPacificDirections = async ({ times }, read = fetchBytes) => readPacificDirections(parseGrids(await read(oceanUrl("directions", times[0]))));
const readPacificDirections = ({ Tdir, Tper }) => ({ lats: Tdir.latitude, lons: Tdir.longitude, directions: Tdir.values, periods: Tper.values });

/** Wind and air pressure over the Pacific, at the times of the wave heights. */
export const loadStorms = async ({ times }, read = fetchBytes) => readStorms(parseGrids(await read(oceanUrl("storms", times[0]))));
function readStorms({ ugrd10m, vgrd10m, prmslmsl }) {
  const { time, latitude, longitude } = prmslmsl, rows = latitude.length, columns = longitude.length;
  // The rows run from north to south, and the maps read them from south to north.
  const northUp = values => values.map((_, k) => {
    const step = Math.floor(k / (rows * columns)), row = Math.floor(k / columns) % rows;
    return values[(step * rows + rows - 1 - row) * columns + k % columns];
  });
  const [east, north, pressures] = [ugrd10m, vgrd10m, prmslmsl].map(grid => northUp(grid.values));
  return { times: time.map(t => t * 1000), lats: [...latitude].reverse(), lons: longitude, pressures: pressures.map(pascals => pascals / 100),
    ...windOf(east, north) };
}

let lastTurn = Promise.resolve();
/** The maps that load when the reader asks for them take turns, because the server of PacIOOS gets one request at a time. */
function inTurn(load) {
  const turn = lastTurn.then(load);
  lastTurn = turn.catch(() => {});
  return turn;
}
const oceanFast = (fields, start, read) => inTurn(() => helped(helperPath.ocean(fields, start), "arrayBuffer", bytes => read(parseGrids(bytes)), () => fetchBytes(oceanUrl(fields, start))));

const keep = (key, load) => cached(key, WAVES_KEEP_MS, () => withRetries(load, RETRY_WAITS));
const orSaved = (load, key) => load().catch(async error => await recall(key, SAVED_MS) ?? Promise.reject(error));
/** A layer of the Pacific at the steps from `from`. `ends` is the last step of the waves. A new model run ends a day later, and then the kept layer is too old. */
async function oceanLayer(name, fields, read, { from, ends }) {
  const step = 12 * HOUR, key = `${name} ${from % step / HOUR}`, kept = await recall(key, SAVED_MS);
  if (kept?.from === from && Math.abs(kept.ends - ends) < step) return kept;
  const latest = await withRetries(() => oceanFast(fields, from, read), RETRY_WAITS), value = { ...latest, from, ends };
  remember(key, value);
  return value;
}
/** The heights at the steps around now, or at the steps from `other.from` in the same model run. */
export const pacificWaves = other => other ? oceanLayer("pacific heights", "heights", grids => readPacific(grids), other)
  : orSaved(() => keep("pacific", () => oceanFast("heights", oceanStart(Date.now()), grids => readPacific(grids))), "pacific");
const alongside = (name, fields, read) => ({ times }) => oceanLayer(name, fields, read, { from: times[0], ends: times.at(-1) });
export const pacificDirections = alongside("pacific directions", "directions", readPacificDirections);
/** The period of the strongest waves, at every point of the heights. */
export const pacificPeriods = alongside("pacific periods", "periods", ({ Tper }) => ({ lats: Tper.latitude, lons: Tper.longitude, periods: Tper.values }));
/** The power of the swell and of the wind waves together, because each has its own period. A point can have only one of them. */
export const loadPacificPower = async ({ times }, read = fetchBytes) => readPacificPower(parseGrids(await read(oceanUrl("power", times[0]))));
function readPacificPower({ shgt, sper, whgt, wper }) {
  const part = (heights, periods, k) => heights.values[k] >= 0 && periods.values[k] > 0 ? powerKw(heights.values[k], periods.values[k]) : null;
  const powers = shgt.values.map((_, k) => {
    const swell = part(shgt, sper, k), wind = part(whgt, wper, k);
    return swell == null && wind == null ? NaN : swell + wind;
  });
  return { lats: shgt.latitude, lons: shgt.longitude, powers };
}
export const pacificPower = alongside("pacific power", "power", readPacificPower);

const readChain = {
  waves: ({ Thgt, Tdir, Tper }) => readWaves({ shgt: Thgt, pdir: Tdir, pper: Tper }),
  wind: grids => ({ hawaii: readWindMap(grids) }),
  power: grids => {
    const { lons, ...power } = readPacificPower(grids);
    return { ...power, times: grids.shgt.time.map(t => t * 1000), lons: lons.map(lon => lon - 360) };
  },
};
const loadChain = fields => keptMap(`islands ${fields}`, () => inTurn(() => helped(helperPath.chain(fields), "arrayBuffer", bytes => readChain[fields](parseGrids(bytes)), () => fetchBytes(chainUrl(fields, Date.now())))));
/** The waves, wind and power around all islands, with the same names and shapes as on the map of Oahu. */
export const chainSources = () => ({ waves: loadChain("waves"), wind_map: loadChain("wind"), wave_power: loadChain("power") });

export const pacificStorms = alongside("pacific storms", "storms", readStorms);

/** What the buoy measured in the last 5 days, and the forecasts from 1, 3 and 5 days ago. */
export const forecastCheck = buoy => keep(`check ${buoy.cdip}`, async () => {
  const now = Date.now(), days = DAYS_BEFORE.at(-1);
  const [measured, ...runs] = await Promise.all([loadHeights(buoy, days * 24 + 1), ...DAYS_BEFORE.map(async before =>
    ({ days: before, ...readForecast(await loadForecast(buoy, fetchText, now - before * 24 * HOUR), buoy) }))]);
  return { measured, runs };
});

/** The power of all waves together, and the part from groundswell. */
const powersIn = (waves, share) => {
  const total = some => some.reduce((sum, { height, period }) => sum + powerKw(height / swells.FEET, period, share), 0);
  return { power: total(waves), main_power: total(waves.filter(({ period }) => swells.kind(period) === "main")) };
};
const worthShowing = found => found.filter(s => s.height >= MIN_HEIGHT_FT);

export function readBuoy({ records, water = null }) {
  let found;
  const spectra = records.map(({ time, ...spectrum }) => ({ time, ...swells.toStandardBands(spectrum) }));
  const history = spectra.map(({ time, freqs, density, directions, moments }) => {
    found = swells.split(freqs, density, directions, moments);
    return { time, height: swells.combine(found.map(s => s.height)), main: swells.longPeriodHeight(freqs, density), strongest: swells.strongestMain(found), swells: worthShowing(found),
      // Each band counts with its own period, so this needs no share for the period at the peak.
      ...powersIn(swells.bandDetails(freqs, density, directions), 1) };
  });
  const { time, height } = history.at(-1), { freqs, density, directions } = spectra.at(-1);
  return { time, height, swells: worthShowing(found), chop: swells.kindHeight(found, "chop"),
    spectrum: swells.bandDetails(freqs, density, directions), water, history };
}

// Waves bend around the island, so swells slightly outside the open arc still arrive.
const BEND_DEG = 30;
const crossesLand = (direction, [from, to]) => (direction - from + BEND_DEG + 720) % 360 > (to - from + 360) % 360 + 2 * BEND_DEG;

/** The global wave model is too coarse to see Oahu, so it lists groundswell that the island blocks. Leave that out.
 * Shorter waves form in local wind on every side, so they stay, lowered by `lee_share` at a shore that has it. */
export function readForecast({ cycle, hours }, { open_sea = [0, 359], lee_share = 1 } = {}) {
  return { cycle, hours: hours.map(hour => {
    const blocked = hour.swells.filter(s => swells.kind(s.period) === "main" && crossesLand(s.direction, open_sea));
    const arriving = hour.swells.map(s => ({ ...s, metres: blocked.includes(s) ? 0 : s.metres * shareFrom(lee_share, s.direction) }));
    const metres = Math.sqrt(Math.max(0, hour.metres ** 2 - hour.swells.reduce((total, s, i) => total + s.metres ** 2 - arriving[i].metres ** 2, 0)));
    const found = arriving.filter(s => s.metres > 0).map(({ metres, period, direction }) => {
      const height = metres * swells.FEET;
      return { height, period, energy: swells.energyKj(height, period), direction, kind: swells.kind(period) };
    });
    return { time: hour.time, height: metres * swells.FEET, swells: swells.rank(found), main: swells.kindHeight(found, "main"), strongest: swells.strongestMain(found), ...powersIn(found) };
  }) };
}

/** The groundswells that pass a buoy northwest of Kauai on their way to this shore. The second buoy stands in when the first has nothing new. */
export async function loadOffshore({ at, open_sea }, read = fetchJson, now = Date.now()) {
  for (const { id, at: from } of OFFSHORE_BUOYS) {
    try {
      const records = parseSpectra(await read(HELPER + helperPath.offshore(id)));
      if (now - records.at(-1).t > OLDEST_HOURS * HOUR) throw new Error(`buoy ${id} has no new readings`);
      const found = swellsOnTheirWay(records, from, at);
      return { id, ...found, swells: found.swells.filter(s => !crossesLand(s.direction, open_sea)) };
    } catch (error) {
      console.warn("offshore", error);
    }
  }
  throw new Error("no offshore buoy answered");
}

/** The south swells that passed Samoa in the last days and are still on their way to this shore. */
export function readSamoa({ records }, { at }, share, now = Date.now()) {
  if (now - Date.parse(records.at(-1).time) > SAMOA_OLDEST_HOURS * HOUR) throw new Error("the buoy at Samoa has no new readings");
  return expectedFromSamoa(records, at, share, now);
}

export function readObservations({ features }) {
  const rows = features.map(f => f.properties).filter(p => p.windSpeed.value != null)
    .map(p => ({ t: Date.parse(p.timestamp), speed: mph(p.windSpeed.value), gust: mph(p.windGust.value), direction: p.windSpeed.value ? p.windDirection.value : null }))
    .sort((a, b) => a.t - b.t);
  if (!rows.length) throw new Error("station reported no wind");
  const start = rows.at(-1).t - HISTORY_HOURS * HOUR;
  return { history: rows.filter(r => r.t >= start).map(({ t, ...values }) => ({ time: stamp(t), ...values })) };
}

/** Expand values such as "2026-12-22T10:00:00+00:00/P1DT6H" to one value per hour. */
function hourly({ values } = { values: [] }) {
  const hours = new Map();
  for (const { validTime, value } of values) {
    const [start, duration] = validTime.split("/");
    const [, days, length] = duration.match(/^P(?:(\d+)D)?(?:T(\d+)H)?$/);
    for (let k = 0; k < (days ?? 0) * 24 + Number(length ?? 0); k++) hours.set(Date.parse(start) + k * HOUR, value);
  }
  return hours;
}

export function readWindForecast({ properties: p }) {
  const [speed, gust, direction, clouds, celsius, rain] = [p.windSpeed, p.windGust, p.windDirection, p.skyCover, p.temperature, p.probabilityOfPrecipitation].map(layer => hourly(layer));
  const hours = [...speed].filter(([, v]) => v != null).sort(([a], [b]) => a - b)
    .map(([t, v]) => ({ time: stamp(t), speed: mph(v), gust: mph(gust.get(t)), direction: direction.get(t) ?? null,
      clouds: clouds.get(t) ?? null, celsius: celsius.get(t) ?? null, rain: rain.get(t) ?? null }));
  if (!hours.length) throw new Error("wind forecast has no hours");
  return { updated: stamp(p.updateTime), hours };
}

export function readTides({ predictions }) {
  if (!(predictions?.length >= 2)) throw new Error("no tide predictions");
  return { turns: predictions.map(p => ({ time: `${p.t.replace(" ", "T")}Z`, height: Number(p.v), high: p.type === "H" })) };
}

const URGENCY = ["Warning", "Watch", "Advisory"];
const rankOf = ({ event }) => URGENCY.findIndex(word => event.endsWith(word)) + 1 || URGENCY.length + 1;

export function readWarnings({ features }) {
  return { list: features.map(f => f.properties).filter(p => p.status === "Actual" && p.messageType !== "Cancel").map(parseWarning).sort((a, b) => rankOf(a) - rankOf(b)) };
}

// `at` is when the Department of Health last answered.
const loadBrownWater = () => helped(helperPath.brownWater, "json", water => water, async () => ({ at: Date.now(), list: readSafeToSwim(await fetchJson(SAFE_TO_SWIM)) }));

export const readSurf = ({ issuanceTime, productText }, facing) => ({ issued: stamp(issuanceTime), ...parseSurfForecast(productText, facing) });

const TIDE_DAYS = [-4, 10];
/** The tides of a station from 4 days ago to 9 days ahead. A kept reply covers more days, and the charts take their scale from all turns. */
export function readTidesNow(reply, now = Date.now()) {
  const [from, to] = TIDE_DAYS.map(days => (Math.floor(now / DAY) + days) * DAY), { turns } = readTides(reply), within = turns.filter(({ time }) => Date.parse(time) >= from && Date.parse(time) < to);
  // A reply that ends too early sends the page to NOAA, without a rest for the helper.
  if (!turns.some(({ time }) => Date.parse(time) >= to - DAY)) throw Object.assign(new Error("the tides end too early"), { status: 502 });
  return { turns: within };
}
const loadTides = ({ id }) => helped(helperPath.tide(id), "json", reply => readTidesNow(reply), () => fetchJson(tideUrl(id, Date.now())));

const loadWind = async ({ id, rows }) => readObservations(await fetchJson(`https://api.weather.gov/stations/${id}/observations?limit=${rows}`));

export const sourcesFor = ({ buoy, beach, winds, tide, facing, map, offshore_share, samoa_share }) => ({
  buoy: async () => readBuoy(await loadBuoyFast(buoy, HISTORY)),
  forecast: async () => readForecast(await loadForecastFast(buoy), buoy),
  wind: () => loadWind(winds[0]),
  second_wind: () => loadWind(winds[1]),
  wind_forecast: async () => readWindForecast(await fetchJson(`https://api.weather.gov/gridpoints/${beach.wind_grid}`)),
  tide: () => loadTides(tide),
  surf_warnings: async () => readWarnings(await fetchJson(`https://api.weather.gov/alerts/active?point=${beach.point}`)),
  surf_heights: async () => readSurf(await fetchJson("https://api.weather.gov/products/types/SRF/locations/HFO/latest"), facing),
  brown_water: loadBrownWater,
  ...mapSources(map.model),
  ...(offshore_share ? { offshore: () => loadOffshore(buoy) } : {}),
  ...(samoa_share ? { samoa: async () => readSamoa(await loadBuoyFast(SAMOA, FROM_SAMOA), buoy, samoa_share) } : {}),
});

const LATEST_ROWS = 12;

const forEach = (shores, name, load) => Object.values(shores).map(shore => [`${shore.key}_${name}`, () => load(shore)]);

/** Only the newest values, for the page that shows every shore. */
export function overviewSources(shores) {
  const all = Object.values(shores), each = (name, load) => forEach(shores, name, load);
  return Object.fromEntries([
    ...Object.entries(mapSources(ISLAND)),
    ["surf_heights", async () => {
      const product = await fetchJson("https://api.weather.gov/products/types/SRF/locations/HFO/latest");
      return Object.fromEntries(all.map(({ key, facing }) => [key, readSurf(product, facing)]));
    }],
    ["brown_water", loadBrownWater],
    ...each("buoy", async ({ buoy }) => readBuoy(await loadBuoyFast(buoy, LATEST))),
    ...each("wind", ({ winds: [station] }) => loadWind({ ...station, rows: Math.min(station.rows, LATEST_ROWS) })),
    ...each("warnings", async ({ beach }) => readWarnings(await fetchJson(`https://api.weather.gov/alerts/active?point=${beach.point}`))),
  ]);
}

/** The past and the future of every shore, for the time slider on the overview. */
export function timeSources(shores) {
  const each = (name, load) => forEach(shores, name, load);
  return Object.fromEntries([
    ...each("buoy", async ({ buoy }) => readBuoy(await loadBuoyFast(buoy, THINNED))),
    ...each("forecast", async ({ buoy }) => readForecast(await loadForecastFast(buoy), buoy)),
    ...each("wind", ({ winds: [station] }) => loadWind(station)),
    ...each("wind_forecast", async ({ beach }) => readWindForecast(await fetchJson(`https://api.weather.gov/gridpoints/${beach.wind_grid}`))),
  ]);
}

/** Join the warnings of every shore, so that one for several shores shows once. Their texts differ a little, so each paragraph shows once too. */
export function joinWarnings(byShore) {
  const joined = new Map();
  for (const [name, { list }] of byShore) for (const { text, ...warning } of list) {
    const key = JSON.stringify([warning.event, warning.ends]), found = joined.get(key) ?? { ...warning, text: new Set(), shores: new Set() };
    text.forEach(p => found.text.add(p));
    found.shores.add(name.toLowerCase());
    joined.set(key, found);
  }
  return [...joined.values()].sort((a, b) => rankOf(a) - rankOf(b)).map(({ shores, text, ...warning }) =>
    ({ ...warning, text: [...text], where: shores.size === byShore.length ? "for all shores" : `for the ${[...shores].join(" and ")}` }));
}

const labelOf = (name, station) => name === "waves" ? "PacIOOS nearshore wave" : name === "wave_power" ? "PacIOOS wave power" : name === "wind_map" ? "PacIOOS wind model" : name === "brown_water" ? "Brown water advisory" : name === "offshore" ? "NOAA offshore buoy" : name === "samoa" ? "American Samoa buoy" : `NOAA ${name === "second_wind" ? `${station.winds[1].name} wind` : name.replaceAll("_", " ")}`;

const RETRY_WAITS = [2000, 8000];
/** Phones cut connections when a page goes to the background, so one failure is not worth reporting. */
async function withRetries(load, waits) {
  for (const wait of waits) {
    try {
      return await load();
    } catch (error) {
      if (error.name === "TimeoutError" || navigator.onLine === false) throw error;
      await new Promise(resolve => setTimeout(resolve, wait));
    }
  }
  return load();
}

// Surf forecasts name their days "Today" and "Tonight", so older data could be wrong as well as old.
const LAST_VISIT_MS = HOUR;
// Without an answer from a source, an older value is better than nothing, when the page says how old it is.
const SAVED_MS = 24 * HOUR, SAVED_AFTER_MS = 3000;
// A warning must never come from an earlier visit. The maps have their own, longer limit.
const LAST_VISIT_LEAVES_OUT = /warnings$|^brown_water$|^waves$|^wave_power$|^wind_map$/;
const visitKey = (page, name) => LAST_VISIT_LEAVES_OUT.test(name) ? null : `${page} ${name}`;

const PRELOAD_KEEP_MS = HOUR / 2;
/** Load the data of the shore pages ahead of the first tap. A shore page loads new values itself, so a failure here does not matter. */
export async function preloadShores(shores, sourcesOf = sourcesFor) {
  if (globalThis.navigator?.connection?.saveData) return;
  await Promise.allSettled(Object.values(shores).flatMap(shore => Object.entries(sourcesOf(shore)).map(async ([name, load]) => {
    const key = visitKey(shore.key, name);
    if (key && !await recallEntry(key, PRELOAD_KEEP_MS)) await remember(key, await load());
  })));
}

/**
 * Load every source, and call `show` with the data so far at the start and after each source answers.
 * A source that fails keeps its value from `last`. With a `page` name and no `last`, the values from the last visit show until the new ones arrive.
 * `reached` tells whether any source answered, and `savedAt` is the time of the oldest value that stands in for a missing answer.
 */
export async function loadAll(station, last, show, { sources = sourcesFor(station), waits = RETRY_WAITS, page = null, savedAfter = SAVED_AFTER_MS } = {}) {
  const names = Object.keys(sources), pending = new Set(names), failed = new Set(), errors = [];
  const data = { station, pending, errors, reached: false, savedAt: null, times: { ...last?.times } };
  for (const name of names) data[name] = last?.[name] ?? null;
  const stored = name => page && visitKey(page, name);
  const showSoFar = (late = false) => {
    const old = names.filter(name => data[name] != null && data.times[name] && (failed.has(name) || late && pending.has(name))).map(name => data.times[name]);
    data.savedAt = old.length ? Math.min(...old) : null;
    show(data);
  };
  async function fill(wanted, entryOf) {
    await Promise.all(wanted.map(async name => {
      const entry = await entryOf(name);
      if (!entry || data[name] != null || !pending.has(name) && !failed.has(name)) return;
      data[name] = entry.value;
      data.times[name] = entry.at;
    }));
  }
  const savedEntry = name => sources[name].saved?.() ?? (stored(name) ? recallEntry(stored(name), SAVED_MS) : null);
  async function showLastVisit() {
    await fill(names.filter(stored), name => recallEntry(stored(name), LAST_VISIT_MS));
    showSoFar();
  }
  const start = page && !last ? showLastVisit() : showSoFar();
  const timer = page && !last ? setTimeout(async () => {
    await fill([...pending], savedEntry);
    if (pending.size) showSoFar(!data.reached);
  }, savedAfter) : null;
  await Promise.all([start, ...names.map(async name => {
    try {
      data[name] = await withRetries(sources[name], waits);
      data.times[name] = Date.now();
      if (!sources[name].saved) data.reached = true;
      if (stored(name)) remember(stored(name), data[name]);
    } catch (reason) {
      console.warn(name, reason);
      errors.push(`${labelOf(name, station)} data could not be updated.`);
      failed.add(name);
      if (page) await fill([name], savedEntry);
    }
    pending.delete(name);
    showSoFar();
  })]);
  clearTimeout(timer);
  return data;
}
