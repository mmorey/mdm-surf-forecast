import * as swells from "./swells.js";

export const STATION = {
  id: "51201", name: "North Shore, Oahu", timezone: "Pacific/Honolulu", beach_faces: 315,
  wind_station: { id: "KFWH1", name: "Kii", miles: 8 }, wind_grid: "HFO/145,160",
  tide_station: { id: "1612668", name: "Haleiwa", miles: 4 },
};

// NDBC and NOMADS do not allow browser requests. A GitHub Action copies their data to the `data` branch.
const COPIES = "https://raw.githubusercontent.com/mmorey/mdm-surf-forecast/data";
const MPH_PER_KMH = 0.621371;
const HOUR = 36e5;
export const HISTORY_HOURS = 48;
export const MIN_HEIGHT_FT = 0.3;

export const stamp = time => `${new Date(time).toISOString().slice(0, 16)}Z`;
const mph = kmh => kmh == null ? null : kmh * MPH_PER_KMH;

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(45000) });
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  return response.json();
}

export function readBuoy({ records }) {
  let found;
  const history = records.map(({ time, freqs, density, directions }) => {
    found = swells.split(freqs, density, directions);
    return { time, height: swells.combine(found.map(s => s.height)), main: swells.longPeriodHeight(freqs, density), strongest: swells.strongestMain(found) };
  });
  const { time, height } = history.at(-1), { freqs, density } = records.at(-1);
  return { time, height, swells: found.filter(s => s.height >= MIN_HEIGHT_FT), chop: swells.kindHeight(found, "chop"),
    spectrum: freqs.map((f, k) => ({ period: 1 / f, density: density[k] })), history };
}

export function readForecast({ cycle, hours }) {
  return { cycle, hours: hours.map(hour => {
    const found = hour.swells.map(s => ({ height: s.metres * swells.FEET, period: s.period, direction: s.direction, kind: swells.kind(s.period) }));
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

function tideUrl() {
  const day = offset => new Date(Date.now() + offset * 24 * HOUR).toISOString().slice(0, 10).replaceAll("-", "");
  return "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?" + new URLSearchParams({ product: "predictions", interval: "hilo",
    datum: "MLLW", units: "english", time_zone: "gmt", format: "json", station: STATION.tide_station.id, begin_date: day(-4), end_date: day(9) });
}

export const SOURCES = {
  buoy: async () => readBuoy(await fetchJson(`${COPIES}/buoy.json`)),
  forecast: async () => readForecast(await fetchJson(`${COPIES}/forecast.json`)),
  wind: async () => readObservations(await fetchJson(`https://api.weather.gov/stations/${STATION.wind_station.id}/observations?limit=100`)),
  wind_forecast: async () => readWindForecast(await fetchJson(`https://api.weather.gov/gridpoints/${STATION.wind_grid}`)),
  tide: async () => readTides(await fetchJson(tideUrl())),
};

/**
 * Load every source, and call `show` with the data so far at the start and after each source answers.
 * A source that fails keeps its value from `last`.
 */
export async function loadAll(last, show, sources = SOURCES) {
  const names = Object.keys(sources), pending = new Set(names), errors = [];
  const data = { station: STATION, pending, errors };
  for (const name of names) data[name] = last?.[name] ?? null;
  show(data);
  await Promise.all(names.map(async name => {
    try {
      data[name] = await sources[name]();
    } catch (reason) {
      console.warn(name, reason);
      errors.push(`NOAA ${name.replace("_", " ")} data could not be updated.`);
    }
    pending.delete(name);
    show(data);
  }));
}
