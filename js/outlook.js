import { combine, rank } from "./swells.js";
import { roughHeight } from "./units.js";

const HOUR = 36e5, DAY = 24 * HOUR;
export const EVENT_MIN_HEIGHT_FT = 1;
// Chosen on 80 forecasts from 18 to 27 December 2026. Height times period separated 64 of 66 new long swells with 154 events. Height alone, with 20%, separated 61 with 162.
export const EVENT_MIN_RISE_SHARE = 0.25;
// 0.5 ft at 12 seconds.
const EVENT_MIN_RISE = 6;
const SMOOTH_HOURS = 3, PEAK_HOURS = 12;

// Groundswell reaches Hawaii from storms in the North Pacific and the South Pacific. Each side rises and falls on its own.
const SIDES = [d => d >= 270 || d < 90, d => d >= 90 && d < 270];

/** Turning points of a curve that rises and falls by at least `rise(peak)` between them, as indexes: low, high, low, ... */
function turningPoints(values, rise) {
  const turns = [];
  let low = 0, high = 0, rising = null;
  values.forEach((v, i) => {
    if (v < values[low]) low = i;
    if (v > values[high]) high = i;
    if (rising !== false && values[high] - v >= rise(values[high])) {
      if (rising === null && high > 0) turns.push(values.indexOf(Math.min(...values.slice(0, high))));
      turns.push(high);
      rising = false;
      low = i;
    } else if (rising !== true && v - values[low] >= rise(v)) {
      turns.push(low);
      rising = true;
      high = i;
    }
  });
  turns.push(rising ? high : low);
  return { turns, risesFirst: turns.length > 1 && values[turns[1]] > values[turns[0]] };
}

const smooth = values => values.map((_, i) => {
  const near = values.slice(Math.max(0, i - SMOOTH_HOURS), i + SMOOTH_HOURS + 1);
  return near.reduce((a, b) => a + b, 0) / near.length;
});

/** The strongest swell at hour `i`. A swell can drop out of the forecast for a few hours, and the smoothed peak can fall there, so then it is the one in the nearest hour. */
function strongestNear(found, i) {
  for (let away = 0; away <= SMOOTH_HOURS; away++) for (const k of [i - away, i + away]) if (found[k]?.length) return rank(found[k])[0];
}

/** Peaks of groundswell from `from` on, in time order: when each builds, peaks and drops, and its height in each hour between. */
export function swellEvents(hours, from) {
  const rows = hours.map(h => ({ ...h, t: Date.parse(h.time) })).filter(h => h.t >= from - HOUR);
  return SIDES.flatMap(onSide => {
    const found = rows.map(h => h.swells.filter(s => s.kind === "main" && s.direction != null && onSide(s.direction)));
    const values = smooth(found.map(list => combine(list.map(s => s.height))));
    // A new swell has a longer period, so this rises even when the height hardly changes because the last swell still fades.
    const strengths = smooth(found.map(list => combine(list.map(s => s.height * s.period))));
    if (!values.length) return [];
    const { turns, risesFirst } = turningPoints(strengths, v => Math.max(EVENT_MIN_RISE, v * EVENT_MIN_RISE_SHARE));
    return turns.flatMap((strongest, n) => {
      if ((n % 2 === 1) !== risesFirst) return [];
      const before = turns[n - 1], next = turns[n + 1];
      let i = strongest;
      for (let k = Math.max(before ?? 0, strongest - PEAK_HOURS); k <= Math.min(next ?? rows.length - 1, strongest + PEAK_HOURS); k++) if (values[k] > values[i]) i = k;
      if (values[i] < EVENT_MIN_HEIGHT_FT) return [];
      const { period, direction } = strongestNear(found, i);
      // The first and last events also cover the hours outside the turning points, where the height changes little.
      const from = n > 1 ? before : 0, to = n < turns.length - 2 ? next : rows.length - 1;
      return [{ peak: rows[i].t, height: values[i], period, direction,
        curve: rows.slice(from, to + 1).map((h, k) => ({ t: h.t, height: values[from + k] })),
        builds: before == null ? null : rows[before].t,
        // The last turn is where the forecast ends, so the swell can still be rising or falling there.
        drops: next == null ? null : { t: rows[next].t, height: values[next] } }];
    });
  }).sort((a, b) => a.peak - b.peak);
}

// A choice to be careful. In forecasts from May to December 2026, the typical error of a peak was about 6 hours at any range, but fewer peaks came true after 2 days.
export const EXACT_DAYS = 2;
const NOW_HOURS = 3;

const local = (t, timeZone, options) => new Intl.DateTimeFormat("en-US", { timeZone, ...options }).format(t);

function partOfDay(t, now, timeZone) {
  const hour = Number(local(t, timeZone, { hour: "numeric", hourCycle: "h23" }));
  const name = hour < 5 || hour >= 21 ? "night" : hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
  // The hours after midnight belong to the night before.
  const day = hour < 5 ? t - 6 * HOUR : t;
  const isDay = other => local(day, timeZone, { dateStyle: "short" }) === local(other, timeZone, { dateStyle: "short" });
  if (day <= now || isDay(now)) return name === "night" ? "tonight" : `this ${name}`;
  return `${isDay(now + DAY) ? "tomorrow" : local(day, timeZone, { weekday: "long" })} ${name}`;
}

function roughly(t, now, timeZone, before) {
  if (t - now <= EXACT_DAYS * DAY) return `${before}${partOfDay(t, now, timeZone)}`;
  // A week ahead, the name of the day alone could mean today.
  return `around ${local(t, timeZone, t - now > 6 * DAY ? { weekday: "long", month: "short", day: "numeric" } : { weekday: "long" })}`;
}

export function describeEvent({ builds, peak, height, drops }, now, timeZone) {
  const isNow = t => t - now < NOW_HOURS * HOUR, when = (t, before = "") => roughly(t, now, timeZone, before);
  const falls = drops && `${drops.height < EVENT_MIN_HEIGHT_FT ? "fades" : roughHeight(drops.height) === roughHeight(height) ? "drops slightly" : `drops to ${roughHeight(drops.height)}`} ${when(drops.t, "by ")}`;
  if (isNow(peak)) return falls ? `At its peak now, ${falls}.` : "Stays near this height for the whole forecast.";
  const starts = builds == null || isNow(builds) ? "Building now" : `Builds from ${when(builds)}`.replace("from around", "around");
  return `${starts}, ${falls ? `peaks ${when(peak)}, ${falls}` : "and still building when the forecast ends"}.`;
}
