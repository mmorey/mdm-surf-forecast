// A Cloudflare Worker that keeps the slow sources ready for the site, and passes on two buoys of NDBC and the brown water advisories of the Department of Health, which do not allow browser requests.
import { averagePeriodUrl, buoyText, bulletinText, CHAIN_FIELDS, chainUrl, FROM_SAMOA, HEALTH_DEPARTMENT, helperPath, HISTORY, ISLAND, LATEST, OCEAN_FIELDS, OCEAN_SETS, oceanStart, oceanUrl, THINNED, TIDES_KEPT_DAYS, tideUrl, WAVE_NAMES, wavesUrl, WIND_MODELS, windUrl } from "../js/origins.js";
import { OFFSHORE_BUOYS, SAMOA } from "../js/offshore.js";
import { SHORES } from "../js/shores.js";
import { readHealthDepartment } from "../js/water.js";

const SITES = ["https://oahuswell.com", "https://www.oahuswell.com", "http://localhost:8051", "http://127.0.0.1:8051"];
const MINUTE = 60, HOUR = 60 * MINUTE, HOUR_MS = 36e5;
const BUOYS_TIMER = "25 * * * *";
// Each run stores a quarter of the maps and tides, because all of them took up to 31 ms of processor time and the free plan gives 10.
const MAPS_TIMER = "10,40 * * * *", MAPS_RUN_MS = HOUR_MS / 2, MAPS_RUNS = 4;
const buoys = Object.values(SHORES).map(shore => shore.buoy), areas = [ISLAND, ...Object.values(SHORES).map(shore => shore.map.model)];

async function request(url, headers = {}, signal = AbortSignal.timeout(25000)) {
  const reply = await fetch(url, { headers, signal });
  if (!reply.ok) throw Object.assign(new Error(`${reply.status} from ${url}`), { status: reply.status });
  return reply;
}
const text = async url => (await request(url)).text();
// The grids go through as a stream, because even a small change to all their values takes more than the 10 ms of the free plan.
const binary = async url => (await request(url, { "accept-encoding": "identity" })).body;

// The files hold 45 days, newest first. This is about 5 hours.
const SPECTRA_BYTES = 8000;
async function newestRows(id, extension) {
  const all = (await (await request(`https://www.ndbc.noaa.gov/data/realtime2/${id}.${extension}`, { range: `bytes=0-${SPECTRA_BYTES}` })).text()).slice(0, SPECTRA_BYTES);
  return all.slice(0, all.lastIndexOf("\n") + 1);
}
async function spectra(id) {
  const [density, directions] = await Promise.all([newestRows(id, "data_spec"), newestRows(id, "swdir")]);
  return JSON.stringify({ density, directions });
}

// The pages wait 10 seconds for a reply, and the kept copy must reach them in that time.
const BUOY_PATIENCE_MS = 5000, COPY_KEEP = MINUTE;
async function readings(cdip, part) {
  const signal = AbortSignal.timeout(BUOY_PATIENCE_MS), reply = await buoyText(cdip, part, async url => (await request(url, {}, signal)).text());
  if (!reply.startsWith("Dataset")) throw new Error("no buoy readings");
  return reply;
}
/** The last readings of each buoy, for when CDIP does not answer. They are 3 hours apart to save space, and end with the newest. */
const buoyCopies = new Map([...buoys.map(({ cdip }) => [cdip, THINNED]), [SAMOA.cdip, FROM_SAMOA]].map(([cdip, part]) =>
  [helperPath.buoy(cdip, part), { store: 24 * HOUR, load: () => readings(cdip, part) }]));

/** `keep` is how long Cloudflare's locations may repeat a reply. The timers put the routes with `store` in KEPT, for at most that long, because every location can read it.
 * The buoys are loaded on demand, so that a reading is never more than a few minutes late. Their `copy` is only for when CDIP does not answer. */
const routes = new Map([
  ...OFFSHORE_BUOYS.map(({ id }) => [helperPath.offshore(id), { keep: 5 * MINUTE, load: () => spectra(id) }]),
  ...buoys.flatMap(({ cdip }) => [LATEST, HISTORY, THINNED].map(part => [helperPath.buoy(cdip, part), { keep: 5 * MINUTE, load: () => readings(cdip, part), copy: helperPath.buoy(cdip, THINNED) }])),
  [helperPath.buoy(SAMOA.cdip, FROM_SAMOA), { keep: 30 * MINUTE, load: () => readings(SAMOA.cdip, FROM_SAMOA), copy: helperPath.buoy(SAMOA.cdip, FROM_SAMOA) }],
]);
const forecasts = new Map(buoys.map(({ ndbc }) => [helperPath.forecast(ndbc), { keep: 10 * MINUTE, store: 6 * HOUR, load: () => bulletinText(ndbc, text, Date.now()) }]));
// `at` tells the page how old the stored advisories are when the server of the Department of Health is down.
const advisories = new Map([[helperPath.brownWater, { keep: 5 * MINUTE, store: 24 * HOUR,
  load: async () => JSON.stringify({ at: Date.now(), list: readHealthDepartment(await (await request(HEALTH_DEPARTMENT)).json()) }) }]]);
