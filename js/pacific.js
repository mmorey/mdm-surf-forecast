import { OCEAN, paintBands, PERIOD, POWER, showScale, WIND } from "./bands.js";
import { $, compass, dayAndTime, el, local, nearest, sec, svg, whenNear } from "./page.js";
import { PACIFIC } from "./origins.js";
import { pacificDirections, pacificPeriods, pacificPower, pacificStorms, pacificWaves } from "./sources.js";
import { centersIn, isobars } from "./storms.js";
import { bearing, bestAimed, crossesLand, milesBetween, placeAlong, travelMs } from "./travel.js";
import { distanceText, isMetric, powerText, roughHeight, speedText } from "./units.js";
import { keepView, keptView, placeBox, viewBoxes } from "./views.js";
import { directionAt, heightAt, highestIn, nearestValue, peaksIn, periodAt, powerAt, windSpeedAt } from "./waves.js";

const [WEST, SOUTH, EAST, NORTH] = PACIFIC, HEIGHT_SHARE = (NORTH - SOUTH) / (EAST - WEST);
// West, south, east, north. The areas leave out the Atlantic, the Arctic and the seas behind Asia.
const OCEANS = [{ name: "North Pacific", area: [143, 20, 236, 59], at: [205, 32] }, { name: "South Pacific", area: [155, -57, 283, -12], at: [220, -24] }];
const OAHU = [202.03, 21.47];
const ARROW = "M0 -8L4.5 -1H1.2V8H-1.2V-1H-4.5Z", CREST = "M-8 3.5Q0 -5.5 8 3.5", MARK_ROOM = 24, EDGE_ROOM = 12;
// Seconds for one glide of a mark. The wind goes from the slow end, when calm, to the fast end at FASTEST_MPH.
const WAVE_GLIDE = 2.4, WIND_GLIDE = [3.2, 1.2], FASTEST_MPH = 50;
const MAIN_SWELL = { feet: 15, apart: 8 };
// How far from its peak a main swell's mark can sit, in degrees, and the share of the peak height it must still have.
const PEAK_REACH = 14, PEAK_SHARE = 0.4;
// Waves that miss Oahu by more degrees than this get no arrival time.
const WIDEST_GAP = 60;
const SNAP_PX = 24, NEAREST_MILES = 200;
// On a narrower map the ocean names would take the place of the marks on the way to Oahu.
const NAMES_FROM_PX = 560;
// Millibars between two pressure lines. Closer lines would fill a small map.
const linesEvery = () => width < NAMES_FROM_PX ? 8 : 4, SMALL_LINES_EVERY = 16;
const STORMS_WITHIN = 3 * 36e5;
const LINES_NOTE = "The curved lines move and bend the way the strongest waves travel. The white dots mark the highest waves.";
const VIEWS = {
  height: { label: "Height", title: "Waves across the Pacific", scale: OCEAN, note: () => LINES_NOTE },
  period: { label: "Period", title: "Waves across the Pacific", scale: PERIOD, note: () => `The colors show the period of the strongest waves. Long periods run ahead of a storm. ${LINES_NOTE}` },
  power: { label: "Power", title: "Waves across the Pacific", scale: POWER, note: () => `The colors show the power of the waves, from their height and period together. It is the energy that arrives each second along each meter of a wave. Each color is twice the one before. ${LINES_NOTE}` },
  wind: { label: "Wind & pressure", title: "Wind and pressure over the Pacific", scale: WIND, note: () => `The colors and arrows show the wind. The lines join places with the same air pressure, every ${linesEvery()} millibars. L is a low, usually a storm, and H is a high. Strong wind that blows toward Oahu sends the most swell.` },
};

let view = keptView(), storms = null, power = null;
let waves = null, directions = null, periods = null, failed = false, picked = null, shown = null, width = 0, height = 0;
const LAYERS = {
  wind: async () => { storms ??= await pacificStorms(waves); },
  period: async () => { periods ??= await pacificPeriods(waves); },
  power: async () => { power ??= await pacificPower(waves); },
};
const layersFailed = new Set();
// The place that the reader chose, and the time when its waves leave.
let track = null, highest = [];
const host = $("ocean"), labels = svg("svg", { role: "img" });
const MAIN = oceanPicture(host), SMALL = viewBoxes($("ocean-views"), VIEWS, oceanPicture, chooseView);
host.append(labels);

