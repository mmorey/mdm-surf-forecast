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

/** The part of a swell's height that reaches a shore. `share` is one number, or a list of [direction, part] in clockwise order. */
export function shareFrom(share, direction) {
  if (!Array.isArray(share)) return share;
  const start = share[0][0], turn = d => (d - start + 540) % 360 - 180;
  const points = share.map(([d, part]) => [(d - start + 360) % 360, part]), at = turn(direction), next = points.findIndex(([d]) => d >= at);
  if (next < 0) return points.at(-1)[1];
  if (next === 0) return points[0][1];
  const [[d0, p0], [d1, p1]] = points.slice(next - 1, next + 1);
  return p0 + (p1 - p0) * (at - d0) / (d1 - d0);
}

/** The swells as we expect them at a shore that they reach by bending around the island. `offshore` has the height and direction before that. */
export const afterWrap = (found, share, { from, turn }) => found
  .map(s => ({ ...s, offshore: { height: s.height, direction: s.direction }, height: s.height * shareFrom(share, s.direction), direction: (turn * (from - s.direction) + 360) % 360 < 180 ? from : s.direction }))
  .filter(s => s.height >= MIN_EXPECTED_FT);

/** Whether a swell offshore is not yet at the buoy near the shore. `share` is the part of the height that usually gets there. */
export function isNew({ period, height }, spectrum, share) {
  if (period < NEW_FROM_S || height < NEW_FROM_FT) return false;
  return swells.combine(spectrum.filter(band => band.period >= period * PERIOD_SHARE).map(band => band.height)) < height * share * NEW_BELOW_SHARE;
}

/** The CDIP buoy at Aunuu in American Samoa. A swell from the storms near New Zealand passes it 3 to 4 days before it reaches Oahu. */
export const SAMOA = { cdip: "189", at: [-170.501, -14.272] };
// Chosen on readings from 9 May to 19 July 2026, and checked on the readings until 30 September.
export const SAMOA_MAX_MISS_DEG = 40;
export const SAMOA_PERIODS = { from: 13, to: 26 };
export const SAMOA_DAYS_AHEAD = 3;
export const MIN_EXPECTED_FT = 1;
// The swell takes days, so a gap of some hours at the buoy does no harm.
export const SAMOA_OLDEST_HOURS = 12;
const AROUND_HOURS = 3, PEAK_HOURS = 12;

/** The peaks of the south swell that the readings at Samoa let us expect at `to`. Each period travels at its own speed.
 * `records` cover the slowest period's travel time. `share` is the part of the height that usually gets there. */
export function expectedFromSamoa(records, to, share, now) {
  const { freqs } = records[0], widths = swells.bandWidths(freqs), miles = milesBetween(SAMOA.at, to), course = bearing(SAMOA.at, to);
  const aimed = direction => direction != null && Math.abs(swells.angleBetween(direction + 180, course)) <= SAMOA_MAX_MISS_DEG;
  const bands = freqs.map((f, k) => ({ period: 1 / f, k })).filter(({ period }) => period >= SAMOA_PERIODS.from && period < SAMOA_PERIODS.to)
    .map(({ period, k }) => ({ period, readings: records.map(r => ({ arrives: Date.parse(r.time) + travelMs(miles, period), energy: aimed(r.directions[k]) ? r.density[k] * widths[k] : 0 })) }));
  const at = t => {
    const parts = bands.map(({ period, readings }) => {
      const near = readings.filter(r => Math.abs(r.arrives - t) <= AROUND_HOURS * HOUR);
      return { period, energy: near.reduce((total, r) => total + r.energy, 0) / (near.length || 1) };
    });
    return { arrives: t, height: share * swells.heightFt(parts.reduce((total, p) => total + p.energy, 0)), period: parts.reduce((a, b) => b.energy > a.energy ? b : a).period };
  };
  const start = Math.ceil(now / HOUR), hours = Array.from({ length: SAMOA_DAYS_AHEAD * 24 + 2 * PEAK_HOURS + 1 }, (_, i) => at((start - PEAK_HOURS + i) * HOUR));
  const peaks = hours.filter((hour, i) => i >= PEAK_HOURS && i < hours.length - PEAK_HOURS && hour.height >= MIN_EXPECTED_FT
    && hours.slice(i - PEAK_HOURS, i).every(h => h.height < hour.height) && hours.slice(i + 1, i + PEAK_HOURS + 1).every(h => h.height <= hour.height));
  return { time: records.at(-1).time, miles, direction: bearing(to, SAMOA.at), peaks };
}

const LABEL_ROOM = 30;
/** How far a swell has come, from 0 at the first buoy to 1 at the shore, or null when it has already arrived. */
export const shareOfWay = (passed, arrives, now) => now >= arrives ? null : Math.max(0, (now - passed) / (arrives - passed));

/** Swells too close together for a label each, joined from the first buoy to the shore. */
export function groupFronts(fronts, length, room = LABEL_ROOM) {
  const groups = [];
  for (const front of fronts.filter(f => f.share != null).sort((a, b) => a.share - b.share)) {
    const last = groups.at(-1);
    if (last && (front.share - last.at(-1).share) * length < room) last.push(front);
    else groups.push([front]);
  }
  return groups;
}
