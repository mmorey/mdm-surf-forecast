import * as swells from "./swells.js";
import { bearing, milesBetween, travelMs } from "./travel.js";

const HOUR = 36e5;
/** NDBC buoys northwest of Kauai, best first. A northwest swell passes them hours before it reaches Oahu. */
export const OFFSHORE_BUOYS = [{ id: "51101", at: [-162.058, 24.321] }, { id: "51001", at: [-162.279, 23.445] }];

// One reading of a small, new swell is noisy, so we average the last readings, about 30 minutes apart.
export const AVERAGE_HOURS = 2;
export const OLDEST_HOURS = 3;
export const MIN_OFFSHORE_FT = 1;
// A swell that goes more than this far past Oahu says little about the waves here.
export const MAX_MISS_DEG = 60;

// Chosen on 45 days of readings up to 27 December 2026. This found 7 new swells for Waimea Bay, and all 7 arrived.
export const NEW_FROM_S = 14;
export const NEW_FROM_FT = 1.5;
export const NEW_BELOW_SHARE = 0.5;
// A swell gets a little longer or shorter on the way, and the bands of the two buoys differ.
const PERIOD_SHARE = 0.85;

function averageSpectrum(records) {
  const { freqs } = records[0];
  const density = freqs.map((_, k) => records.reduce((total, r) => total + r.density[k], 0) / records.length);
  const directions = freqs.map((_, k) => {
    let x = 0, y = 0;
    for (const { density, directions } of records) if (directions[k] != null) {
      x += density[k] * Math.cos(directions[k] * Math.PI / 180);
      y += density[k] * Math.sin(directions[k] * Math.PI / 180);
    }
    return x || y ? (Math.atan2(y, x) * 180 / Math.PI + 360) % 360 : null;
  });
  return { freqs, density, directions };
}

/** The groundswells at an offshore buoy that travel toward `to`, longest period first, and when each one reaches it.
 * `records` are oldest first. */
export function swellsOnTheirWay(records, from, to) {
  const newest = records.at(-1).t, { freqs, density, directions } = averageSpectrum(records.filter(r => r.t > newest - AVERAGE_HOURS * HOUR));
  const miles = milesBetween(from, to), course = bearing(from, to);
  const found = swells.split(freqs, density, directions).filter(s => s.kind === "main" && s.height >= MIN_OFFSHORE_FT && s.direction != null)
    // The front of a swell is a line, so a swell that passes at an angle needs less than the whole distance.
    .map(s => ({ ...s, toward: Math.cos((s.direction + 180 - course) * Math.PI / 180) }))
    .filter(s => s.toward >= Math.cos(MAX_MISS_DEG * Math.PI / 180))
    .map(({ height, period, direction, kind, toward }) => ({ height, period, direction, kind, arrives: newest + travelMs(miles * toward, period) }));
  return { time: newest, miles, swells: found.sort((a, b) => b.period - a.period) };
}

/** Whether a swell offshore is not yet at the buoy near the shore. `share` is the part of the height that usually gets there. */
export function isNew({ period, height }, spectrum, share) {
  if (period < NEW_FROM_S || height < NEW_FROM_FT) return false;
  return swells.combine(spectrum.filter(band => band.period >= period * PERIOD_SHARE).map(band => band.height)) < height * share * NEW_BELOW_SHARE;
}
