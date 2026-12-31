import { FEET, GRAVITY, SEAWATER_DENSITY } from "./swells.js";

const HOUR = 36e5;
const STEP_HOURS = 3;
// The model is wrong or missing right at the shore, so a spot takes the average of the water about a mile away.
const SPOT_RING_MILES = [0.7, 1.4];
const MILES_PER_DEGREE = 69.1;

// The coordinates are rounded, so the spacing comes from the whole axis and not from the first two points.
const position = (axis, value) => (value - axis[0]) / (axis.at(-1) - axis[0]) * (axis.length - 1);

/** The index of the model time nearest to `t`, or null when the model does not cover it. */
export function stepAt({ times }, t) {
  const step = times.reduce((best, time, i) => Math.abs(time - t) < Math.abs(times[best] - t) ? i : best, 0);
  return Math.abs(times[step] - t) <= STEP_HOURS * HOUR ? step : null;
}

/** The value between the model's points. `sea` is the share of the surrounding points that have one. Null means no data. */
function valueAt({ lats, lons }, values, step, lon, lat) {
  const x = position(lons, lon), y = position(lats, lat), i = Math.floor(x), j = Math.floor(y);
  if (i < 0 || j < 0 || i >= lons.length - 1 || j >= lats.length - 1) return null;
  const base = (step * lats.length + j) * lons.length + i, fx = x - i, fy = y - j;
  let total = 0, sea = 0;
  for (const [offset, weight] of [[0, (1 - fx) * (1 - fy)], [1, fx * (1 - fy)], [lons.length, (1 - fx) * fy], [lons.length + 1, fx * fy]]) {
    const value = values[base + offset];
    if (value >= 0) { total += value * weight; sea += weight; }
  }
  return sea > 0 ? { value: total / sea, sea } : null;
}

/** Wave height at a place. `sea` is the share of the model points around it that are water. */
export function heightAt(grid, step, lon, lat) {
  const found = valueAt(grid, grid.heights, step, lon, lat);
  return found && { ft: found.value * FEET, sea: found.sea };
}
export const powerAt = (grid, step, lon, lat) => valueAt(grid, grid.powers, step, lon, lat)?.value ?? null;
export const windSpeedAt = (grid, step, lon, lat) => valueAt(grid, grid.speeds, step, lon, lat)?.value ?? null;

// The power depends on the average period of the energy, which is about 0.9 of the period at the peak.
export const ENERGY_PERIOD_SHARE = 0.9;
// It is longer than the average period of the nearshore model, in which short waves count more. Chosen on buoy readings from July 2026, and checked on October and December.
export const ENERGY_TO_AVERAGE = 1.2;
/** The power in kilowatts that waves in deep water carry past each metre of their crest. */
export const powerKw = (metres, period, share = ENERGY_PERIOD_SHARE) => SEAWATER_DENSITY * GRAVITY ** 2 / (64 * Math.PI) * metres ** 2 * share * period / 1000;

/** The place itself, or for a place outside the model, the nearest one inside it. */
export function insideModel({ lats, lons }, lon, lat) {
  const clamp = (axis, value) => {
    const [low, high] = [axis[0], axis.at(-1)], edge = (high - low) * 1e-6;
    return Math.min(high - edge, Math.max(low + edge, value));
  };
  return [clamp(lons, lon), clamp(lats, lat)];
}

/** The power at each point of `waves`. `average` holds the average periods, at fewer points and not always at the same times. */
export function powersOf({ times, lats, lons, heights }, average) {
  const steps = times.map(t => average.times.indexOf(t)), places = lats.flatMap(lat => lons.map(lon => insideModel(average, lon, lat)));
  return heights.map((metres, k) => {
    const step = steps[Math.floor(k / places.length)], period = metres >= 0 && step >= 0 ? valueAt(average, average.periods, step, ...places[k % places.length]) : null;
    return period ? powerKw(metres, period.value, ENERGY_TO_AVERAGE) : NaN;
  });
}

/** The value at the nearest model point, or null on land. */
export function nearestValue({ lats, lons }, values, step, lon, lat) {
  const i = Math.round(position(lons, lon)), j = Math.round(position(lats, lat));
  if (i < 0 || j < 0 || i >= lons.length || j >= lats.length) return null;
  const value = values[(step * lats.length + j) * lons.length + i];
  return value >= 0 ? value : null;
}

/** The direction the strongest waves come from. */
export const directionAt = (grid, step, lon, lat) => nearestValue(grid, grid.directions, step, lon, lat);

/** The period of the strongest waves, at the nearest point that has one. A value between two swells would belong to neither. */
export function periodAt({ lats, lons, periods }, step, lon, lat) {
  const x = position(lons, lon), y = position(lats, lat), i = Math.min(Math.max(0, Math.floor(x)), lons.length - 2), j = Math.min(Math.max(0, Math.floor(y)), lats.length - 2);
  let best = null, least = Infinity;
  for (const [column, row] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) {
    const value = periods[(step * lats.length + row) * lons.length + column], away = Math.hypot(column - x, row - y);
    if (value > 0 && away < least) [best, least] = [value, away];
  }
  return best;
}

/** The highest waves inside `area`, which is west, south, east, north. */
export function highestIn({ lats, lons, heights }, step, [west, south, east, north]) {
  let best = { feet: 0 };
  lats.forEach((lat, j) => {
    if (lat < south || lat > north) return;
    lons.forEach((lon, i) => {
      const feet = heights[(step * lats.length + j) * lons.length + i] * FEET;
      if (lon >= west && lon <= east && feet > best.feet) best = { feet, lon, lat };
    });
  });
  return best;
}

/** Every place of at least `least` feet with no higher waves within `apart` degrees, highest first. */
export function peaksIn({ lats, lons, heights }, step, least, apart) {
  const places = lats.flatMap((lat, j) => lons.map((lon, i) => ({ feet: heights[(step * lats.length + j) * lons.length + i] * FEET, lon, lat })))
    .filter(p => p.feet >= least).sort((a, b) => b.feet - a.feet);
  return places.filter((p, i) => !places.slice(0, i).some(q => Math.hypot(q.lon - p.lon, q.lat - p.lat) <= apart));
}

function aroundSpot({ lats, lons }, values, step, lon, lat) {
  const [near, far] = SPOT_RING_MILES, across = MILES_PER_DEGREE * Math.cos(lat * Math.PI / 180), found = [];
  lats.forEach((y, j) => lons.forEach((x, i) => {
    const miles = Math.hypot((y - lat) * MILES_PER_DEGREE, (x - lon) * across), value = values[(step * lats.length + j) * lons.length + i];
    if (miles >= near && miles <= far && value >= 0) found.push(value);
  }));
  return found;
}
const averageOf = values => values.length ? values.reduce((total, value) => total + value, 0) / values.length : null;
export function spotFeet(grid, step, lon, lat) {
  const metres = averageOf(aroundSpot(grid, grid.heights, step, lon, lat));
  return metres == null ? null : metres * FEET;
}
export const spotPower = (grid, step, lon, lat) => averageOf(aroundSpot(grid, grid.powers, step, lon, lat));
/** The middle one of the periods around the spot, because the average of two swells is the period of neither. */
export function spotPeriod(grid, step, lon, lat) {
  const periods = aroundSpot(grid, grid.periods, step, lon, lat).sort((a, b) => a - b);
  return periods[Math.floor(periods.length / 2)] ?? null;
}
