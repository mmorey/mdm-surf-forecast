export const FEET = 3.28084;
export const GRAVITY = 9.81;
export const SEAWATER_DENSITY = 1025;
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

// Two swells with the same period cannot be cut along the curve. When the waves in a part agree on a direction
// less than this (0 is none, 1 is all), fit two directions. At West (buoy 51212) this raised F1
// from 0.50 to 0.54, and at the other 17 buoys it changed almost nothing.
export const AGREEMENT_BELOW = 0.5;
export const FIT_MIN_HEIGHT_FT = 0.8;
const FIT_FROM_HEIGHT_FT = 1;
const FIT_MIN_APART_DEG = 70;
const FIT_STEP_DEG = 10;
const FIT_FOCUS = [0.8, 0.86, 0.9, 0.94, 0.97, 0.99];

const sum = values => values.reduce((a, b) => a + b, 0);
const average = (values, weights) => sum(values.map((v, i) => v * weights[i])) / (sum(weights) || 1);
const clamp = share => Math.max(0, Math.min(1, share));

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
export function toStandardBands({ freqs, density, directions, moments }) {
  if (freqs.length <= STANDARD_BANDS.length) return { freqs, density, directions, moments };
  const widths = bandWidths(freqs), targets = bandWidths(STANDARD_BANDS);
  const bands = STANDARD_BANDS.map((f, j) => {
    const energy = freqs.map((g, k) => density[k] * overlap(f - targets[j] / 2, f + targets[j] / 2, g - widths[k] / 2, g + widths[k] / 2));
    return { density: sum(energy) / targets[j], direction: meanDirection(energy, directions, 0, freqs.length), moments: moments?.map(m => average(m, energy)) };
  });
  return { freqs: STANDARD_BANDS, density: bands.map(b => b.density), directions: bands.map(b => b.direction), moments: moments?.map((_, i) => bands.map(b => b.moments[i])) };
}

export const angleBetween = (a, b) => Math.abs((((a - b + 180) % 360) + 360) % 360 - 180);

export const heightFt = m0 => 4 * Math.sqrt(m0) * FEET;

/** Energy in one wavelength, per metre of crest, of a deep-water wave (height in feet). */
export function energyKj(height, period) {
  const wavelength = GRAVITY * period ** 2 / (2 * Math.PI);
  return SEAWATER_DENSITY * GRAVITY * (height / FEET) ** 2 / 8 * wavelength / 1000;
}

/** What each band of the spectrum holds on its own. */
export function bandDetails(freqs, density, directions) {
  const widths = bandWidths(freqs);
  return freqs.map((f, k) => ({ period: 1 / f, density: density[k], height: heightFt(density[k] * widths[k]), direction: directions[k] }));
}

/** The energy of all waves together. Each band counts with its own period, so this needs no split into swells. */
export const totalEnergy = bands => sum(bands.map(b => energyKj(b.height, b.period)));

/** About how many waves an hour are higher than `feet`, trough to crest, among the waves of `fromPeriod` seconds or longer.
 * Single waves in open water follow a Rayleigh distribution. Against waves counted in 1,080 to 2,880 hours of motion at each of the four buoys, the mean was 4% to 9% too high. */
export function wavesPerHour(bands, feet, fromPeriod) {
  const counted = bands.filter(b => b.period >= fromPeriod), height2 = sum(counted.map(b => b.height ** 2));
  if (!height2) return 0;
  const crossings = Math.sqrt(sum(counted.map(b => (b.height / b.period) ** 2)) / height2);
  return 3600 * crossings * Math.exp(-2 * feet ** 2 / height2);
}

/** The part of a swell's energy that one of its bands holds, from 0 to 1. */
export const shareOf = (band, { lo, hi }, bands) => band.height ** 2 / sum(bands.slice(lo, hi).map(b => b.height ** 2));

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

const FIT_DIRECTIONS = Array.from({ length: 360 / FIT_STEP_DEG }, (_, i) => {
  const a = i * FIT_STEP_DEG * Math.PI / 180;
  return { degrees: i * FIT_STEP_DEG, moments: [Math.cos(a), Math.sin(a), Math.cos(2 * a), Math.sin(2 * a)] };
});

