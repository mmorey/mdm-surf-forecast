import { FEET } from "./swells.js";

const HOUR = 36e5;
const FORECAST_HOURS = 168;
const GOOD = 1;

export const stamp = time => `${new Date(time).toISOString().slice(0, 16)}Z`;

/** Read an OPeNDAP text reply as a map from each variable name to its rows of numbers. */
function parseOpendap(text) {
  const variables = new Map();
  for (const block of text.split(/^-{5,}$/m)[1].trim().split(/\n\s*\n/)) {
    const [head, ...rows] = block.split("\n");
    variables.set(head.match(/(\w+)\[/)[1], rows.map(row => row.replace(/^\[\d+\],/, "").split(",").map(Number)));
  }
  return variables;
}

// The mean direction is the direction of the first two, so there is no need to request it as well.
export const MOMENTS = ["waveA1Value", "waveB1Value", "waveA2Value", "waveB2Value"];

export function parseBuoy(text) {
  const variables = parseOpendap(text), [times] = variables.get("waveTime"), [flags] = variables.get("waveFlagPrimary"), [freqs] = variables.get("waveFrequency");
  const density = variables.get("waveEnergyDensity"), moments = MOMENTS.map(name => variables.get(name));
  const present = value => Math.abs(value) <= 1;
  const records = times.map((t, i) => ({ time: stamp(t * 1000), freqs, density: density[i], directions: moments[0][i].map((a, k) => present(a) && present(moments[1][i][k]) ? (Math.atan2(moments[1][i][k], a) * 180 / Math.PI + 360) % 360 : null),
    moments: moments.every(m => m[i].every(present)) ? moments.map(m => m[i]) : undefined }))
    .filter((record, i) => flags[i] === GOOD && record.density.every(d => d >= 0));
  if (!records.length) throw new Error("CDIP returned no usable spectra");
  return { records, water: readWater(variables) };
}

/** The newest good water temperature in degrees Celsius, or null. */
function readWater(variables) {
  const [flags, celsius] = ["sstFlagPrimary", "sstSeaSurfaceTemperature"].map(name => variables.get(name)?.[0]);
  return celsius?.findLast((_, i) => flags[i] === GOOD) ?? null;
}

const rowsByTime = text => new Map(text.split("\n").filter(line => /^\d/.test(line)).map(line => {
  const [year, month, day, hour, minute] = line.split(/\s+/).map(Number);
  return [Date.UTC(year, month - 1, day, hour, minute), [...line.matchAll(/([\d.]+) \(([\d.]+)\)/g)].map(([, value, freq]) => ({ value: Number(value), freq: Number(freq) }))];
}));

/** The spectra of an NDBC buoy, oldest first. NDBC writes 999 for a missing direction. */
export function parseSpectra({ density, directions }) {
  const from = rowsByTime(directions);
  const records = [...rowsByTime(density)].filter(([t, bands]) => bands.length && from.get(t)?.length === bands.length)
    .map(([t, bands]) => ({ t, freqs: bands.map(b => b.freq), density: bands.map(b => b.value), directions: from.get(t).map(d => d.value > 360 ? null : d.value) }));
  if (!records.length) throw new Error("NDBC returned no usable spectra");
  return records.sort((a, b) => a.t - b.t);
}

export function parseHeights(text) {
  const variables = parseOpendap(text), [times] = variables.get("waveTime"), [flags] = variables.get("waveFlagPrimary"), [metres] = variables.get("waveHs");
  return times.map((t, i) => ({ time: stamp(t * 1000), height: metres[i] * FEET })).filter((_, i) => flags[i] === GOOD);
}

export function parseBulletin(text) {
  const [, year, month, day, hour] = text.match(/Cycle\s*:\s*(\d{4})(\d\d)(\d\d) +(\d+)/);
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

const paragraphs = text => text.trim().split(/\n\s*\n/).map(p => p.replace(/(\w)- *\n/g, "$1-").replace(/\s+/g, " ").trim()).filter(Boolean);

/** Read the surf heights for one side of Oahu, such as "North", from the text of a Surf Zone Forecast. */
export function parseSurfForecast(text, facing) {
  const oahu = text.split("$$").find(zone => /^Oahu-/m.test(zone));
  // Some issues lose the spaces around the days, and the line is then only "Today Sunday".
  const table = oahu?.match(new RegExp(String.raw`^ *((?:Today|Tonight)(?= )|[A-Z][\w' ]*?(?=  )) +([A-Z][\w' ]*?) *\n\s*\nShores[^]*?\n +([AP]M) +([AP]M) +([AP]M) +([AP]M) *\n[^]*?^${facing} Facing +(\S+) +(\S+) +(\S+) +(\S+)`, "m"));
  if (!table) throw new Error(`surf forecast has no table for ${facing.toLowerCase()}-facing shores of Oahu`);
  const periods = [0, 1, 2, 3].map(i => {
    const [low, high = low] = table[7 + i].split("-").map(Number);
    if (!Number.isFinite(low) || !Number.isFinite(high)) throw new Error(`surf forecast height is not a number: ${table[7 + i]}`);
    return { day: table[1 + (i >> 1)], half: table[3 + i], low, high };
  });
  const [, discussion = ""] = text.match(/^\.DISCUSSION\.\.\.([^]*?)^[A-Z]{2}Z\d{3}/m) ?? [];
  return { periods, discussion: paragraphs(discussion) };
}

export function parseWarning({ event, onset, ends, description, instruction }) {
  const text = paragraphs(`${description ?? ""}\n\n${instruction ?? ""}`).filter(p => !p.startsWith("..."))
    .map(p => p.replace(/^\./, "").replace(/^\* ([A-Z])([A-Z ]*)\.\.\./, (_, first, rest) => `${first}${rest.toLowerCase()}: `));
  return { event, starts: onset ? stamp(onset) : null, ends: ends ? stamp(ends) : null, text };
}

const TYPES = { Float32: { bytes: 4, read: "getFloat32" }, Float64: { bytes: 8, read: "getFloat64" } };

/** Read a binary OPeNDAP reply that holds only grids. Returns each grid's values and the values along its axes. */
export function parseGrids(buffer) {
  const bytes = new Uint8Array(buffer), marker = "\nData:\n";
  let end = 0;
  while (end < bytes.length && !marker.split("").every((c, k) => bytes[end + k] === c.charCodeAt(0))) end++;
  const header = new TextDecoder().decode(bytes.subarray(0, end)), view = new DataView(buffer), grids = {};
  if (!header.startsWith("Dataset")) throw new Error("reply is not an OPeNDAP grid");
  let at = end + marker.length;
  for (const [, body, name] of header.matchAll(/GRID \{([^}]*)\} (\w+);/gi)) {
    const arrays = [...body.matchAll(/(Float32|Float64) (\w+)((?:\[\w+ = \d+\])+);/g)].map(([, type, label, sizes]) => {
      const length = [...sizes.matchAll(/= (\d+)/g)].reduce((product, [, size]) => product * size, 1), { bytes: width, read } = TYPES[type];
      if (view.getUint32(at) !== length) throw new Error(`grid ${name} has the wrong length`);
      // The length is written twice.
      at += 8;
      const values = Array.from({ length }, (_, k) => view[read](at + k * width));
      at += length * width;
      return [label, values];
    });
    grids[name] = { values: arrays[0][1], ...Object.fromEntries(arrays.slice(1)) };
  }
  return grids;
}
