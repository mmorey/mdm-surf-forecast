const HOUR = 36e5;
const DAY = 24 * HOUR;
export const DAYS_BEFORE = [1, 3, 5];
const COMPARED_HOURS = 24;

/** One row for each hour of the last 5 days: the measured height, and what each old forecast said, under the keys `before1`, `before3` and `before5`. */
export function checkRows({ measured, runs }, now) {
  const heights = measured.map(({ time, height }) => ({ t: Date.parse(time), height }));
  const forecasts = runs.map(({ days, hours }) => ({ key: `before${days}`, at: new Map(hours.map(h => [Date.parse(h.time), h.height])) }));
  const rows = [], last = Math.floor(now / HOUR) * HOUR;
  for (let t = last - DAYS_BEFORE.at(-1) * DAY; t <= last; t += HOUR) {
    const reading = heights.find(h => Math.abs(h.t - t) <= HOUR / 2);
    rows.push({ t, time: new Date(t).toISOString(), measured: reading?.height ?? null, ...Object.fromEntries(forecasts.map(({ key, at }) => [key, at.get(t) ?? null])) });
  }
  return rows;
}

/** The average measured height in the last 24 hours, and what each old forecast said for the same hours. Null when there is nothing to compare. */
export function lastDay(rows) {
  const keys = ["measured", ...DAYS_BEFORE.map(days => `before${days}`)];
  const complete = rows.slice(-COMPARED_HOURS).filter(r => keys.every(key => r[key] != null));
  if (!complete.length) return null;
  return Object.fromEntries(keys.map(key => [key, complete.reduce((total, r) => total + r[key], 0) / complete.length]));
}
