import { OCEAN, paintBands, showScale, WIND } from "./bands.js";
import { $, compass, dayAndTime, el, local, nearest, sec, svg, whenNear } from "./page.js";
import { PACIFIC } from "./origins.js";
import { pacificDirections, pacificStorms, pacificWaves } from "./sources.js";
import { centersIn, isobars } from "./storms.js";
import { bearing, bestAimed, crossesLand, milesBetween, placeAlong, travelMs } from "./travel.js";
import { distanceText, isMetric, roughHeight } from "./units.js";
import { directionAt, heightAt, highestIn, peaksIn } from "./waves.js";

const [WEST, SOUTH, EAST, NORTH] = PACIFIC, HEIGHT_SHARE = (NORTH - SOUTH) / (EAST - WEST);
// West, south, east, north. The areas leave out the Atlantic, the Arctic and the seas behind Asia.
const OCEANS = [{ name: "North Pacific", area: [143, 20, 236, 59], at: [205, 32] }, { name: "South Pacific", area: [155, -57, 283, -12], at: [220, -24] }];
const OAHU = [202.03, 21.47];
const ARROW = "M0 -8L4.5 -1H1.2V8H-1.2V-1H-4.5Z", ARROW_ROOM = 24, EDGE_ROOM = 12;
const MAIN_SWELL = { feet: 15, apart: 8 };
// How far from its peak a main swell's arrow can sit, in degrees, and the share of the peak height it must still have.
const PEAK_REACH = 14, PEAK_SHARE = 0.4;
// Waves that miss Oahu by more degrees than this get no arrival time.
const WIDEST_GAP = 60;
const SNAP_PX = 24, NEAREST_MILES = 200;
// On a narrower map the ocean names would take the place of the arrows on the way to Oahu.
const NAMES_FROM_PX = 560;
// Millibars between two pressure lines. Closer lines would fill a small map.
const linesEvery = () => width < NAMES_FROM_PX ? 8 : 4;
const STORMS_WITHIN = 3 * 36e5;
const VIEWS = {
  waves: { title: "Waves across the Pacific", scale: OCEAN, note: "The arrows show the way the strongest waves travel. The white dots mark the highest waves." },
  storms: { title: "Wind and pressure over the Pacific", scale: WIND, note: () => `The colors and arrows show the wind. The lines join places with the same air pressure, every ${linesEvery()} millibars. L is a low, usually a storm, and H is a high. Strong wind that blows toward Oahu sends the most swell.` },
};

let view = "waves", storms = null, stormsFailed = false;
let waves = null, directions = null, failed = false, picked = null, shown = null, width = 0, height = 0, painted = null;
// The place that the reader chose, and the time when its waves leave.
let track = null, highest = [];
const host = $("ocean"), colors = el("canvas", { "aria-hidden": "true" }), lines = svg("svg", { "aria-hidden": "true" }), labels = svg("svg", { role: "img" });
host.append(colors, lines, el("img", { src: "photos/pacific-land.svg", alt: "" }), labels);

const toMap = (lon, lat) => [(lon - WEST) / (EAST - WEST) * width, (NORTH - lat) / (NORTH - SOUTH) * height];
const toLonLat = (x, y) => [WEST + x / width * (EAST - WEST), NORTH - y / height * (NORTH - SOUTH)];
const moments = () => waves.times.map(t => ({ t }));

function label(lon, lat, text, kind) {
  const [x, trueY] = toMap(lon, lat), y = Math.min(Math.max(trueY, EDGE_ROOM), height - EDGE_ROOM), left = x > width * 0.85;
  return [svg("circle", { cx: x, cy: y, r: 4, class: kind }), svg("text", { x: x + (left ? -9 : 9), y: y + 5, "text-anchor": left ? "end" : "start", class: "period" }, text)];
}

function trackLine(t) {
  const from = [track.lon, track.lat], path = Array.from({ length: 61 }, (_, i) => toMap(...placeAlong(from, OAHU, i / 60)).map(v => v.toFixed(1)).join(" "));
  const nodes = [svg("path", { d: `M${path.join("L")}`, class: "track" }), svg("circle", { cx: toMap(...from)[0], cy: toMap(...from)[1], r: 8, class: "start" })];
  const period = swellToOahu()?.period, share = period ? (t - track.leave) / travelMs(track.miles, period) : 0;
  if (share > 0 && share < 1) {
    const [x, y] = toMap(...placeAlong(from, OAHU, share));
    const crowded = y < 24 || highest.some(p => { const [px, py] = toMap(p.lon, p.lat); return x > px - 25 && x < px + 65 && Math.abs(y - 15 - py) < 18; });
    nodes.push(svg("circle", { cx: x, cy: y, r: 5, class: "front" }), svg("text", { x, y: crowded ? y + 19 : y - 10, "text-anchor": "middle" }, sec(period)));
  }
  return nodes;
}

