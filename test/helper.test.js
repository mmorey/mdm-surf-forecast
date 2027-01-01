import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { chainUrl, ISLAND, OCEAN_SETS, oceanStart, wavesUrl } from "../js/origins.js";
import { SHORES } from "../js/shores.js";
import { chainSources, overviewSources, sourcesFor, timeSources } from "../js/sources.js";
import worker from "../worker/helper.js";

const SITE = "https://oahuswell.com", HOUR = 36e5;
const kept = new Map(), env = { KEPT: { get: async path => kept.get(path) ?? null, put: async (path, body) => { kept.set(path, await new Response(body).text()); } } };
const ask = (path, origin = SITE) => worker.fetch(new Request(`https://helper.test${path}`, { headers: { origin } }), env);

test("the helper passes on whole rows of the offshore buoys, and only to this site", async t => {
  const text = `${"x".repeat(4000)}\n`.repeat(3), asked = [];
  t.mock.method(globalThis, "fetch", async url => { asked.push(url.split("/").at(-1)); return new Response(text, { status: 206 }); });
  const good = await ask("/51101"), { density, directions } = await good.json();
  assert.equal(good.headers.get("access-control-allow-origin"), SITE);
  assert.equal(density, `${"x".repeat(4000)}\n`);
  assert.equal(directions, density);
  assert.deepEqual(asked, ["51101.data_spec", "51101.swdir"]);
  assert.equal((await ask("/51101", "https://example.com")).headers.get("access-control-allow-origin"), null);
});

test("the helper has no other paths", async t => {
  t.mock.method(globalThis, "fetch", async () => assert.fail("asked a source"));
  const start = oceanStart(Date.now()) / HOUR;
  for (const path of ["/", "/51201", "/buoy/999/48/1", "/buoy/106/9999/1", "/forecast/51000", "/waves/0,0,1,1", `/pacific/heights/${start + 1}`, `/pacific/heights/${start - 99}`, `/pacific/heights/${start + 15}`, `/pacific/other/${start}`])
    assert.equal((await ask(path)).status, 404, path);
});

test("a source that fails is not kept", async t => {
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async () => new Response("", { status: 503 }));
  const reply = await ask("/buoy/106/48/1");
  assert.equal(reply.status, 502);
  assert.equal(reply.headers.get("cache-control"), "no-store");
  assert.equal(reply.headers.get("cdn-cache-control"), null);
});

test("the pages ask the helper only for paths that it has, and then the source itself", async t => {
  t.mock.method(console, "warn", () => {});
  t.mock.method(console, "error", () => {});
  const paths = new Set(), direct = new Set();
  t.mock.method(globalThis, "fetch", async url => {
    const { host, pathname } = new URL(url);
    if (host.endsWith("workers.dev")) paths.add(pathname); else direct.add(host);
    return new Response("", { status: 502 });
  });
  const pages = [...Object.values(SHORES).map(sourcesFor), overviewSources(SHORES), timeSources(SHORES), chainSources()];
  for (const sources of pages) for (const [name, load] of Object.entries(sources)) if (/buoy|forecast$|waves|wave_power|wind_map|offshore|samoa|brown|tide/.test(name)) await assert.rejects(load());
  assert.equal(paths.size, 2 + 4 * 3 + 1 + 4 + 5 + 2 + 1 + 3 + 4);
  for (const path of paths) assert.equal((await ask(path)).status, 502, path);
  assert.ok(["thredds.cdip.ucsd.edu", "noaa-gfs-bdp-pds.s3.amazonaws.com", "pae-paha.pacioos.hawaii.edu"].every(host => direct.has(host)));
});

const [forecastTimer, mapsTimer] = readFileSync(new URL("../worker/wrangler.toml", import.meta.url), "utf8").match(/crons = \[(.*)\]/)[1].split(", ").map(c => JSON.parse(c));
/** The last four runs of the maps timer, because each one stores a quarter of the maps. */
const storeMaps = async box => { for (let run = 3; run >= 0; run--) await worker.scheduled({ cron: mapsTimer, scheduledTime: Date.now() - run * HOUR / 2 }, box); };
const TIDES = '{"predictions":[{"t":"2026-12-31 11:14","v":"1.854","type":"H"}]}';
test("the timers store the maps and the forecasts, and a source that fails keeps its last reply", async t => {
  t.mock.method(console, "error", () => {});
  const source = t.mock.method(globalThis, "fetch", async url => new Response(url.includes("doh.hawaii.gov") ? '{"list":[]}' : url.includes("tidesandcurrents") ? TIDES : "first"));
  await worker.scheduled({ cron: forecastTimer }, env);
  assert.deepEqual([...kept.keys()], [...Object.values(SHORES).map(s => `/forecast/${s.buoy.ndbc}`), "/brown-water"]);
  await storeMaps(env);
  const start = oceanStart(Date.now()) / HOUR;
  for (const path of ["/waves/-158.35,21.2,-157.605,21.75", "/average-period/-158.35,21.2,-157.605,21.75", "/wind/oahu", "/wind/hawaii", "/islands/waves", "/islands/wind", "/islands/power", `/pacific/heights/${start}`, `/pacific/directions/${start}`, `/pacific/periods/${start}`, `/pacific/power/${start}`, `/pacific/storms/${start}`]) assert.ok(kept.has(path), path);
  for (let set = 0; set < OCEAN_SETS; set++) assert.ok(kept.has(`/pacific/heights/${start + 3 * set}`), `set ${set}`);
  source.mock.mockImplementation(async () => new Response("", { status: 503 }));
  await worker.scheduled({ cron: forecastTimer }, env);
  const reply = await ask("/forecast/51201");
  assert.equal(await reply.text(), "first");
  assert.match(reply.headers.get("cdn-cache-control"), /max-age=600/);
  const water = await (await ask("/brown-water")).json();
  assert.deepEqual(water.list, []);
  assert.ok(Date.now() - water.at < HOUR);
});