/** NOAA calculates the tides far ahead, so a copy stays correct while its server is down. The server can also answer with an error in place of the tides. */
async function tideText(id) {
  const reply = await text(tideUrl(id, Date.now()));
  if (!JSON.parse(reply).predictions?.length) throw new Error("no tide predictions");
  return reply;
}
const tides = new Map(Object.values(SHORES).map(({ tide: { id } }, i) => [helperPath.tide(id), { run: i, keep: 6 * HOUR, store: TIDES_KEPT_DAYS * 24 * HOUR, load: () => tideText(id) }]));
// The waves and the average period of an area have the same run, because their power needs both for the same hours.
const mapOf = (run, url) => ({ run: run % MAPS_RUNS, keep: 30 * MINUTE, store: 12 * HOUR, load: () => binary(url(Date.now())) });
const maps = new Map([...areas.map((area, i) => [helperPath.waves(area), mapOf(i, now => wavesUrl(area, WAVE_NAMES, now))]),
  ...areas.map((area, i) => [helperPath.averagePeriod(area), mapOf(i, now => averagePeriodUrl(area, now))]),
  ...Object.keys(WIND_MODELS).map((model, i) => [helperPath.wind(model), mapOf(i + 1, now => windUrl(model, now))]),
  ...Object.keys(CHAIN_FIELDS).map((fields, i) => [helperPath.chain(fields), mapOf(i + 1, now => chainUrl(fields, now))])]);

/** The Pacific paths hold a start time. Only the current one, its neighbors and the sets of steps that belong to them exist, so that nobody can ask for any other. */
function oceanRoute(path) {
  const [, fields, hours] = path.match(/^\/pacific\/(heights|directions|periods|power|storms)\/(\d+)$/) ?? [];
  const away = hours - oceanStart(Date.now()) / HOUR_MS;
  if (!fields || away < -6 || away > 3 * OCEAN_SETS || hours % 3) return;
  return { keep: 30 * MINUTE, store: 12 * HOUR, load: () => binary(oceanUrl(fields, hours * HOUR_MS)) };
}
const routeOf = path => routes.get(path) ?? forecasts.get(path) ?? advisories.get(path) ?? tides.get(path) ?? maps.get(path) ?? oceanRoute(path);

/** The paths for the run at `now`. Each path always has the same run, so that its copy is never more than 2 hours old.
 * The next Pacific start time is ready before the first reader asks for it, and so are the sets of steps between. */
const mapPaths = now => {
  const current = Math.floor(now / MAPS_RUN_MS) % MAPS_RUNS;
  const starts = new Set([now, now + MAPS_RUNS * MAPS_RUN_MS].flatMap(t => Array.from({ length: OCEAN_SETS }, (_, i) => oceanStart(t) + 3 * i * HOUR_MS)));
  return [...[...tides, ...maps].filter(([, { run }]) => run === current).map(([path]) => path),
    ...[...starts].flatMap(start => Object.keys(OCEAN_FIELDS).filter((_, i) => (start / (3 * HOUR_MS) + i) % MAPS_RUNS === current).map(fields => helperPath.ocean(fields, start)))];
};

export default {
  async fetch(request, env) {
    const origin = request.headers.get("origin"), path = decodeURIComponent(new URL(request.url).pathname);
    const headers = { vary: "origin", ...(SITES.includes(origin) ? { "access-control-allow-origin": origin } : {}) };
    const route = request.method === "GET" ? routeOf(path) : null;
    if (!route) return new Response("Not found", { status: 404, headers });
    const answer = (body, keep) => new Response(body, { headers: { ...headers,
      // Cloudflare compresses text, but not unknown binary data.
      "content-type": "text/plain",
      "cache-control": "no-cache", "cdn-cache-control": `max-age=${keep}, stale-while-revalidate=${keep}` } });
    try {
      return answer(route.store && await env.KEPT.get(path, "stream") || await route.load(), route.keep);
    } catch (error) {
      console.error(path, error);
      const copy = route.copy && await env.KEPT.get(route.copy, "stream").catch(() => null);
      if (copy) return answer(copy, COPY_KEEP);
      return new Response("The source did not answer", { status: 502, headers: { ...headers, "cache-control": "no-store" } });
    }
  },
  /** One request at a time, because the PacIOOS server is small. A source that fails keeps its last stored reply. */
  async scheduled({ cron, scheduledTime }, env) {
    const due = cron === BUOYS_TIMER ? [...buoyCopies] : (cron === MAPS_TIMER ? mapPaths(scheduledTime) : [...forecasts.keys(), ...advisories.keys()]).map(path => [path, routeOf(path)]);
    for (const [path, { load, store }] of due) {
      try {
        await env.KEPT.put(path, await load(), { expirationTtl: store });
      } catch (error) {
        console.error(path, error);
      }
    }
  },
};