const toMap = (lon, lat, w = width, h = height) => [(lon - WEST) / (EAST - WEST) * w, (NORTH - lat) / (NORTH - SOUTH) * h];
const toLonLat = (x, y, w = width, h = height) => [WEST + x / w * (EAST - WEST), NORTH - y / h * (NORTH - SOUTH)];

/** One picture of the Pacific. The page has five: the map and a small one for each view. */
function oceanPicture(host) {
  const colors = el("canvas", { "aria-hidden": "true" }), lines = svg("svg", { "aria-hidden": "true" });
  host.append(colors, lines, el("img", { src: "photos/pacific-land.svg", alt: "" }));
  let painted = null;
  return {
    show(shownView, t, w, h, every) {
      const colored = { height: waves, period: periods, power, wind: storms }[shownView], step = shownView === "wind" ? stormStep(t) : colored && waves.times.indexOf(t);
      const key = [shownView, t, waves.times[0], step, w, isMetric()].join();
      if (key === painted) return;
      painted = key;
      paintBands(colors, colored, step, w, h, (x, y) => toLonLat(x, y, w, h), VIEWS[shownView].scale);
      lines.setAttribute("viewBox", `0 0 ${w} ${h}`);
      const dot = (lon, lat) => toMap(lon, lat, w, h).map(v => v.toFixed(1)).join(" ");
      lines.replaceChildren(...shownView === "wind" && step != null
        ? [svg("path", { class: "isobars", d: isobars(storms, step, every).map(([a, b, c, d]) => `M${dot(a, b)}L${dot(c, d)}`).join("") })] : []);
    },
  };
}
const tapped = placeBox(host, (lon, lat) => toMap(lon, lat), (lon, lat) => {
  const step = waves.times.indexOf(shown), air = stormStep(shown), rows = [["Height", roughHeight(heightAt(waves, step, lon, lat).ft)]];
  if (periods) rows.push(["Period", sec(periodAt(periods, step, lon, lat))]);
  const kw = power && powerAt(power, step, lon, lat);
  if (kw != null) rows.push(["Power", powerText(kw)]);
  if (directions) rows.push(["Waves from", compass(directionAt(directions, step, lon, lat))]);
  if (air != null) rows.push(["Wind", speedText(windSpeedAt(storms, air, lon, lat))], ["Wind from", compass(directionAt(storms, air, lon, lat))], ["Pressure", `${Math.round(nearestValue(storms, storms.pressures, air, lon, lat))} mb`]);
  return rows;
});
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
  const peak = view !== "wind" && highest.find(p => { const [px, py] = toMap(p.lon, p.lat); return Math.hypot(px - x, py - y) < SNAP_PX; });
  const [lon, lat] = peak ? [peak.lon, peak.lat] : toLonLat(x, y);
  if (!overSea({ lon, lat })) return;
  tapped.open(lon, lat);
  startTrack(lon, lat);
}

/** For each main swell, the direction point nearest its peak where a mark is clear of the dots and labels. */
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

