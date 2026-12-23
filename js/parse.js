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

export function parseBuoy(text) {
  const variables = parseOpendap(text), [times] = variables.get("waveTime"), [flags] = variables.get("waveFlagPrimary"), [freqs] = variables.get("waveFrequency");
  const density = variables.get("waveEnergyDensity"), directions = variables.get("waveMeanDirection");
  const records = times.map((t, i) => ({ time: stamp(t * 1000), freqs, density: density[i], directions: directions[i].map(d => d >= 0 && d <= 360 ? d : null) }))
    .filter((record, i) => flags[i] === GOOD && record.density.every(d => d >= 0));
  if (!records.length) throw new Error("CDIP returned no usable spectra");
  return { records };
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