const place = ({ lon, lat }) => `${Math.abs(Math.round(lat))}° ${lat < 0 ? "S" : "N"}, ${Math.round(lon > 180 ? 360 - lon : lon)}° ${lon > 180 ? "W" : "E"}`;

const arrival = t => `${local(t, { weekday: "short" })} ${local(t, { day: "numeric" })}, ${local(t, { hour: "numeric" })}`;

const blocked = () => crossesLand(waves, [track.lon, track.lat], OAHU);
const bestSwell = () => directions && bestAimed(waves, directions, waves.times.indexOf(track.leave), [track.lon, track.lat], OAHU);

/** The swell from the chosen place, or null when its waves do not travel toward Oahu. */
function swellToOahu() {
  const best = bestSwell();
  return best?.gap <= WIDEST_GAP && !blocked() ? best : null;
}

function describeTrack() {
  if (blocked()) return "Land is in the way, so little or none of this swell would reach Oahu.";
  const best = bestSwell();
  if (!best) return loading ? "Loading the wave period…" : "The wave period is not available, so there is no arrival time.";
  if (best.gap > WIDEST_GAP) return "The waves there run in many directions, but none of the high ones head toward Oahu, so expect little from them.";
  const which = `The waves there run in many directions. The ones that point most directly at Oahu are ${roughHeight(best.feet)} at ${sec(best.period)}`;
  return best.gap <= 30 ? `${which}, and they head almost straight for it.` : `${which}, but they head to one side of it, so less of this swell would reach Oahu.`;
}

function showTrack() {
  $("track").hidden = !track;
  $("track-clear").hidden = !track;
  for (const [i, button] of [...$("track-picks").children].entries()) {
    const peak = highest[i];
    button.hidden = !peak;
    if (peak) button.textContent = `${peak.name}, ${roughHeight(peak.feet)}`;
  }
  if (!track) return;
  const miles = Math.round(track.miles / 50) * 50, cell = (title, text) => el("div", {}, el("strong", {}, title), el("p", { class: "muted" }, text));
  $("track-title").textContent = `Waves that leave ${place(track)} on ${dayAndTime(track.leave).replaceAll(" ", "\u00a0")}`;
  const swell = swellToOahu(), travel = swell && travelMs(track.miles, swell.period);
  $("track-times").replaceChildren(...swell ? [cell(arrival(track.leave + travel), `estimated arrival, ${sec(swell.period)} swell, after ${(travel / 864e5).toFixed(1)} days`)] : [],
    cell(distanceText(miles), `to Oahu, ${swell ? "arriving " : ""}from ${compass(bearing(OAHU, [track.lon, track.lat]))}`));
  $("track-note").textContent = describeTrack();
  $("track-care").hidden = !swell;
}

function startTrack(lon, lat) {
  const miles = milesBetween([lon, lat], OAHU);
  if (miles < NEAREST_MILES) return;
  track = { lon, lat, miles, leave: nearest(moments(), picked ?? Date.now()).t };
  draw();
}

function pickPlace(event) {
  if (!waves) return;
  const box = host.getBoundingClientRect(), x = event.clientX - box.left, y = event.clientY - box.top;
  const peak = view === "waves" && highest.find(p => { const [px, py] = toMap(p.lon, p.lat); return Math.hypot(px - x, py - y) < SNAP_PX; });
  if (peak) return startTrack(peak.lon, peak.lat);
  const [lon, lat] = toLonLat(x, y);
  if (overSea({ lon, lat })) startTrack(lon, lat);
}

/** For each main swell, the direction point nearest its peak where an arrow is clear of the dots and labels. */
function peakSpots(step, texts) {
  const dots = [...labels.querySelectorAll("circle")].map(dot => [Number(dot.getAttribute("cx")), Number(dot.getAttribute("cy"))]), spots = [];
  const clear = (x, y) => x > 9 && y > 9 && x < width - 9 && y < height - 9 && !dots.some(([px, py]) => Math.hypot(px - x, py - y) < 13)
    && !texts.some(box => x > box.x - 9 && x < box.x + box.width + 9 && y > box.y - 7 && y < box.y + box.height + 7) && !spots.some(([px, py]) => Math.hypot(px - x, py - y) < 18);
  const points = directions.lats.flatMap(lat => directions.lons.map(lon => ({ lon, lat, at: toMap(lon, lat) }))).filter(p => directionAt(directions, step, p.lon, p.lat) != null);
  for (const peak of peaksIn(waves, step, MAIN_SWELL.feet, MAIN_SWELL.apart)) {
    const away = p => Math.hypot(p.lon - peak.lon, p.lat - peak.lat);
    const [best] = points.filter(p => away(p) <= PEAK_REACH && clear(...p.at) && heightAt(waves, step, p.lon, p.lat)?.ft >= peak.feet * PEAK_SHARE).sort((a, b) => away(a) - away(b));
    if (best) spots.push(best.at);
  }
  return spots;
}

