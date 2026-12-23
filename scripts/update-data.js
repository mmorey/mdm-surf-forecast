// Usage: node scripts/update-data.js <folder>
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { STATION } from "../js/sources.js";
import { buoyRecords, parseBulletin } from "./noaa-text.js";

const NDBC = `https://www.ndbc.noaa.gov/data/realtime2/${STATION.id}`;
// The files hold 45 days, newest first. This much covers the history window.
const HEAD_BYTES = 200_000;

async function fetchText(url, headers = {}) {
  const response = await fetch(url, { headers: { "User-Agent": "surf-page/1.0", ...headers }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Object.assign(new Error(`${response.status} from ${url}`), { status: response.status });
  return response.text();
}

async function loadBuoy() {
  const head = { Range: `bytes=0-${HEAD_BYTES - 1}` };
  return buoyRecords(...await Promise.all(["data_spec", "swdir"].map(ext => fetchText(`${NDBC}.${ext}`, head))));
}

export async function loadForecast(read = fetchText, now = Date.now()) {
  const run = 6 * 36e5;
  for (let back = 0; back < 6; back++) {
    const [day, hour] = new Date((Math.floor(now / run) - back) * run).toISOString().replaceAll("-", "").split(/[T:]/);
    try {
      return parseBulletin(await read(`https://nomads.ncep.noaa.gov/pub/data/nccf/com/gfs/prod/gfs.${day}/${hour}/wave/station/bulls.t${hour}z/gfswave.${STATION.id}.bull`));
    } catch (error) {
      // NOMADS answers 403, not 404, until the first run of a new day is published.
      if (![403, 404].includes(error.status)) throw error;
    }
  }
  throw new Error("no recent forecast bulletin found");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const folder = process.argv[2];
  await mkdir(folder, { recursive: true });
  const jobs = Object.entries({ buoy: loadBuoy, forecast: loadForecast });
  const results = await Promise.allSettled(jobs.map(async ([name, load]) => writeFile(join(folder, `${name}.json`), JSON.stringify(await load()))));
  results.forEach(({ reason }, i) => { if (reason) console.log(`::warning::${jobs[i][0]}: ${reason.message}`); });
  if (results.every(r => r.reason)) process.exitCode = 1;
}
