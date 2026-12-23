import { parseBulletin, parseBuoy, parseSurfForecast, parseWarning, stamp } from "./parse.js";
import * as swells from "./swells.js";

export const STATION = {
  id: "51201", cdip: "106p1", name: "North Shore, Oahu", timezone: "Pacific/Honolulu", beach_faces: 315,
  wind_station: { id: "KFWH1", name: "Kii", from_bay: "8 miles northeast" }, mokuleia: { id: "039HE", name: "Mokuleia", from_bay: "12 miles west" }, wind_grid: "HFO/145,160", point: "21.642,-158.066",
  tide_station: { id: "1612668", name: "Haleiwa", miles: 4 },
};

// NDBC and NOMADS publish the same data, but they do not allow browser requests.
const CDIP = `https://thredds.cdip.ucsd.edu/thredds/dodsC/cdip/realtime/${STATION.cdip}_rt.nc`;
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

export async function loadBuoy(read = fetchText) {
  const count = Number((await read(`${CDIP}.dds`)).match(/waveTime\[waveTime = (\d+)\]/)[1]);
  const rows = `[${Math.max(0, count - 1 - HISTORY_HOURS * READINGS_PER_HOUR)}:1:${count - 1}]`;
  const grid = name => `${name}.${name}${rows}`;
  return parseBuoy(await read(`${CDIP}.ascii?waveTime${rows},waveFlagPrimary${rows},waveFrequency,${grid("waveEnergyDensity")},${grid("waveMeanDirection")}`));
}

export async function loadForecast(read = fetchText, now = Date.now()) {
  const run = 6 * HOUR;
  for (let back = 0; back < 6; back++) {
    const [day, hour] = new Date((Math.floor(now / run) - back) * run).toISOString().replaceAll("-", "").split(/[T:]/);
    try {
      return parseBulletin(await read(`${WAVE_MODEL}/gfs.${day}/${hour}/wave/station/bulls.t${hour}z/gfswave.${STATION.id}.bull`));
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }
  throw new Error("no recent forecast bulletin found");
}

const worthShowing = found => found.filter(s => s.height >= MIN_HEIGHT_FT);

export function readBuoy({ records }) {
  let found;
  const history = records.map(({ time, freqs, density, directions }) => {
    found = swells.split(freqs, density, directions);
    return { time, height: swells.combine(found.map(s => s.height)), main: swells.longPeriodHeight(freqs, density), strongest: swells.strongestMain(found), swells: worthShowing(found) };
  });
  const { time, height } = history.at(-1), { freqs, density } = records.at(-1);
  return { time, height, swells: worthShowing(found), chop: swells.kindHeight(found, "chop"),
    spectrum: freqs.map((f, k) => ({ period: 1 / f, density: density[k] })), history };
}

export function readForecast({ cycle, hours }) {
  return { cycle, hours: hours.map(hour => {
    const found = hour.swells.map(({ metres, period, direction }) => {
      const height = metres * swells.FEET;
      return { height, period, energy: swells.energyKj(height, period), direction, kind: swells.kind(period) };
    });
    return { time: hour.time, height: hour.metres * swells.FEET, swells: swells.rank(found), main: swells.kindHeight(found, "main"), strongest: swells.strongestMain(found) };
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

export const readSurf = ({ issuanceTime, productText }) => ({ issued: stamp(issuanceTime), ...parseSurfForecast(productText) });

function tideUrl() {
  const day = offset => new Date(Date.now() + offset * 24 * HOUR).toISOString().slice(0, 10).replaceAll("-", "");
  return "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?" + new URLSearchParams({ product: "predictions", interval: "hilo",
    datum: "MLLW", units: "english", time_zone: "gmt", format: "json", station: STATION.tide_station.id, begin_date: day(-4), end_date: day(9) });
}

const loadWind = async ({ id }, limit) => readObservations(await fetchJson(`https://api.weather.gov/stations/${id}/observations?limit=${limit}`));

const LABELS = { mokuleia_wind: "Mokuleia wind" };
export const SOURCES = {
  buoy: async () => readBuoy(await loadBuoy()),
  forecast: async () => readForecast(await loadForecast()),
  wind: () => loadWind(STATION.wind_station, 100),
  mokuleia_wind: () => loadWind(STATION.mokuleia, 24),
  wind_forecast: async () => readWindForecast(await fetchJson(`https://api.weather.gov/gridpoints/${STATION.wind_grid}`)),
  tide: async () => readTides(await fetchJson(tideUrl())),
  surf_warnings: async () => readWarnings(await fetchJson(`https://api.weather.gov/alerts/active?point=${STATION.point}`)),
  surf_heights: async () => readSurf(await fetchJson("https://api.weather.gov/products/types/SRF/locations/HFO/latest")),
};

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
export async function loadAll(last, show, sources = SOURCES, waits = [2000, 8000]) {
  const names = Object.keys(sources), pending = new Set(names), errors = [];
  const data = { station: STATION, pending, errors };
  for (const name of names) data[name] = last?.[name] ?? null;
  show(data);
  await Promise.all(names.map(async name => {
    try {
      data[name] = await withRetries(sources[name], waits);
    } catch (reason) {
      console.warn(name, reason);
      errors.push(`NOAA ${LABELS[name] ?? name.replace("_", " ")} data could not be updated.`);
    }
    pending.delete(name);
    show(data);
  }));
}
