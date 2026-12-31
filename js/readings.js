/** Each compass has its center at 0, 0. North is up, and y grows down. */
export const RIM = 138, READING = { halfWidth: 29, halfHeight: 17 };
const GRID = 4, HALF_WEDGE_DEG = 6, RAD = Math.PI / 180;
export const polar = (angle, distance) => [Math.sin(angle * RAD) * distance, -Math.cos(angle * RAD) * distance];
export const turn = (from, to) => (to - from + 540) % 360 - 180;

/** Each swell is a row of lines this many degrees to each side. They end at the island. */
export const LINE_HALF_DEG = 6.2, NEAREST_LINE = 22;
const SHORTEST = 40, LONGEST = 94, GAP_FOR_SECOND = 1.05;
/** How far out the lines of a swell start. `share` is its energy as a part of the strongest swell. */
export const reachOf = share => SHORTEST + (LONGEST - SHORTEST) * Math.sqrt(share);
/** The distance of each line from the center. While `phase` goes from 0 to 1, each line moves in to the place of the next one. */
export const lineDistances = (period, reach, phase) => {
  const gap = period * GAP_FOR_SECOND;
  return Array.from({ length: Math.ceil(reach / gap) }, (_, i) => (i + 1 - phase) * gap);
};

const orders = list => list.length < 2 ? [list] : list.flatMap((item, i) => orders(list.toSpliced(i, 1)).map(rest => [item, ...rest]));

/**
 * Puts each reading in a free spot next to its mark: a wedge from the center, or a point near the rim, such as the wind arrow.
 * `marks` are { direction, from, to } and `blocks` are the parts to keep clear, as [x, y, half width, half height].
 * In a crowd, the first marks get the best spots, so put the strongest swell first.
 * Returns a spot for each mark, or null where no spot is free.
 */
export function placeReadings(marks, blocks) {
  const { halfWidth, halfHeight } = READING;
  const wedges = marks.filter(m => m.from === 0);
  const solid = [[0, 0, 7, 7], ...blocks, ...wedges.flatMap(({ direction, to }) => Array.from({ length: Math.ceil(to / 4) }, (_, i) => Math.min(to, 4 * i + 4))
    .flatMap(reach => [-HALF_WEDGE_DEG, 0, HALF_WEDGE_DEG].map(side => [...polar(direction + side, reach), 1, 1])))];
  // The slider draws a compass many times a second, so this marks the taken places on a grid and measures each distance once.
  const size = Math.floor(2 * RIM / GRID) + 1, taken = new Uint8Array(size * size), cell = v => (v + RIM) / GRID;
  for (const [bx, by, w, h] of solid)
    for (let i = Math.max(0, Math.floor(cell(bx - halfWidth - w)) + 1); i < size && i * GRID - RIM < bx + halfWidth + w; i++)
      for (let j = Math.max(0, Math.floor(cell(by - halfHeight - h)) + 1); j < size && j * GRID - RIM < by + halfHeight + h; j++) taken[i * size + j] = 1;
  const spots = [];
  for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) {
    const x = i * GRID - RIM, y = j * GRID - RIM;
    if (!taken[i * size + j] && Math.hypot(Math.abs(x) + halfWidth - 5, Math.abs(y) + halfHeight - 4) < RIM - 2) spots.push({ x, y, angle: Math.atan2(x, -y) / RAD, middle: Math.hypot(x, y) });
  }

  const nearest = marks.map(({ direction, from, to }) => {
    const [ux, uy] = polar(direction, 1);
    return spots.map(({ x, y }) => {
      const along = Math.min(to, Math.max(from || to * 0.55, x * ux + y * uy)), mx = along * ux, my = along * uy;
      return { mx, my, own: Math.hypot(x - mx, y - my) };
    });
  });
  // The line from a reading to its swell must not cross the island.
  const crosses = ({ x, y }, { mx, my }) =>
    [0.2, 0.35, 0.5, 0.65, 0.8].some(part => blocks.some(([bx, by, w, h]) => Math.abs(x + (mx - x) * part - bx) < w && Math.abs(y + (my - y) * part - by) < h));
  // On the far side of another wedge, a reading seems to belong to that wedge.
  const passed = (others, direction, { angle, middle }) => {
    const side = turn(direction, angle);
    return others.reduce((cost, { other, to }) => cost + (!(other * side > 0 && Math.abs(other) < Math.abs(side)) ? 0 : middle < to + 20 ? 60 : 25), 0);
  };
  const choices = marks.map((mark, m) => {
    const others = wedges.filter(o => o !== mark).map(o => ({ other: turn(mark.direction, o.direction), to: o.to }));
    return spots.map((spot, k) => {
      const near = nearest[m][k], { own } = near;
      return { x: spot.x, y: spot.y, cost: own + (nearest.some((list, o) => o !== m && list[k].own < own) ? 8 : 0)
        + (mark.from === 0 ? passed(others, mark.direction, spot) + (own > 30 && crosses(spot, near) ? 80 : 0) : 0) };
    }).sort((a, b) => a.cost - b.cost);
  });

  let best = { cost: Infinity };
  for (const order of orders(marks.map((_, i) => i))) {
    const placed = marks.map(() => null);
    let cost = 0;
    for (const i of order) {
      const spot = choices[i].find(({ x, y }) => !placed.some(p => p && Math.abs(p.x - x) < 2 * halfWidth && Math.abs(p.y - y) < 2 * halfHeight));
      placed[i] = spot ?? null;
      cost += (spot?.cost ?? 1000) * (1 + 0.5 * (marks.length - 1 - i));
      if (cost >= best.cost) break;
    }
    if (cost < best.cost) best = { cost, placed };
  }
  return best.placed ?? [];
}
