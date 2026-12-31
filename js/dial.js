import { OAHU } from "./islands.js";
import { svg } from "./page.js";
import { LINE_HALF_DEG, NEAREST_LINE, READING, RIM, lineDistances, polar, reachOf, turn } from "./readings.js";

const ISLAND_MIDDLE = [202.03, 21.47], ISLAND_SCALE = 105;
/** The parts of the dial that the island covers, as [x, y, half width, half height]. */
export const ISLAND_BLOCKS = [[-8, -4, 24, 20], [14, 8, 20, 14]];
const WIND_ARROW = "M0 16L-8 -14L0 -8L8 -14Z";
const LINES_A_SECOND = 0.7, FADE = 13;
const still = matchMedia("(prefers-reduced-motion: reduce)");
const trains = new WeakMap(), onScreen = new Set();
let running = 0;

const at = (angle, distance) => polar(angle, distance).map(v => v.toFixed(2)).join(" ");
const arc = (direction, half, distance) => `M${at(direction - half, distance)}A${distance} ${distance} 0 0 1 ${at(direction + half, distance)}`;
export const dialText = (x, y, text, attrs = {}) => svg("text", { x, y, "text-anchor": "middle", ...attrs }, text);
export const isAlong = (wind, angle) => wind != null && Math.abs(turn(wind, angle)) < 10;

function island(id) {
  const [lon0, lat0] = ISLAND_MIDDLE, narrow = Math.cos(lat0 * Math.PI / 180);
  const outline = `M${OAHU.split(" ").map(p => p.split(",").map(Number)).map(([lon, lat]) => `${((lon - lon0) * narrow * ISLAND_SCALE).toFixed(1)} ${((lat0 - lat) * ISLAND_SCALE).toFixed(1)}`).join("L")}Z`;
  return [svg("path", { d: outline, class: "reef" }), svg("path", { d: outline, transform: "translate(1.5 2.5)", opacity: 0.3 }), svg("path", { d: outline, class: "isle", fill: `url(#${id}-land)` })];
}

function gradient(tag, id, attrs, from, to) {
  const node = svg(tag, { id, ...attrs });
  node.append(svg("stop", { "stop-color": from }), svg("stop", { offset: 1, "stop-color": to }));
  return node;
}

function scale(wind) {
  const ticks = Array.from({ length: 36 }, (_, i) => svg("path", { d: `M${at(i * 10, RIM)}L${at(i * 10, RIM - (i % 3 ? 5 : 9))}`, class: "tick", opacity: i % 3 ? 0.55 : 0.9 }));
  const names = Array.from({ length: 12 }, (_, i) => {
    const angle = i * 30, covered = isAlong(wind, angle);
    if (i % 3) {
      const [x, y] = polar(angle, RIM + 14);
      return covered ? null : dialText(x, y + 4, `${angle}°`, { class: "degrees" });
    }
    const [x, y] = letterAt(angle, wind);
    return dialText(x, y + 5, "NESW"[i / 3], { class: "letter" });
  });
  return [...ticks, ...names.filter(Boolean)];
}

/** The wind arrow would cover a letter outside the rim, so that letter moves inside. */
export const letterAt = (angle, wind) => polar(angle, isAlong(wind, angle) ? RIM - 28 : RIM + 13);

/** A thin line from a reading to its swell, when the two are apart. */
export function pointer(x, y, direction, reach) {
  const [ux, uy] = polar(direction, 1), along = Math.max(reach * 0.45, Math.min(reach * 0.96, x * ux + y * uy)), dx = along * ux - x, dy = along * uy - y;
  const edge = Math.min(READING.halfWidth / Math.abs(dx || 1e-6), (READING.halfHeight + 1) / Math.abs(dy || 1e-6));
  return edge > 0.72 ? [] : [svg("path", { class: "pointer", d: `M${x + dx * edge} ${y + dy * edge}L${x + dx} ${y + dy}` })];
}

/**
 * Draws Oahu in the middle, the degrees around it, and lines that roll in from each swell.
 * `swells` are { s, share }, where `share` is the energy as a part of the strongest swell.
 * `wind` is where the wind comes from, in degrees.
 */
export function drawDial(root, swells, wind, windColor = "air") {
  const { id } = root, defs = svg("defs");
  defs.append(gradient("radialGradient", `${id}-sea`, { gradientUnits: "userSpaceOnUse", cx: 0, cy: 0, r: RIM }, "var(--sea)", "var(--deep)"),
    gradient("linearGradient", `${id}-land`, { x2: 1, y2: 1 }, "var(--isle)", "var(--isle-shade)"));
  const groups = swells.map(({ s, share }) => {
    const reach = reachOf(share), group = svg("g", { class: "train", stroke: `var(--${s.kind})` });
    const lines = lineDistances(s.period, reach, 0).map(() => group.appendChild(svg("path")));
    return { s, share, reach, group, lines };
  });
  root.replaceChildren(defs, svg("circle", { r: RIM, fill: `url(#${id}-sea)` }), ...scale(wind),
    ...groups.map(({ s }) => svg("path", { d: arc(s.direction, 2.2, RIM - 1), fill: "none", stroke: `var(--${s.kind})`, "stroke-width": 5 })),
    ...groups.map(({ s, reach }) => svg("path", { d: `M0 0L${arc(s.direction, LINE_HALF_DEG + 1.3, reach + 4).slice(1)}Z`, fill: `var(--${s.kind})`, opacity: 0.14 })),
    ...groups.map(g => g.group), ...island(id));
  if (wind != null) root.append(svg("path", { d: WIND_ARROW, fill: `var(--${windColor})`, stroke: "var(--surface)", "stroke-width": 1.5, "stroke-linejoin": "round", transform: `translate(${at(wind, RIM)}) rotate(${wind})` }));
  trains.set(root, groups);
  roll(root);
  watcher.observe(root);
}

function roll(root) {
  const phase = still.matches ? 0.5 : performance.now() / 1000 * LINES_A_SECOND % 1;
  for (const { s, share, reach, lines } of trains.get(root)) lineDistances(s.period, reach, phase).forEach((distance, i) => {
    lines[i].setAttribute("d", arc(s.direction, LINE_HALF_DEG, distance.toFixed(2)));
    lines[i].setAttribute("stroke-width", ((2 + 3 * Math.sqrt(share)) * (0.55 + 0.45 * distance / reach)).toFixed(2));
    lines[i].setAttribute("opacity", Math.max(0, Math.min(1, (reach - distance) / FADE, (distance - NEAREST_LINE) / FADE)).toFixed(2));
  });
}

function frame() {
  for (const root of onScreen) roll(root);
  running = requestAnimationFrame(frame);
}
function run() {
  cancelAnimationFrame(running);
  if (still.matches) onScreen.forEach(roll);
  else if (onScreen.size) running = requestAnimationFrame(frame);
}
const watcher = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) onScreen[isIntersecting ? "add" : "delete"](target);
  run();
});
still.addEventListener("change", run);