function markAt(grid, step, x, y) {
  const [lon, lat] = toLonLat(x, y), from = directionAt(grid, step, lon, lat);
  if (from == null || grid === storms && !overSea({ lon, lat })) return null;
  // The map makes a degree of longitude as wide as a degree of latitude, so away from the equator it stretches east and west.
  const angle = from * Math.PI / 180, turn = Math.atan2(-Math.sin(angle) / Math.cos(lat * Math.PI / 180), -Math.cos(angle)) * 180 / Math.PI;
  const [calm, fast] = WIND_GLIDE, seconds = grid === storms ? calm + (fast - calm) * Math.min(1, windSpeedAt(storms, step, lon, lat) / FASTEST_MPH) : WAVE_GLIDE;
  // Neighbors start at very different moments, so that no part of the map fades together. A place keeps its moment when the map is drawn again.
  const start = Math.abs(Math.sin(x * 12.99 + y * 78.23) * 43758.55) % 1 * seconds;
  const mark = svg("g", { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed()})` });
  const glide = svg("g", { class: "glide", style: `animation-duration: ${seconds.toFixed(2)}s; animation-delay: -${start.toFixed(2)}s` });
  glide.append(...grid === storms ? [svg("path", { d: ARROW })] : [svg("path", { d: CREST, class: "crest edge" }), svg("path", { d: CREST, class: "crest" })]);
  mark.append(glide);
  return mark;
}

/** Curved lines for the waves and arrows for the wind, which leave the labels free. The regular rows give way to the marks of the main swells. */
function marks(grid, step) {
  const { lats, lons } = grid, taken = [...labels.querySelectorAll("text")].map(text => text.getBBox()), spots = grid === directions ? peakSpots(step, taken) : [];
  const free = (x, y) => !taken.some(box => x > box.x - 22 && x < box.x + box.width + 10 && y > box.y - 14 && y < box.y + box.height + 14);
  const every = Math.ceil(MARK_ROOM / (width * (lons[1] - lons[0]) / (EAST - WEST)));
  const rows = lats.flatMap((lat, j) => lons.map((lon, i) => {
    const [x, y] = toMap(lon, lat);
    if (j % every || i % every || spots.some(([px, py]) => Math.hypot(px - x, py - y) < 20) || x < 8 || y < 8 || x > width - 8 || y > height - 8 || !free(x, y)) return null;
    return [x, y];
  })).filter(Boolean);
  return [...spots, ...rows].map(([x, y]) => markAt(grid, step, x, y)).filter(Boolean);
}

/** The step of the wind and pressure at `t`, or null when they are not loaded or do not reach it. */
function stormStep(t) {
  if (!storms) return null;
  const { t: found } = nearest(storms.times.map(t => ({ t })), t);
  return Math.abs(found - t) <= STORMS_WITHIN ? storms.times.indexOf(found) : null;
}

function stormProblem(step) {
  if (!storms) return layersFailed.has("wind") ? "The wind and pressure could not be loaded." : "Loading…";
  return step == null ? "The wind and pressure forecast does not reach this time." : "";
}

function waveProblem() {
  if (view === "period" ? periods : view !== "power" || power) return "";
  return layersFailed.has(view) ? `The wave ${view} could not be loaded.` : "Loading…";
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
  if (step != null) labels.prepend(...marks(storms, step));
  labels.setAttribute("aria-label", `Wind and air pressure over the Pacific. ${centers.map(c => `${c.kind === "low" ? "Low" : "High"} of ${Math.round(c.mb)} millibars at ${place(c)}`).join(". ")}.`);
}

function showOceanView() {
  const { title, scale, note } = VIEWS[view];
  $("ocean-title").textContent = title;
  $("ocean-note").textContent = note();
  SMALL.mark(view);
  showScale($("ocean-scale"), scale);
}

function peakText({ lon, lat, feet }, step) {
  if (view === "power") {
    const kw = power && powerAt(power, step, lon, lat);
    return kw == null ? roughHeight(feet) : powerText(kw);
  }
  return periods ? `${roughHeight(feet)} ${sec(periodAt(periods, step, lon, lat))}` : roughHeight(feet);
}

function draw() {
  drawMap();
  if (waves) tapped.show();
}

function drawMap() {
  width = Math.max(host.clientWidth, 280);
  height = Math.round(width * HEIGHT_SHARE);
  host.style.height = `${height}px`;
  labels.setAttribute("viewBox", `0 0 ${width} ${height}`);
  const small = SMALL.fit(HEIGHT_SHARE);
  $("ocean-track").hidden = !waves;
  const named = width < NAMES_FROM_PX ? [] : OCEANS;
  const nameOf = ({ name, at }) => { const [x, y] = toMap(...at); return svg("text", { x, y, "text-anchor": "middle" }, name); };
  if (!waves) {
    $("ocean-status").textContent = failed ? "The Pacific waves could not be loaded." : "Loading…";
    labels.setAttribute("aria-label", "Map of the Pacific Ocean");
    return labels.replaceChildren(...named.map(nameOf), ...label(...OAHU, "Oahu", "home"));
  }
  const { t } = nearest(moments(), picked ?? Date.now()), step = waves.times.indexOf(t);
  const air = stormStep(t);
  $("ocean-status").textContent = view === "wind" ? stormProblem(air) : waveProblem();
  MAIN.show(view, t, width, height, linesEvery());
  for (const box of SMALL.boxes) box.picture.show(box.view, t, ...small, SMALL_LINES_EVERY);
  highest = OCEANS.map(({ name, area }) => ({ name, ...highestIn(waves, step, area) })).filter(p => p.feet);
  const covered = ({ at }) => highest.some(p => {
    const [x, y] = toMap(...at), [px, py] = toMap(p.lon, p.lat);
    return Math.abs(px - x) < 100 && Math.abs(py - y) < 18;
  });
  shown = t;
  $("ocean-label").textContent = `Shows ${dayAndTime(t)}. This map has 12-hour steps.`;
  showTrack();
  if (view === "wind") return drawStorms(air, t);
  labels.replaceChildren(...(track ? trackLine(t) : []), ...named.filter(ocean => !covered(ocean)).map(nameOf), ...highest.flatMap(p => label(p.lon, p.lat, peakText(p, step), "peak")), ...label(...OAHU, "Oahu", "home"));
  if (directions) labels.prepend(...marks(directions, step));
  labels.setAttribute("aria-label", `${{ height: "Wave heights", period: "Wave periods", power: "Wave power" }[view]} across the Pacific. ${highest.map(p => `Highest in the ${p.name}: ${peakText(p, step)}`).join(". ")}.`);
}

export const pacificTimes = () => waves?.times ?? null;

/** Show the step nearest to `t`, or to the current time when `t` is null. */
export function showPacificAt(t) {
  picked = t;
  if (waves && nearest(moments(), t ?? Date.now()).t !== shown) draw();
}

async function loadLayer(name) {
  if (!waves) return;
  try {
    await LAYERS[name]();
    layersFailed.delete(name);
  } catch (error) {
    console.warn(name, error);
    layersFailed.add(name);
  }
}

function showOcean(picked) {
  view = picked;
  layersFailed.clear();
  showOceanView();
  draw();
  refreshPacific();
}

function chooseView(picked) {
  const boxes = $("ocean-views"), top = boxes.getBoundingClientRect().top, page = document.documentElement;
  // The text below the Oahu map changes too, and its length must not move the button that the reader just tapped.
  // Some browsers correct this themselves, but not all, and both corrections together would move it again.
  page.style.overflowAnchor = "none";
  showOcean(picked);
  keepView(picked);
  scrollBy({ top: boxes.getBoundingClientRect().top - top, behavior: "instant" });
  requestAnimationFrame(() => requestAnimationFrame(() => { page.style.overflowAnchor = ""; }));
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
    if (periods && periods.from !== latest.times[0]) periods = null;
    if (power && power.from !== latest.times[0]) power = null;
    waves = latest;
    if (track && !waves.times.includes(track.leave)) track = null;
    failed = false;
    draw();
    directions = await pacificDirections(waves);
  } catch (error) {
    console.warn("pacific", error);
    failed = !waves;
  }
  draw();
  loaded();
  for (const name of Object.keys(LAYERS).sort((a, b) => (b === view) - (a === view))) {
    await loadLayer(name);
    draw();
  }
  loading = false;
  draw();
}

/** `ready` settles when the page has its own maps, so that the small PacIOOS server gets one request at a time. `onLoad` runs after each load. */
export function startPacific(ready, onLoad) {
  loaded = onLoad;
  draw();
  showOceanView();
  whenNear(host, ready, () => { near = true; refreshPacific(); });
  host.addEventListener("click", pickPlace);
  $("track-picks").append(...OCEANS.map((_, i) => {
    const button = el("button", { type: "button" });
    button.addEventListener("click", () => startTrack(highest[i].lon, highest[i].lat));
    return button;
  }));
  $("track-clear").addEventListener("click", () => { track = null; draw(); $("track-picks").firstElementChild.focus(); });
  addEventListener("viewchange", ({ detail }) => { if (detail !== view) showOcean(detail); });
  addEventListener("unitschange", () => { showOceanView(); draw(); });
  let resizing;
  addEventListener("resize", () => { clearTimeout(resizing); resizing = setTimeout(() => { draw(); showOceanView(); }, 100); });
}
