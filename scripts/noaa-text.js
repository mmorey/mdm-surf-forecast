import { HISTORY_HOURS, stamp } from "../js/sources.js";

const HOUR = 36e5;
const FORECAST_HOURS = 168;

/** Map each time to a list of [frequency, value]. */
export function parseSpectra(text) {
  const rows = new Map();
  // The text can end in the middle of a row, so whatever follows the last line break is dropped.
  for (const line of text.split("\n").slice(0, -1)) {
    if (line.startsWith("#") || !line.trim()) continue;
    const [year, month, day, hour, minute] = line.trim().split(/\s+/).map(Number);
    rows.set(Date.UTC(year, month - 1, day, hour, minute), [...line.matchAll(/([\d.]+) \(([\d.]+)\)/g)].map(([, v, f]) => [Number(f), Number(v)]));
  }
  return rows;
}

export function buoyRecords(specText, dirText) {
  const spectra = parseSpectra(specText), angles = parseSpectra(dirText), records = [];
  for (const t of [...spectra.keys()].sort((a, b) => a - b)) {
    const spec = spectra.get(t);
    if (!angles.has(t) || !spec.length || spec.some(([, v]) => v >= 999)) continue;
    const dirs = new Map(angles.get(t));
    records.push({ t, freqs: spec.map(([f]) => f), density: spec.map(([, v]) => v),
      directions: spec.map(([f]) => dirs.get(f) <= 360 ? dirs.get(f) : null) });
  }
  if (!records.length) throw new Error("NDBC returned no usable spectra");
  const start = records.at(-1).t - HISTORY_HOURS * HOUR;
  return { records: records.filter(r => r.t >= start).map(({ t, ...rest }) => ({ time: stamp(t), ...rest })) };
}

export function parseBulletin(text) {
  const [, year, month, day, hour] = text.match(/Cycle\s*:\s*(\d{4})(\d\d)(\d\d) (\d\d)/);
  const cycle = Date.UTC(year, month - 1, day, hour), hours = [];
  let t = cycle;
  for (const line of text.split("\n")) {
    const row = line.match(/^\s*\|\s*(\d+)\s+(\d+)\s*\|\s*([\d.]+)/);
    if (!row) continue;
    while (new Date(t).getUTCDate() !== Number(row[1]) || new Date(t).getUTCHours() !== Number(row[2])) {
      t += HOUR;
      if (t - cycle > 20 * 24 * HOUR) throw new Error("forecast bulletin times are out of order");
    }
    if (t - cycle > FORECAST_HOURS * HOUR) break;
    const swells = line.split("|").slice(3).map(cell => (cell.match(/[\d.]+/g) ?? []).map(Number)).filter(v => v.length === 3)
      // The bulletin gives the direction waves travel toward. Buoys give where they come from.
      .map(([metres, period, toward]) => ({ metres, period, direction: (toward + 180) % 360 }));
    hours.push({ time: stamp(t), metres: Number(row[3]), swells });
  }
  if (!hours.length) throw new Error("forecast bulletin has no rows");
  return { cycle: stamp(cycle), hours };
}
