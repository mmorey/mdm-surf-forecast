// Writes js/normals.js from the archived readings of the four buoys: node tools/normals.mjs
import { writeFile } from "node:fs/promises";
import { FEET, bandDetails, totalEnergy } from "../js/swells.js";
import { SHORES } from "../js/shores.js";

const ARCHIVE = "https://thredds.cdip.ucsd.edu/thredds/dodsC/cdip/archive";
const HAWAII_OFFSET_SECONDS = -10 * 3600;
const SHARES = [...Array.from({ length: 19 }, (_, i) => (i + 1) * 5), 99];
const GOOD = 1;
// The buoys report every 30 minutes. One reading every 2 hours gives the same limits and a quarter of the download.
const EVERY = 4;

async function get(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

async function readings(cdip) {
  const file = `${ARCHIVE}/${cdip}p1/${cdip}p1_historic.nc`, dds = String(await get(`${file}.dds`));
  const [, rows, bands] = dds.match(/waveEnergyDensity\[waveTime = (\d+)\]\[waveFrequency = (\d+)\]/).map(Number);
  const some = `[0:${EVERY}:${rows - 1}]`;
  const buffer = await get(`${file}.dods?waveFrequency,waveTime${some},waveFlagPrimary${some},waveHs${some},waveEnergyDensity.waveEnergyDensity${some}[0:1:${bands - 1}]`.replace(/[[\]]/g, encodeURIComponent));
  let at = buffer.indexOf("\nData:\n") + 7;
  // Each array starts with its length, written twice, and ends on a multiple of 4 bytes.
  const next = bytes => { const count = buffer.readUInt32BE(at), start = at + 8; at = start + Math.ceil(count * bytes / 4) * 4; return start; };
  const [times, flags, heights, freqs, densities] = [next(4), next(1), next(4), next(4), next(4)];
  const floats = (start, count) => Array.from({ length: count }, (_, i) => buffer.readFloatBE(start + 4 * i));
  const periods = floats(freqs, bands);
  return Array.from({ length: Math.ceil(rows / EVERY) }, (_, i) => ({ t: buffer.readInt32BE(times + 4 * i), good: buffer[flags + i] === GOOD, metres: buffer.readFloatBE(heights + 4 * i), i }))
    .filter(r => r.good && r.metres > 0)
    .map(({ t, metres, i }) => ({ t, height: metres * FEET, energy: totalEnergy(bandDetails(periods, floats(densities + 4 * bands * i, bands), [])) }));
}

const limitsOf = (values, digits) => {
  values.sort((a, b) => a - b);
  return SHARES.map(share => Number(values[Math.floor(share / 100 * values.length)].toFixed(digits)));
};

const entries = [];
for (const { buoy: { cdip } } of Object.values(SHORES)) {
  const all = await readings(cdip), localDate = t => new Date((t + HAWAII_OFFSET_SECONDS) * 1000);
  const months = Array.from({ length: 12 }, (_, month) => all.filter(r => localDate(r.t).getUTCMonth() === month));
  const table = (name, digits) => `    ${name}: [\n${months.map(rows => `      ${JSON.stringify(limitsOf(rows.map(r => r[name]), digits))},\n`).join("")}    ],\n`;
  console.log(cdip, all.length, "readings since", localDate(all[0].t).getUTCFullYear(), "to", localDate(all.at(-1).t).toISOString());
  entries.push(`  "${cdip}": {\n    since: ${localDate(all[0].t).getUTCFullYear()},\n${table("height", 1)}${table("energy", 0)}  },\n`);
}
await writeFile(new URL("../js/normals.js", import.meta.url), `// Written by tools/normals.mjs. For each buoy and month, the wave heights (feet) and energies (kJ) that each share of past readings was under.
export const SHARES = ${JSON.stringify(SHARES)};
export const NORMALS = {
${entries.join("")}};
`);
