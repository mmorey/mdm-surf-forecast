export const FEET = 3.28084;
const GRAVITY = 9.81;
const SEAWATER_DENSITY = 1025;
export const CHOP_BELOW_S = 6;
export const MAIN_FROM_S = 10;

// Chosen on 44 readings of buoy 51201 against Surfline's swell list. On 2,183 other readings
// from 18 buoys, F1 was 0.59, and the best other pair (0.60 and 20 degrees) reached only 0.61.
export const MERGE_VALLEY_RATIO = 0.75;
export const MERGE_ANGLE_DEG = 20;

// Two swells from different sides can share one hump, and their average direction is one that neither has.
// On the same 18 buoys this helped West (F1 0.46 to 0.50) and left the rest unchanged.
export const TURN_ANGLE_DEG = 60;
export const TURN_MIN_HEIGHT_FT = 0.5;

const sum = values => values.reduce((a, b) => a + b, 0);

export function bandWidths(freqs) {
  const n = freqs.length;
  const mids = freqs.slice(1).map((f, i) => (freqs[i] + f) / 2);
  const lo = [2 * freqs[0] - mids[0], ...mids];
  const hi = [...mids, 2 * freqs[n - 1] - mids[n - 2]];
  return lo.map((l, i) => hi[i] - l);
}

const overlap = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

// The 64 bands of the buoy that the joining settings were chosen on.
const STANDARD_BANDS = [...Array.from({ length: 15 }, (_, k) => 0.025 + 0.005 * k), 0.10125, ...Array.from({ length: 48 }, (_, k) => 0.11 + 0.01 * k)];

/** Newer buoys report 100 narrower bands, where noise makes false peaks. Average those onto the standard bands. */
export function toStandardBands({ freqs, density, directions }) {
  if (freqs.length <= STANDARD_BANDS.length) return { freqs, density, directions };
  const widths = bandWidths(freqs), targets = bandWidths(STANDARD_BANDS);
  const bands = STANDARD_BANDS.map((f, j) => {
    const energy = freqs.map((g, k) => density[k] * overlap(f - targets[j] / 2, f + targets[j] / 2, g - widths[k] / 2, g + widths[k] / 2));
    return { density: sum(energy) / targets[j], direction: meanDirection(energy, directions, 0, freqs.length) };
  });
  return { freqs: STANDARD_BANDS, density: bands.map(b => b.density), directions: bands.map(b => b.direction) };
}

export const angleBetween = (a, b) => Math.abs((((a - b + 180) % 360) + 360) % 360 - 180);

export const heightFt = m0 => 4 * Math.sqrt(m0) * FEET;

/** Energy in one wavelength, per metre of crest, of a deep-water wave (height in feet). */
export function energyKj(height, period) {
  const wavelength = GRAVITY * period ** 2 / (2 * Math.PI);
  return SEAWATER_DENSITY * GRAVITY * (height / FEET) ** 2 / 8 * wavelength / 1000;
}

export const kind = period => period < CHOP_BELOW_S ? "chop" : period >= MAIN_FROM_S ? "main" : "wind";

function meanDirection(energy, dirs, lo, hi) {
  let x = 0, y = 0;
  for (let k = lo; k < hi; k++) {
    if (dirs[k] == null) continue;
    x += energy[k] * Math.cos(dirs[k] * Math.PI / 180);
    y += energy[k] * Math.sin(dirs[k] * Math.PI / 180);
  }
  return Math.hypot(x, y) > 0 ? (Math.atan2(y, x) * 180 / Math.PI + 360) % 360 : null;
}

