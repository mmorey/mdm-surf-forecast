const DAY = 864e5, J2000 = Date.UTC(2000, 0, 1, 12);
const sin = d => Math.sin(d * Math.PI / 180), cos = d => Math.cos(d * Math.PI / 180);
// Air bends sunlight, and the sun counts as up while any part of its disc shows.
export const HORIZON_DEG = -0.833;
// Civil twilight: under a clear sky there is enough light to see without a lamp.
export const TWILIGHT_DEG = -6;

/** First light, sunrise, sunset and last light, in ms, of the solar day whose noon is `day` days after 1 January 2000 at this longitude. */
function sunOf(day, [lat, lon]) {
  const n = day - lon / 360;
  const anomaly = 357.5291 + 0.98560028 * n;
  const center = 1.9148 * sin(anomaly) + 0.02 * sin(2 * anomaly) + 0.0003 * sin(3 * anomaly);
  const longitude = anomaly + center + 282.9372;
  const noon = J2000 + (n + 0.0053 * sin(anomaly) - 0.0069 * sin(2 * longitude)) * DAY;
  const tilt = Math.asin(sin(longitude) * sin(23.44)) * 180 / Math.PI;
  const halfDay = height => Math.acos((sin(height) - sin(lat) * sin(tilt)) / (cos(lat) * cos(tilt))) / 2 / Math.PI * DAY;
  const sunUp = halfDay(HORIZON_DEG), light = halfDay(TWILIGHT_DEG);
  return { dawn: noon - light, rise: noon - sunUp, set: noon + sunUp, dusk: noon + light };
}

/** Every solar day that touches the time from t0 to t1. */
export function sunDays(t0, t1, at) {
  const first = Math.floor((t0 - J2000) / DAY) - 1, last = Math.ceil((t1 - J2000) / DAY) + 1;
  return Array.from({ length: last - first + 1 }, (_, i) => sunOf(first + i, at)).filter(d => d.set > t0 - DAY && d.rise < t1 + DAY);
}

/** Times from sunset to the next sunrise, cut to the span from t0 to t1. */
export function nights(t0, t1, at) {
  const days = sunDays(t0, t1, at);
  return days.slice(1).map((d, i) => [Math.max(t0, days[i].set), Math.min(t1, d.rise)]).filter(([from, to]) => to > from);
}
