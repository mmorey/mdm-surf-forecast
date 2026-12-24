import { directionAt, heightAt, nearestValue } from "./waves.js";

const EARTH_RADIUS_MILES = 3958.8;
const GRAVITY = 9.81;
const MPH_PER_METRE_PER_SECOND = 2.23694;
const HOUR = 36e5;
const rad = degrees => degrees * Math.PI / 180, deg = radians => radians * 180 / Math.PI;

/** Places are [longitude, latitude]. */
function angleBetween([lon1, lat1], [lon2, lat2]) {
  const half = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(half)));
}
export const milesBetween = (from, to) => angleBetween(from, to) * EARTH_RADIUS_MILES;

/** The compass direction to take at `from` to reach `to` by the shortest way. */
export function bearing([lon1, lat1], [lon2, lat2]) {
  const across = rad(lon2 - lon1);
  return (deg(Math.atan2(Math.sin(across) * Math.cos(rad(lat2)),
    Math.cos(rad(lat1)) * Math.sin(rad(lat2)) - Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(across))) + 360) % 360;
}

/** A place on the shortest way. `share` is 0 at `from` and 1 at `to`. */
export function placeAlong(from, to, share) {
  const angle = angleBetween(from, to), a = Math.sin((1 - share) * angle) / Math.sin(angle), b = Math.sin(share * angle) / Math.sin(angle);
  const [x, y, z] = [([lon, lat]) => Math.cos(rad(lat)) * Math.cos(rad(lon)), ([lon, lat]) => Math.cos(rad(lat)) * Math.sin(rad(lon)), ([, lat]) => Math.sin(rad(lat))]
    .map(part => a * part(from) + b * part(to));
  return [(deg(Math.atan2(y, x)) + 360) % 360, deg(Math.atan2(z, Math.hypot(x, y)))];
}

/** The speed of a group of swell waves in deep water. Each single wave is twice as fast, but it dies out at the front of the group. */
export const swellMph = period => GRAVITY * period / (4 * Math.PI) * MPH_PER_METRE_PER_SECOND;
export const travelMs = (miles, period) => miles / swellMph(period) * HOUR;

const STORM_RADIUS_MILES = 500, STORM_HEIGHT_SHARE = 0.6;
/** Near the center of a storm the waves turn in every direction, so one point says little.
 * This finds the high waves around `from` that aim best at `to`. `gap` is how many degrees they miss it by. */
export function bestAimed(waves, directions, step, from, to) {
  const height = heightAt(waves, step, ...from)?.ft;
  let best = null;
  for (const lat of directions.lats) for (const lon of directions.lons) {
    if (milesBetween(from, [lon, lat]) > STORM_RADIUS_MILES) continue;
    const origin = directionAt(directions, step, lon, lat), feet = heightAt(waves, step, lon, lat)?.ft;
    if (origin == null || !(feet >= height * STORM_HEIGHT_SHARE)) continue;
    const gap = Math.abs((origin + 180 - bearing([lon, lat], to) + 900) % 360 - 180);
    if (!best || gap < best.gap) best = { gap, feet, period: nearestValue(directions, directions.periods, step, lon, lat) };
  }
  return best;
}

const LAND_STEP_DEG = 0.5, NEAR_ENDS_DEG = 4;
/** The model has a point every degree here, so this finds continents and large islands but not small ones. */
export function crossesLand(waves, from, to) {
  const length = deg(angleBetween(from, to));
  let onLand = 0;
  for (let at = NEAR_ENDS_DEG; at < length - NEAR_ENDS_DEG; at += LAND_STEP_DEG) {
    const [lon, lat] = placeAlong(from, to, at / length), found = heightAt(waves, 0, lon, lat);
    onLand = found?.sea >= 0.5 ? 0 : onLand + 1;
    if (onLand >= 2) return true;
  }
  return false;
}