test("the helper keeps its copy of the tides when NOAA is down or answers with an error", async t => {
  t.mock.method(console, "error", () => {});
  const store = new Map(), lasting = [], box = { KEPT: { get: async path => store.get(path) ?? null, put: async (path, body, { expirationTtl }) => { store.set(path, await new Response(body).text()); if (path.startsWith("/tide/")) lasting.push(expirationTtl); } } };
  const path = `/tide/${SHORES.north.tide.id}`, tides = () => worker.fetch(new Request(`https://helper.test${path}`), box);
  const noaa = t.mock.method(globalThis, "fetch", async () => new Response(TIDES));
  await storeMaps(box);
  assert.deepEqual(lasting, Array(4).fill(7 * 24 * 3600));
  for (const reply of [() => new Response("", { status: 504 }), () => new Response('{"error":{"message":"No Predictions data was found."}}')]) {
    noaa.mock.mockImplementation(async () => reply());
    await storeMaps(box);
    assert.equal(await (await tides()).text(), TIDES);
  }
  store.clear();
  assert.equal((await tides()).status, 502);
});

test("four small runs keep every map and tide ready, and stay within the free plan", async t => {
  const begin = Date.parse("2026-12-31T00:00:00Z"), written = new Map(), box = { KEPT: { put: async path => { written.set(path, [...written.get(path) ?? [], Date.now()]); } } };
  let asked = 0;
  t.mock.timers.enable({ apis: ["Date"], now: begin });
  t.mock.method(globalThis, "fetch", async url => { asked++; return new Response(url.includes("tidesandcurrents") ? TIDES : "map"); });
  const fixed = [...Object.values(SHORES).flatMap(({ tide, map }) => [`/tide/${tide.id}`, `/waves/${map.model}`, `/average-period/${map.model}`]), `/waves/${ISLAND}`, `/average-period/${ISLAND}`, "/wind/oahu", "/wind/hawaii", "/islands/waves", "/islands/wind", "/islands/power"];
  for (let run = 0; run < 48; run++) {
    const at = begin + run * HOUR / 2 + HOUR / 6;
    t.mock.timers.setTime(at);
    asked = 0;
    await worker.scheduled({ cron: mapsTimer, scheduledTime: at }, box);
    assert.ok(asked <= 13, `${asked} requests in run ${run}`);
    if (run < 4) continue;
    // Just before the next run, when the copies are oldest.
    const later = at + HOUR / 2 - 1, pacific = Array.from({ length: OCEAN_SETS }, (_, set) => ["heights", "directions", "periods", "power", "storms"].map(fields => `/pacific/${fields}/${oceanStart(later) / HOUR + 3 * set}`)).flat();
    for (const path of [...fixed, ...pacific]) assert.ok(later - written.get(path)?.at(-1) < 2 * HOUR, `${path} in run ${run}`);
  }
  const writes = [...written.values()].flat().length;
  assert.ok(writes <= 44 * 12, `${writes} writes`);
  for (const area of [ISLAND, ...Object.values(SHORES).map(shore => shore.map.model)]) assert.deepEqual(written.get(`/waves/${area}`), written.get(`/average-period/${area}`));
});

test("the Pacific starts 48 hours before the step nearest to now, as on the maps of Oahu", () => {
  const start = time => new Date(oceanStart(Date.parse(`2026-12-30T${time}:00Z`))).toISOString().slice(0, 13);
  assert.deepEqual(["19:29", "19:31", "21:00", "22:29", "22:31"].map(start), ["2026-12-28T18", "2026-12-28T21", "2026-12-28T21", "2026-12-28T21", "2026-12-29T00"]);
});

test("the wave maps have the same hours at any time of download", () => {
  const start = hour => wavesUrl(ISLAND, ["shgt"], Date.parse(`2026-12-30T${hour}:10:00Z`)).match(/\[\((.*?)Z\)/)[1];
  assert.deepEqual(["21", "22", "23"].map(start), Array(3).fill("2026-12-28T21:00:00"));
  assert.equal(start("18"), "2026-12-28T18:00:00");
  for (const fields of ["waves", "wind", "power"]) assert.match(chainUrl(fields, Date.parse("2026-12-30T22:10:00Z")), /\[\(2026-12-28T21:00:00Z\):3:\(last\)\]/, fields);
});
