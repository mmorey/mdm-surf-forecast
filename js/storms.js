const levelsBetween = (low, high, every) => {
  const levels = [];
  for (let level = Math.ceil(low / every) * every; level < high; level += every) levels.push(level);
  return levels;
};

/** Lines of equal pressure, as short pieces [lon, lat, lon, lat], for every multiple of `every` millibars. */
export function isobars({ lats, lons, pressures }, step, every) {
  const pieces = [], at = (j, i) => pressures[(step * lats.length + j) * lons.length + i];
  for (let j = 0; j < lats.length - 1; j++) for (let i = 0; i < lons.length - 1; i++) {
    const corners = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([x, y]) => [lons[x], lats[y], at(y, x)]), values = corners.map(c => c[2]);
    if (!values.every(Number.isFinite)) continue;
    for (const level of levelsBetween(Math.min(...values), Math.max(...values), every)) {
      const cuts = corners.flatMap((a, k) => {
        const b = corners[(k + 1) % 4];
        if (a[2] > level === b[2] > level) return [];
        const share = (level - a[2]) / (b[2] - a[2]);
        return [[a[0] + share * (b[0] - a[0]), a[1] + share * (b[1] - a[1])]];
      });
      for (let k = 0; k + 1 < cuts.length; k += 2) pieces.push([...cuts[k], ...cuts[k + 1]]);
    }
  }
  return pieces;
}

const APART_DEG = 10;
/** The deepest lows and the strongest high inside `area` (west, south, east, north). `usable` leaves out places, such as land. */
export function centersIn({ lats, lons, pressures }, step, [west, south, east, north], usable, { lowest = 1000, highest = 1020, lows = 3 } = {}) {
  const places = lats.flatMap((lat, j) => lons.map((lon, i) => ({ lon, lat, mb: pressures[(step * lats.length + j) * lons.length + i] })));
  const centers = (kind, sign, limit, count) => {
    const beyond = places.filter(p => sign * p.mb >= sign * limit).sort((a, b) => sign * (b.mb - a.mb));
    // A place next to a stronger one is only the edge of that center, also when the stronger one is outside the area.
    return beyond.filter((p, k) => p.lon >= west && p.lon <= east && p.lat >= south && p.lat <= north && usable(p)
      && !beyond.slice(0, k).some(q => Math.hypot(q.lon - p.lon, q.lat - p.lat) <= APART_DEG)).slice(0, count).map(p => ({ ...p, kind }));
  };
  return [...centers("low", -1, lowest, lows), ...centers("high", 1, highest, 1)];
}
