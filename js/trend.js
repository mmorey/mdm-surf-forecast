const HOUR = 36e5;
export const TREND_HOURS = 24;
// Chosen on 40 days of readings at the four buoys, to December 2026 and January 2027: with both, the trend changed 0.6 to 2.6 times a day.
// Without the mean it changed up to 11 times a day, because 1 reading in 20 is more than 14% to 24% off.
export const TREND_MEAN_HOURS = 3, TREND_SHARE = 0.3;
// In small waves, a large share is still a small change.
export const TREND_LEAST_KW = 2;

const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
const differs = (a, b) => Math.abs(a - b) >= Math.max(TREND_LEAST_KW, TREND_SHARE * Math.max(a, b));

/** The power in the past day, without the jumps from one reading to the next. `rows` are { t, power } in time order. */
export function pastDay(rows) {
  const last = rows.at(-1)?.t;
  return rows.filter(r => r.t >= last - TREND_HOURS * HOUR)
    .map(({ t }) => ({ t, power: mean(rows.filter(r => r.t <= t && r.t > t - TREND_MEAN_HOURS * HOUR).map(r => r.power)) }));
}

/** How the power changed since its last high or low in `past`, from `pastDay`: { up, from, t }, or null when it changed little. */
export function powerTrend(past) {
  const day = past.toReversed();
  const first = day.findIndex(r => differs(r.power, day[0].power));
  if (first < 0) return null;
  const up = day[first].power < day[0].power;
  let turn = day[first];
  // Go on back in time to the real high or low, and stop where the power had clearly turned.
  for (const r of day.slice(first)) {
    if (up ? r.power < turn.power : r.power > turn.power) turn = r;
    else if (differs(r.power, turn.power)) break;
  }
  return { up, from: turn.power, t: turn.t };
}
