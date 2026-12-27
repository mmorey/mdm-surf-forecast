/** The compass in "Right now" has its center at 0, 0. North is up, and y grows down. */
export const RIM = 138, READING = { halfWidth: 29, halfHeight: 17 };
const GRID = 4, HALF_WEDGE_DEG = 5, RAD = Math.PI / 180;
export const polar = (angle, distance) => [Math.sin(angle * RAD) * distance, -Math.cos(angle * RAD) * distance];
const turn = (from, to) => (to - from + 540) % 360 - 180;
const orders = list => list.length < 2 ? [list] : list.flatMap((item, i) => orders(list.toSpliced(i, 1)).map(rest => [item, ...rest]));

/**
 * Puts each reading in a free spot next to its mark: a wedge from the center, or a point near the rim, such as the wind arrow.
 * `marks` are { direction, from, to } and `blocks` are the parts to keep clear, as [x, y, half width, half height].
 * Returns a spot for each mark, or null where no spot is free.
 */
export function placeReadings(marks, blocks) {
  const { halfWidth, halfHeight } = READING;
  const wedges = marks.filter(m => m.from === 0);
  const solid = [[0, 0, 7, 7], ...blocks, ...wedges.flatMap(({ direction, to }) => Array.from({ length: Math.ceil(to / 4) }, (_, i) => Math.min(to, 4 * i + 4))
    .flatMap(reach => [-HALF_WEDGE_DEG, 0, HALF_WEDGE_DEG].map(side => [...polar(direction + side, reach), 1, 1])))];
  const spots = [];
  for (let x = -RIM; x <= RIM; x += GRID) for (let y = -RIM; y <= RIM; y += GRID)
    if (Math.hypot(Math.abs(x) + halfWidth - 5, Math.abs(y) + halfHeight - 4) < RIM - 2
      && !solid.some(([bx, by, w, h]) => Math.abs(bx - x) < halfWidth + w && Math.abs(by - y) < halfHeight + h)) spots.push([x, y]);

  const distance = ({ direction, from, to }, x, y) => {
    const [ux, uy] = polar(direction, 1), along = Math.min(to, Math.max(from || to * 0.55, x * ux + y * uy));
    return Math.hypot(x - along * ux, y - along * uy);
  };
  // On the far side of another wedge, a reading seems to belong to that wedge.
  const passed = (mark, x, y) => {
    const side = turn(mark.direction, Math.atan2(x, -y) / RAD);
    return wedges.reduce((cost, o) => {
      const other = turn(mark.direction, o.direction), isBetween = o !== mark && other * side > 0 && Math.abs(other) < Math.abs(side);
      return cost + (!isBetween ? 0 : Math.hypot(x, y) < o.to + 20 ? 60 : 25);
    }, 0);
  };
  const choices = marks.map(mark => spots.map(([x, y]) => {
    const own = distance(mark, x, y);
    return { x, y, cost: own + (marks.some(o => o !== mark && distance(o, x, y) < own) ? 8 : 0) + (mark.from === 0 ? passed(mark, x, y) : 0) };
  }).sort((a, b) => a.cost - b.cost));

  let best = { cost: Infinity };
  for (const order of orders(marks.map((_, i) => i))) {
    const placed = marks.map(() => null);
    let cost = 0;
    for (const i of order) {
      const spot = choices[i].find(({ x, y }) => !placed.some(p => p && Math.abs(p.x - x) < 2 * halfWidth && Math.abs(p.y - y) < 2 * halfHeight));
      placed[i] = spot ?? null;
      cost += spot?.cost ?? 1000;
      if (cost >= best.cost) break;
    }
    if (cost < best.cost) best = { cost, placed };
  }
  return best.placed ?? [];
}