function arrowAt(grid, step, x, y) {
  const [lon, lat] = toLonLat(x, y), from = directionAt(grid, step, lon, lat);
  if (from == null || grid === storms && !overSea({ lon, lat })) return null;
  // The map makes a degree of longitude as wide as a degree of latitude, so away from the equator it stretches east and west.
  const angle = from * Math.PI / 180, turn = Math.atan2(-Math.sin(angle) / Math.cos(lat * Math.PI / 180), -Math.cos(angle)) * 180 / Math.PI;
  return svg("path", { d: ARROW, transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed()})` });
}

/** Arrows point the way the waves or the wind travel, and leave the labels free. The regular rows give way to the arrows of the main swells. */
function arrows(grid, step) {
  const { lats, lons } = grid, taken = [...labels.querySelectorAll("text")].map(text => text.getBBox()), spots = grid === directions ? peakSpots(step, taken) : [];
  const free = (x, y) => !taken.some(box => x > box.x - 22 && x < box.x + box.width + 10 && y > box.y - 14 && y < box.y + box.height + 14);
  const every = Math.ceil(ARROW_ROOM / (width * (lons[1] - lons[0]) / (EAST - WEST)));
  const rows = lats.flatMap((lat, j) => lons.map((lon, i) => {
    const [x, y] = toMap(lon, lat);
    if (j % every || i % every || spots.some(([px, py]) => Math.hypot(px - x, py - y) < 20) || x < 8 || y < 8 || x > width - 8 || y > height - 8 || !free(x, y)) return null;
    return [x, y];
  })).filter(Boolean);
  return [...spots, ...rows].map(([x, y]) => arrowAt(grid, step, x, y)).filter(Boolean);
}

/** The step of the wind and pressure at `t`, or null when they are not loaded or do not reach it. */
function stormStep(t) {
  if (!storms) return null;
  const { t: found } = nearest(storms.times.map(t => ({ t })), t);
  return Math.abs(found - t) <= STORMS_WITHIN ? storms.times.indexOf(found) : null;
}

function stormProblem(step) {
  if (!storms) return stormsFailed ? "The wind and pressure could not be loaded." : "Loading…";
  return step == null ? "The wind and pressure forecast does not reach this time." : "";
}

function drawIsobars(step) {
  lines.setAttribute("viewBox", `0 0 ${width} ${height}`);
  if (step == null) return lines.replaceChildren();
  const dot = (lon, lat) => toMap(lon, lat).map(v => v.toFixed(1)).join(" ");
  lines.replaceChildren(svg("path", { class: "isobars", d: isobars(storms, step, linesEvery()).map(([a, b, c, d]) => `M${dot(a, b)}L${dot(c, d)}`).join("") }));
}

const overSea = ({ lon, lat }) => heightAt(waves, 0, lon, lat)?.sea >= 0.5;

function drawStorms(step, t) {
  const home = toMap(...OAHU), placed = [[home[0] + 25, home[1]]];
  const centers = step == null ? [] : OCEANS.flatMap(({ area }) => centersIn(storms, step, area, overSea)).filter(center => {
    const [x, y] = toMap(center.lon, center.lat);
    if (placed.some(([px, py]) => Math.abs(px - x) < 58 && Math.abs(py - y) < 20)) return false;
    return placed.push([x, y]);
  });
  const name = ({ lon, lat, mb, kind }) => {
    const [x, y] = toMap(lon, lat);
    return svg("text", { x: Math.min(Math.max(x, 28), width - 28), y: Math.min(Math.max(y + 5, 17), height - 6), "text-anchor": "middle", class: "period" }, `${kind === "low" ? "L" : "H"} ${Math.round(mb)}`);
  };
  labels.replaceChildren(...(track ? trackLine(t) : []), ...centers.map(name), ...label(...OAHU, "Oahu", "home"));
  if (step != null) labels.prepend(...arrows(storms, step));
  labels.setAttribute("aria-label", `Wind and air pressure over the Pacific. ${centers.map(c => `${c.kind === "low" ? "Low" : "High"} of ${Math.round(c.mb)} millibars at ${place(c)}`).join(". ")}.`);
}

function showOceanView() {
  const { title, scale, note } = VIEWS[view];
  $("ocean-title").textContent = title;
  $("ocean-note").textContent = typeof note === "function" ? note() : note;
  for (const button of $("ocean-views").children) button.setAttribute("aria-pressed", String(button.dataset.view === view));
  showScale($("ocean-scale"), scale);
}

function draw() {
  width = Math.max(host.clientWidth, 280);
  height = Math.round(width * HEIGHT_SHARE);
  host.style.height = `${height}px`;
  labels.setAttribute("viewBox", `0 0 ${width} ${height}`);
  $("ocean-track").hidden = !waves;
  const named = width < NAMES_FROM_PX ? [] : OCEANS;
  const nameOf = ({ name, at }) => { const [x, y] = toMap(...at); return svg("text", { x, y, "text-anchor": "middle" }, name); };
  if (!waves) {
    $("ocean-status").textContent = failed ? "The Pacific waves could not be loaded." : "Loading…";
    labels.setAttribute("aria-label", "Map of the Pacific Ocean");
    return labels.replaceChildren(...named.map(nameOf), ...label(...OAHU, "Oahu", "home"));
  }
  const { t } = nearest(moments(), picked ?? Date.now()), step = waves.times.indexOf(t);
  const air = view === "storms" ? stormStep(t) : null, grid = view === "storms" ? storms : waves, gridStep = view === "storms" ? air : step;
  $("ocean-status").textContent = view === "storms" ? stormProblem(air) : "";
  const key = [view, t, grid?.times[0], gridStep, width, isMetric()].join();
  if (key !== painted) {
    painted = key;
    paintBands(colors, grid, gridStep, width, height, toLonLat, VIEWS[view].scale);
    drawIsobars(air);
  }
  highest = OCEANS.map(({ name, area }) => ({ name, ...highestIn(waves, step, area) })).filter(p => p.feet);
  const covered = ({ at }) => highest.some(p => {
    const [x, y] = toMap(...at), [px, py] = toMap(p.lon, p.lat);
    return Math.abs(px - x) < 100 && Math.abs(py - y) < 18;
  });
  shown = t;
  $("ocean-label").textContent = `Shows ${dayAndTime(t)}. This map has 12-hour steps.`;
  showTrack();
  if (view === "storms") return drawStorms(air, t);
  labels.replaceChildren(...(track ? trackLine(t) : []), ...named.filter(ocean => !covered(ocean)).map(nameOf), ...highest.flatMap(p => label(p.lon, p.lat, roughHeight(p.feet), "peak")), ...label(...OAHU, "Oahu", "home"));
  if (directions) labels.prepend(...arrows(directions, step));
  labels.setAttribute("aria-label", `Wave heights across the Pacific. ${highest.map(p => `Highest in the ${p.name}: ${roughHeight(p.feet)}`).join(". ")}.`);
}

export const pacificTimes = () => waves?.times ?? null;

/** Show the step nearest to `t`, or to the current time when `t` is null. */
export function showPacificAt(t) {
  picked = t;
  if (waves && nearest(moments(), t ?? Date.now()).t !== shown) draw();
}

async function loadStorms() {
  if (view !== "storms" || !waves || storms) return;
  try {
    storms = await pacificStorms(waves);
    stormsFailed = false;
  } catch (error) {
    console.warn("storms", error);
    stormsFailed = true;
  }
}

function chooseView(chosen) {
  view = chosen;
  stormsFailed = false;
  showOceanView();
  draw();
  refreshPacific();
}

let near = false, loading = false, loaded = () => {};
/** Load the ocean once the reader is near the map, or again when the kept reply is too old. */
export async function refreshPacific() {
  if (!near || loading) return;
  loading = true;
  try {
    const latest = await pacificWaves();
    if (latest !== waves) directions = null;
    if (storms && storms.from !== latest.times[0]) storms = null;
    waves = latest;
    if (track && !waves.times.includes(track.leave)) track = null;
    failed = false;
    draw();
    directions = await pacificDirections(waves);
  } catch (error) {
    console.warn("pacific", error);
    failed = !waves;
  }
  await loadStorms();
  loading = false;
  draw();
  loaded();
}

/** `ready` settles when the page has its own data, so that the small PacIOOS server gets one request at a time. `onLoad` runs after each load. */
export function startPacific(ready, onLoad) {
  loaded = onLoad;
  draw();
  showOceanView();
  for (const button of $("ocean-views").children) button.addEventListener("click", () => chooseView(button.dataset.view));
  whenNear(host, ready, () => { near = true; refreshPacific(); });
  host.addEventListener("click", pickPlace);
  $("track-picks").append(...OCEANS.map((_, i) => {
    const button = el("button", { type: "button" });
    button.addEventListener("click", () => startTrack(highest[i].lon, highest[i].lat));
    return button;
  }));
  $("track-clear").addEventListener("click", () => { track = null; draw(); $("track-picks").firstElementChild.focus(); });
  addEventListener("unitschange", () => { showOceanView(); draw(); });
  let resizing;
  addEventListener("resize", () => { clearTimeout(resizing); resizing = setTimeout(() => { draw(); showOceanView(); }, 100); });
}
