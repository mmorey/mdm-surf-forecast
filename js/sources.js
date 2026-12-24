import { MOMENTS, parseBulletin, parseBuoy, parseSurfForecast, parseWarning, stamp } from "./parse.js";
import * as swells from "./swells.js";

// NDBC and NOMADS publish the same data, but they do not allow browser requests.
const CDIP = "https://thredds.cdip.ucsd.edu/thredds/dodsC/cdip/realtime";
const WAVE_MODEL = "https://noaa-gfs-bdp-pds.s3.amazonaws.com";
const MPH_PER_KMH = 0.621371;
const HOUR = 36e5;
const READINGS_PER_HOUR = 2;
export const HISTORY_HOURS = 48;
export const MIN_HEIGHT_FT = 0.3;

const mph = kmh => kmh == null ? null : kmh * MPH_PER_KMH;

async function request(url) {
  const response = await fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(45000) });
  if (!response.ok) throw Object.assign(new Error(`${response.status} from ${url}`), { status: response.status });
  return response;
}
const fetchJson = async url => (await request(url)).json();
const fetchText = async url => (await request(url)).text();

export async function loadBuoy({ cdip }, read = fetchText) {
  const file = `${CDIP}/${cdip}p1_rt.nc`;
  const count = Number((await read(`${file}.dds`)).match(/waveTime\[waveTime = (\d+)\]/)[1]);
  const rows = `[${Math.max(0, count - 1 - HISTORY_HOURS * READINGS_PER_HOUR)}:1:${count - 1}]`;
  const grid = name => `${name}.${name}${rows}`;
  const grids = ["waveEnergyDensity", ...MOMENTS].map(grid);
  return parseBuoy(await read(`${file}.ascii?waveTime${rows},waveFlagPrimary${rows},waveFrequency,${grids}`));
}

