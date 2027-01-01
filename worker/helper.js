// A Cloudflare Worker that keeps the slow sources ready for the site, and passes on two buoys of NDBC and the brown water advisories of the Department of Health, which do not allow browser requests.
import { averagePeriodUrl, buoyText, bulletinText, CHAIN_FIELDS, chainUrl, FROM_SAMOA, HEALTH_DEPARTMENT, helperPath, HISTORY, ISLAND, LATEST, OCEAN_FIELDS, OCEAN_SETS, oceanStart, oceanUrl, THINNED, TIDES_KEPT_DAYS, tideUrl, WAVE_NAMES, wavesUrl, WIND_MODELS, windUrl } from "../js/origins.js";
import { OFFSHORE_BUOYS, SAMOA } from "../js/offshore.js";
import { SHORES } from "../js/shores.js";
import { readHealthDepartment } from "../js/water.js";

const SITES = ["https://oahuswell.com", "https://www.oahuswell.com", "http://localhost:8051", "http://127.0.0.1:8051"];
const MINUTE = 60, HOUR = 60 * MINUTE, HOUR_MS = 36e5;
const MAPS_TIMER = "10 */2 * * *", MAPS_TIMER_MS = 2 * HOUR_MS;
const buoys = Object.values(SHORES).map(shore => shore.buoy), areas = [ISLAND, ...Object.values(SHORES).map(shore => shore.map.model)];

async function request(url, headers = {}) {
  const reply = await fetch(url, { headers, signal: AbortSignal.timeout(25000) });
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

/** `keep` is how long Cloudflare's locations may repeat a reply. The timers put the routes with `store` in KEPT, for at most that long, because every location can read it.
 * The buoys are not stored, so that a reading is never more than a few minutes late. */
const routes = new Map([
  ...OFFSHORE_BUOYS.map(({ id }) => [helperPath.offshore(id), { keep: 5 * MINUTE, load: () => spectra(id) }]),
  ...buoys.flatMap(({ cdip }) => [LATEST, HISTORY, THINNED].map(part => [helperPath.buoy(cdip, part), { keep: 5 * MINUTE, load: () => buoyText(cdip, part, text) }])),
  [helperPath.buoy(SAMOA.cdip, FROM_SAMOA), { keep: 30 * MINUTE, load: () => buoyText(SAMOA.cdip, FROM_SAMOA, text) }],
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
const tides = new Map(Object.values(SHORES).map(({ tide: { id } }) => [helperPath.tide(id), { keep: 6 * HOUR, store: TIDES_KEPT_DAYS * 24 * HOUR, load: () => tideText(id) }]));
const mapOf = url => ({ keep: 30 * MINUTE, store: 12 * HOUR, load: () => binary(url(Date.now())) });
const maps = new Map([...areas.map(area => [helperPath.waves(area), mapOf(now => wavesUrl(area, WAVE_NAMES, now))]),
  ...areas.map(area => [helperPath.averagePeriod(area), mapOf(now => averagePeriodUrl(area, now))]),
  ...Object.keys(WIND_MODELS).map(model => [helperPath.wind(model), mapOf(now => windUrl(model, now))]),
  ...Object.keys(CHAIN_FIELDS).map(fields => [helperPath.chain(fields), mapOf(now => chainUrl(fields, now))])]);

/** The Pacific paths hold a start time. Only the current one, its neighbors and the sets of steps that belong to them exist, so that nobody can ask for any other. */
function oceanRoute(path) {
  const [, fields, hours] = path.match(/^\/pacific\/(heights|directions|periods|power|storms)\/(\d+)$/) ?? [];
  const away = hours - oceanStart(Date.now()) / HOUR_MS;
  if (!fields || away < -6 || away > 3 * OCEAN_SETS || hours % 3) return;
  return { keep: 30 * MINUTE, store: 12 * HOUR, load: () => binary(oceanUrl(fields, hours * HOUR_MS)) };
}
const routeOf = path => routes.get(path) ?? forecasts.get(path) ?? advisories.get(path) ?? tides.get(path) ?? maps.get(path) ?? oceanRoute(path);

/** The next Pacific start time is ready before the first reader asks for it, and so are the sets of steps between. */
const mapPaths = now => {
  const starts = new Set([now, now + MAPS_TIMER_MS].flatMap(t => Array.from({ length: OCEAN_SETS }, (_, i) => oceanStart(t) + 3 * i * HOUR_MS)));
  return [...maps.keys(), ...[...starts].flatMap(start => Object.keys(OCEAN_FIELDS).map(fields => helperPath.ocean(fields, start)))];
};

export default {
  async fetch(request, env) {
    const origin = request.headers.get("origin"), path = decodeURIComponent(new URL(request.url).pathname);
    const headers = { vary: "origin", ...(SITES.includes(origin) ? { "access-control-allow-origin": origin } : {}) };
    const route = request.method === "GET" ? routeOf(path) : null;
    if (!route) return new Response("Not found", { status: 404, headers });
    try {
      const body = route.store && await env.KEPT.get(path, "stream") || await route.load();
      return new Response(body, { headers: { ...headers,
        // Cloudflare compresses text, but not unknown binary data.
        "content-type": "text/plain",
        "cache-control": "no-cache", "cdn-cache-control": `max-age=${route.keep}, stale-while-revalidate=${route.keep}` } });
    } catch (error) {
      console.error(path, error);
      return new Response("The source did not answer", { status: 502, headers: { ...headers, "cache-control": "no-store" } });
    }
  },
  /** One request at a time, because the PacIOOS server is small. A source that fails keeps its last stored reply. */
  async scheduled({ cron }, env) {
    for (const path of cron === MAPS_TIMER ? [...tides.keys(), ...mapPaths(Date.now())] : [...forecasts.keys(), ...advisories.keys()]) {
      const { load, store } = routeOf(path);
      try {
        await env.KEPT.put(path, await load(), { expirationTtl: store });
      } catch (error) {
        console.error(path, error);
      }
    }
  },
};