/** Cut a part where the mean directions on both sides differ most, if that is a sharp turn. */
function cutAtTurns(part, density, energy, dirs) {
  const { lo, hi } = part;
  let best = null;
  for (let k = lo + 1; k < hi; k++) {
    if ([[lo, k], [k, hi]].some(([a, b]) => heightFt(sum(energy.slice(a, b))) < TURN_MIN_HEIGHT_FT)) continue;
    const before = meanDirection(energy, dirs, lo, k), after = meanDirection(energy, dirs, k, hi);
    if (before == null || after == null) continue;
    const turn = angleBetween(before, after);
    if (turn >= TURN_ANGLE_DEG && (!best || turn > best.turn)) best = { turn, k };
  }
  if (!best) return [part];
  return [[lo, best.k], [best.k, hi]].flatMap(([a, b]) => {
    let peak = a;
    for (let k = a; k < b; k++) if (density[k] > density[peak]) peak = k;
    return cutAtTurns({ lo: a, hi: b, peak }, density, energy, dirs);
  });
}

/**
 * Return swells, most energy first.
 *
 * freqs in Hz ascending, density in m2/Hz, dirs in degrees the waves come from
 * (null where missing). `lo` and `hi` index the bands each swell covers.
 */
export function split(freqs, density, dirs) {
  const n = freqs.length, widths = bandWidths(freqs);
  const energy = density.map((d, k) => d * widths[k]);
  const peaks = density.flatMap((d, k) =>
    d > 0 && (k === 0 || d > density[k - 1]) && (k === n - 1 || d >= density[k + 1]) ? [k] : []);
  if (!peaks.length) return [];
  const valleys = peaks.slice(1).map((q, i) => {
    let lowest = peaks[i];
    for (let k = lowest; k <= q; k++) if (density[k] < density[lowest]) lowest = k;
    return lowest;
  });
  const parts = peaks.map((peak, i) => ({ lo: i ? valleys[i - 1] : 0, hi: valleys[i] ?? n, peak }));

  for (;;) {
    let best = null;
    for (let j = 0; j + 1 < parts.length; j++) {
      const a = parts[j], b = parts[j + 1];
      const ratio = density[b.lo] / Math.min(density[a.peak], density[b.peak]);
      const da = meanDirection(energy, dirs, a.lo, a.hi), db = meanDirection(energy, dirs, b.lo, b.hi);
      const aligned = da == null || db == null || angleBetween(da, db) <= MERGE_ANGLE_DEG;
      // A swell gets one kind, so joining two kinds would hide one of them.
      const sameKind = kind(1 / freqs[a.peak]) === kind(1 / freqs[b.peak]);
      if (ratio >= MERGE_VALLEY_RATIO && aligned && sameKind && (!best || ratio >= best.ratio)) best = { ratio, j };
    }
    if (!best) break;
    const a = parts[best.j], [b] = parts.splice(best.j + 1, 1);
    a.hi = b.hi;
    if (density[b.peak] > density[a.peak]) a.peak = b.peak;
  }

  return rank(parts.flatMap(part => cutAtTurns(part, density, energy, dirs)).map(({ lo, hi, peak }) => {
    const height = heightFt(sum(energy.slice(lo, hi))), period = 1 / freqs[peak];
    return { height, period, energy: energyKj(height, period), direction: meanDirection(energy, dirs, lo, hi), kind: kind(period), lo, hi };
  }));
}

/** Height of all energy at 10 s or longer. Unlike a sum over swells, this does
 * not jump when one swell's peak drifts across the 10 s limit. */
export function longPeriodHeight(freqs, density) {
  const widths = bandWidths(freqs);
  return heightFt(sum(freqs.map((f, k) => 1 / f >= MAIN_FROM_S ? density[k] * widths[k] : 0)));
}

export const rank = swells => [...swells].sort((a, b) => energyKj(b.height, b.period) - energyKj(a.height, a.period));

export const strongestMain = swells => rank(swells).find(s => s.kind === "main") ?? null;

/** Wave energy adds, so heights combine as the root of the sum of squares. */
export const combine = heights => Math.sqrt(sum(heights.map(h => h * h)));

export const kindHeight = (swells, wanted) => combine(swells.filter(s => s.kind === wanted).map(s => s.height));