/** Find the two directions, equally focused, whose mix comes closest to the measured moments. */
function fitTwoDirections(measured) {
  let best = null;
  for (const focus of FIT_FOCUS) {
    // For a normal spread of directions, the second pair of moments shrinks with the fourth power.
    const shrink = [focus, focus, focus ** 4, focus ** 4];
    FIT_DIRECTIONS.forEach((a, i) => FIT_DIRECTIONS.slice(i + 1).forEach(b => {
      if (angleBetween(a.degrees, b.degrees) < FIT_MIN_APART_DEG) return;
      const gap = shrink.map((s, m) => s * (a.moments[m] - b.moments[m]));
      const rest = shrink.map((s, m) => measured[m] - s * b.moments[m]);
      const share = clamp(sum(gap.map((g, m) => g * rest[m])) / sum(gap.map(g => g * g)));
      const error = sum(gap.map((g, m) => (rest[m] - share * g) ** 2));
      if (!best || error < best.error) best = { error, a, b, focus };
    }));
  }
  return best;
}

/** Share a part between two directions if its waves have no single one. Both keep the same bands. */
function shareBetweenDirections({ lo, hi }, freqs, density, energy, moments) {
  const part = energy.slice(lo, hi);
  if (heightFt(sum(part)) < FIT_FROM_HEIGHT_FT) return null;
  const measured = moments.map(m => average(m.slice(lo, hi), part));
  if (Math.hypot(measured[0], measured[1]) >= AGREEMENT_BELOW) return null;
  const { a, b, focus } = fitTwoDirections(measured);
  const gap = [0, 1].map(m => focus * (a.moments[m] - b.moments[m]));
  const shares = part.map((_, k) => clamp(sum(gap.map((g, m) => g * (moments[m][lo + k] - focus * b.moments[m]))) / sum(gap.map(g => g * g))));
  const both = [[a, shares], [b, shares.map(s => 1 - s)]].map(([{ degrees }, own]) => {
    const strength = own.map((s, k) => s * density[lo + k]);
    return { height: heightFt(sum(own.map((s, k) => s * part[k]))), period: 1 / freqs[lo + strength.indexOf(Math.max(...strength))], direction: degrees };
  });
  return both.every(s => s.height >= FIT_MIN_HEIGHT_FT) ? both : null;
}

/**
 * Return swells, most power first.
 *
 * freqs in Hz ascending, density in m2/Hz, dirs in degrees the waves come from
 * (null where missing). `lo` and `hi` index the bands each swell covers.
 * `moments` is optional: the buoy's a1, b1, a2 and b2 for each band.
 */
export function split(freqs, density, dirs, moments) {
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

  return rank(parts.flatMap(part => cutAtTurns(part, density, energy, dirs)).flatMap(part => {
    const { lo, hi, peak } = part;
    const found = moments && shareBetweenDirections(part, freqs, density, energy, moments)
      || [{ height: heightFt(sum(energy.slice(lo, hi))), period: 1 / freqs[peak], direction: meanDirection(energy, dirs, lo, hi) }];
    return found.map(({ height, period, direction }) => ({ height, period, energy: energyKj(height, period), direction, kind: kind(period), lo, hi }));
  }));
}

/** Height of all energy at 10 s or longer. Unlike a sum over swells, this does
 * not jump when one swell's peak drifts across the 10 s limit. */
export function longPeriodHeight(freqs, density) {
  const widths = bandWidths(freqs);
  return heightFt(sum(freqs.map((f, k) => 1 / f >= MAIN_FROM_S ? density[k] * widths[k] : 0)));
}

/** Most power first. Power grows with height² × period, which also sets the height of breaking waves. */
const strength = ({ height, period }) => height ** 2 * period;
export const rank = swells => [...swells].sort((a, b) => strength(b) - strength(a));

export const strongestMain = swells => rank(swells).find(s => s.kind === "main") ?? null;

/** Wave energy adds, so heights combine as the root of the sum of squares. */
export const combine = heights => Math.sqrt(sum(heights.map(h => h * h)));

export const kindHeight = (swells, wanted) => combine(swells.filter(s => s.kind === wanted).map(s => s.height));