export async function loadForecast({ ndbc }, read = fetchText, now = Date.now()) {
  const run = 6 * HOUR;
  for (let back = 0; back < 6; back++) {
    const [day, hour] = new Date((Math.floor(now / run) - back) * run).toISOString().replaceAll("-", "").split(/[T:]/);
    try {
      return parseBulletin(await read(`${WAVE_MODEL}/gfs.${day}/${hour}/wave/station/bulls.t${hour}z/gfswave.${ndbc}.bull`));
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }
  throw new Error("no recent forecast bulletin found");
}

const worthShowing = found => found.filter(s => s.height >= MIN_HEIGHT_FT);

export function readBuoy({ records }) {
  let found;
  const spectra = records.map(({ time, ...spectrum }) => ({ time, ...swells.toStandardBands(spectrum) }));
  const history = spectra.map(({ time, freqs, density, directions, moments }) => {
    found = swells.split(freqs, density, directions, moments);
    return { time, height: swells.combine(found.map(s => s.height)), main: swells.longPeriodHeight(freqs, density), strongest: swells.strongestMain(found), swells: worthShowing(found) };
  });
  const { time, height } = history.at(-1), { freqs, density } = spectra.at(-1);
  return { time, height, swells: worthShowing(found), chop: swells.kindHeight(found, "chop"),
    spectrum: freqs.map((f, k) => ({ period: 1 / f, density: density[k] })), history };
}

// Waves bend around the island, so swells slightly outside the open arc still arrive.
const BEND_DEG = 30;
const crossesLand = (direction, [from, to]) => (direction - from + BEND_DEG + 720) % 360 > (to - from + 360) % 360 + 2 * BEND_DEG;

/** The global wave model is too coarse to see Oahu, so it lists groundswell that the island blocks. Leave that out.
 * Shorter waves form in local wind on every side, and dropping them makes the total height jump. */
export function readForecast({ cycle, hours }, open_sea = [0, 359]) {
  return { cycle, hours: hours.map(hour => {
    const blocked = hour.swells.filter(s => swells.kind(s.period) === "main" && crossesLand(s.direction, open_sea));
    const metres = Math.sqrt(Math.max(0, hour.metres ** 2 - blocked.reduce((total, s) => total + s.metres ** 2, 0)));
    const found = hour.swells.filter(s => !blocked.includes(s)).map(({ metres, period, direction }) => {
      const height = metres * swells.FEET;
      return { height, period, energy: swells.energyKj(height, period), direction, kind: swells.kind(period) };
    });
    return { time: hour.time, height: metres * swells.FEET, swells: swells.rank(found), main: swells.kindHeight(found, "main"), strongest: swells.strongestMain(found) };
  }) };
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
function hourly({ values }) {
  const hours = new Map();
  for (const { validTime, value } of values) {
    const [start, duration] = validTime.split("/");
    const [, days, length] = duration.match(/^P(?:(\d+)D)?(?:T(\d+)H)?$/);
    for (let k = 0; k < (days ?? 0) * 24 + Number(length ?? 0); k++) hours.set(Date.parse(start) + k * HOUR, value);
  }
  return hours;
}

export function readWindForecast({ properties: p }) {
  const [speed, gust, direction] = [p.windSpeed, p.windGust, p.windDirection].map(hourly);
  const hours = [...speed].filter(([, v]) => v != null).sort(([a], [b]) => a - b)
    .map(([t, v]) => ({ time: stamp(t), speed: mph(v), gust: mph(gust.get(t)), direction: direction.get(t) ?? null }));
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

export const readSurf = ({ issuanceTime, productText }, facing) => ({ issued: stamp(issuanceTime), ...parseSurfForecast(productText, facing) });

function tideUrl({ id }) {
  const day = offset => new Date(Date.now() + offset * 24 * HOUR).toISOString().slice(0, 10).replaceAll("-", "");
  return "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?" + new URLSearchParams({ product: "predictions", interval: "hilo",
    datum: "MLLW", units: "english", time_zone: "gmt", format: "json", station: id, begin_date: day(-4), end_date: day(9) });
}

const loadWind = async ({ id, rows }) => readObservations(await fetchJson(`https://api.weather.gov/stations/${id}/observations?limit=${rows}`));

export const sourcesFor = ({ buoy, beach, winds, tide, facing }) => ({
  buoy: async () => readBuoy(await loadBuoy(buoy)),
  forecast: async () => readForecast(await loadForecast(buoy), buoy.open_sea),
  wind: () => loadWind(winds[0]),
  second_wind: () => loadWind(winds[1]),
  wind_forecast: async () => readWindForecast(await fetchJson(`https://api.weather.gov/gridpoints/${beach.wind_grid}`)),
  tide: async () => readTides(await fetchJson(tideUrl(tide))),
  surf_warnings: async () => readWarnings(await fetchJson(`https://api.weather.gov/alerts/active?point=${beach.point}`)),
  surf_heights: async () => readSurf(await fetchJson("https://api.weather.gov/products/types/SRF/locations/HFO/latest"), facing),
});

const labelOf = (name, station) => name === "second_wind" ? `${station.winds[1].name} wind` : name.replace("_", " ");

/** Phones cut connections when a page goes to the background, so one failure is not worth reporting. */
async function withRetries(load, waits) {
  for (const wait of waits) {
    try {
      return await load();
    } catch (error) {
      if (error.name === "TimeoutError") throw error;
      await new Promise(resolve => setTimeout(resolve, wait));
    }
  }
  return load();
}

/**
 * Load every source, and call `show` with the data so far at the start and after each source answers.
 * A source that fails keeps its value from `last`.
 */
export async function loadAll(station, last, show, sources = sourcesFor(station), waits = [2000, 8000]) {
  const names = Object.keys(sources), pending = new Set(names), errors = [];
  const data = { station, pending, errors };
  for (const name of names) data[name] = last?.[name] ?? null;
  show(data);
  await Promise.all(names.map(async name => {
    try {
      data[name] = await withRetries(sources[name], waits);
    } catch (reason) {
      console.warn(name, reason);
      errors.push(`NOAA ${labelOf(name, station)} data could not be updated.`);
    }
    pending.delete(name);
    show(data);
  }));
}
