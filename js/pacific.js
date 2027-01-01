import { OCEAN, paintBands, PERIOD, POWER, showScale, WIND } from "./bands.js";
import { $, compass, dayAndTime, el, local, nearest, sec, svg } from "./page.js";
import { PACIFIC } from "./origins.js";
import { pacificDirections, pacificPeriods, pacificPower, pacificStorms, pacificWaves } from "./sources.js";
import { centersIn, isobars } from "./storms.js";
import { bearing, bestAimed, crossesLand, milesBetween, placeAlong, travelMs } from "./travel.js";
import { distanceText, isMetric, powerText, roughHeight, speedText } from "./units.js";
import { keepView, keptView, placeBox, viewBoxes } from "./views.js";
import { directionAt, heightAt, highestIn, nearestValue, peaksIn, periodAt, powerAt, windSpeedAt } from "./waves.js";

// The map leaves out 10 degrees on each side, so that it has the same shape as the map of Oahu and the page does not move when the reader changes the area.
const [DATA_WEST, SOUTH, DATA_EAST, NORTH] = PACIFIC, WEST = DATA_WEST + 10, EAST = DATA_EAST - 10, HEIGHT_SHARE = (NORTH - SOUTH) / (EAST - WEST);
// West, south, east, north. The areas leave out the Atlantic, the Arctic and the seas behind Asia.
const OCEANS = [{ name: "North Pacific", area: [143, 20, 236, 59], at: [205, 32] }, { name: "South Pacific", area: [155, -57, 280, -12], at: [220, -24] }];
const OAHU = [202.03, 21.47];
const ARROW = "M0 -8L4.5 -1H1.2V8H-1.2V-1H-4.5Z", CREST = "M-8 3.5Q0 -5.5 8 3.5", MARK_ROOM = 24, EDGE_ROOM = 12;
// Seconds for one glide of a mark. The wind goes from the slow end, when calm, to the fast end at FASTEST_MPH.
const WAVE_GLIDE = 2.4, WIND_GLIDE = [3.2, 1.2], FASTEST_MPH = 50;
const MAIN_SWELL = { feet: 15, apart: 8 };
// How far from its peak a main swell's mark can sit, in degrees, and the share of the peak height it must still have.
const PEAK_REACH = 14, PEAK_SHARE = 0.4;
// Waves that miss Oahu by more degrees than this get no arrival time.
const WIDEST_GAP = 60;
// The small maps, and the large one while it is off the screen, wait until the slider rests. All of them at each step would make it slow.
const REST_MS = 120;
let smallMaps = null, hiddenMap = null;
const SNAP_PX = 24, NEAREST_MILES = 200;
// On a narrower map the ocean names would take the place of the marks on the way to Oahu.
const NAMES_FROM_PX = 560;
// Millibars between two pressure lines. Closer lines would fill a small map.
const linesEvery = () => width < NAMES_FROM_PX ? 8 : 4, SMALL_LINES_EVERY = 16;
const STEP_MS = 3 * 36e5, SET_STEP_MS = 4 * STEP_MS, STORMS_WITHIN = STEP_MS;
const LINES_NOTE = "The curved lines move and bend the way the strongest waves travel. The white dots mark the highest waves.";
const VIEWS = {
  height: { label: "Height", title: "Waves across the Pacific", scale: OCEAN, note: () => LINES_NOTE },
  period: { label: "Period", title: "Waves across the Pacific", scale: PERIOD, note: () => `The colors show the period of the strongest waves. Long periods run ahead of a storm. ${LINES_NOTE}` },
  power: { label: "Power", title: "Waves across the Pacific", scale: POWER, note: () => `The colors show the power of the waves, from their height and period together. It is the energy that arrives each second along each meter of a wave. Each color is twice the one before. ${LINES_NOTE}` },
  wind: { label: "Wind & pressure", title: "Wind and pressure over the Pacific", scale: WIND, note: () => `The colors and arrows show the wind. The lines join places with the same air pressure, every ${linesEvery()} millibars. L is a low, usually a storm, and H is a high. Strong wind that blows toward Oahu sends the most swell.` },
};

const LAND_PLACE = `left: ${(DATA_WEST - WEST) / (EAST - WEST) * 100}%; width: ${(DATA_EAST - DATA_WEST) / (EAST - WEST) * 100}%`;

let view = keptView(), failed = false, picked = null, shown = null, width = 0, height = 0;
const LOADERS = { directions: pacificDirections, storms: pacificStorms, periods: pacificPeriods, power: pacificPower };
const LAYER_OF = { height: "waves", period: "periods", power: "power", wind: "storms" };
/** The map has 3-hour steps, in four sets of 12-hour steps. The first set has the step nearest to now and loads with the page. The others load when the slider needs them. */
let sets = [], base = null, wantsAll = false;
// The set on the map, and its layers.
let current = null, waves = null, directions = null, periods = null, power = null, storms = null;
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
  host.append(colors, lines, el("img", { src: "photos/pacific-land.svg", alt: "", style: LAND_PLACE }));
  let painted = null;
  return {
    show(shownView, t, w, h, every) {
      const set = setWith(shownView, t), colored = set?.[LAYER_OF[shownView]], step = !set ? null : shownView === "wind" ? stormStep(t, colored) : set.waves.times.indexOf(closest(set, t));
      const key = [shownView, base.waves.times[0], base.waves.times.at(-1), set?.start, step, w, isMetric()].join();
      if (key === painted) return;
      painted = key;
      paintBands(colors, colored, step, w, h, (x, y) => toLonLat(x, y, w, h), VIEWS[shownView].scale);
      lines.setAttribute("viewBox", `0 0 ${w} ${h}`);
      const dot = (lon, lat) => toMap(lon, lat, w, h).map(v => v.toFixed(1)).join(" ");
      lines.replaceChildren(...shownView === "wind" && step != null
        ? [svg("path", { class: "isobars", d: isobars(colored, step, every).map(([a, b, c, d]) => `M${dot(a, b)}L${dot(c, d)}`).join("") })] : []);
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
const closest = ({ waves }, t) => nearest(waves.times.map(t => ({ t })), t).t;
const nearestSet = (some, t) => some.reduce((best, set) => !best || Math.abs(closest(set, t) - t) < Math.abs(closest(best, t) - t) ? set : best, null);
/** The set with the layer of a view at `t`, or at the nearest time that is loaded. */
const setWith = (view, t) => nearestSet(sets.filter(set => set[LAYER_OF[view]]), t);
/** The step that the reader asks for. */
const wantedTime = () => Math.max(base.waves.times[0], Math.round((picked ?? Date.now()) / STEP_MS) * STEP_MS);
const neededLayers = set => set === base || wantsAll ? Object.keys(LOADERS) : ["directions", "periods", ...LOADERS[LAYER_OF[view]] ? [LAYER_OF[view]] : []];
const isReady = set => set.waves && set.directions && set.periods && set[LAYER_OF[view]];

/** Put the ready set nearest to the wanted time on the map, or the first one while nothing is ready. */
function chooseSet(t) {
  current = nearestSet(sets.filter(isReady), t) ?? base;
  ({ waves, directions, periods, power, storms } = current);
  return closest(current, t);
}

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

const blocked = () => crossesLand(track.set.waves, [track.lon, track.lat], OAHU);
const bestSwell = () => track.set.directions && bestAimed(track.set.waves, track.set.directions, track.set.waves.times.indexOf(track.leave), [track.lon, track.lat], OAHU);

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
  track = { lon, lat, miles, leave: shown, set: current };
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
  // The box shows the values of every view.
  wantsAll = true;
  loadMissing();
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
function stormStep(t, layer = storms) {
  if (!layer) return null;
  const { t: found } = nearest(layer.times.map(t => ({ t })), t);
  return Math.abs(found - t) <= STORMS_WITHIN ? layer.times.indexOf(found) : null;
}

function stormProblem(step) {
  if (!storms) return current.failed.has("storms") ? "The wind and pressure could not be loaded." : "Loading…";
  return step == null ? "The wind and pressure forecast does not reach this time." : "";
}

function waveProblem() {
  if (view === "period" ? periods : view !== "power" || power) return "";
  return current.failed.has(LAYER_OF[view]) ? `The wave ${view} could not be loaded.` : "Loading…";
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

/** The maps of Oahu and of all islands take the place of this one. */
const hidden = () => !host.clientWidth;

function draw() {
  if (hidden()) return;
  drawMap();
  if (waves) tapped.show();
}

function drawMap() {
  width = Math.max(host.clientWidth, 280);
  height = Math.round(width * HEIGHT_SHARE);
  host.style.height = `${height}px`;
  labels.setAttribute("viewBox", `0 0 ${width} ${height}`);
  const small = SMALL.fit(HEIGHT_SHARE);
  $("ocean-track").hidden = !base;
  const named = width < NAMES_FROM_PX ? [] : OCEANS;
  const nameOf = ({ name, at }) => { const [x, y] = toMap(...at); return svg("text", { x, y, "text-anchor": "middle" }, name); };
  if (!base) {
    $("ocean-status").textContent = failed ? "The Pacific waves could not be loaded." : "Loading…";
    labels.setAttribute("aria-label", "Map of the Pacific Ocean");
    return labels.replaceChildren(...named.map(nameOf), ...label(...OAHU, "Oahu", "home"));
  }
  const wanted = wantedTime(), t = chooseSet(wanted), step = waves.times.indexOf(t), air = stormStep(t);
  $("ocean-status").textContent = view === "wind" ? stormProblem(air) : waveProblem();
  MAIN.show(view, t, width, height, linesEvery());
  clearTimeout(smallMaps);
  smallMaps = setTimeout(() => { for (const box of SMALL.boxes) box.picture.show(box.view, t, ...small, SMALL_LINES_EVERY); }, REST_MS);
  highest = OCEANS.map(({ name, area }) => ({ name, ...highestIn(waves, step, area) })).filter(p => p.feet);
  const covered = ({ at }) => highest.some(p => {
    const [x, y] = toMap(...at), [px, py] = toMap(p.lon, p.lat);
    return Math.abs(px - x) < 100 && Math.abs(py - y) < 18;
  });
  shown = t;
  $("ocean-label").textContent = `Shows ${dayAndTime(t)}.${t !== wanted && loading ? ` Loading ${dayAndTime(wanted)}…` : ""}`;
  showTrack();
  if (view === "wind") return drawStorms(air, t);
  labels.replaceChildren(...(track ? trackLine(t) : []), ...named.filter(ocean => !covered(ocean)).map(nameOf), ...highest.flatMap(p => label(p.lon, p.lat, peakText(p, step), "peak")), ...label(...OAHU, "Oahu", "home"));
  if (directions) labels.prepend(...marks(directions, step));
  labels.setAttribute("aria-label", `${{ height: "Wave heights", period: "Wave periods", power: "Wave power" }[view]} across the Pacific. ${highest.map(p => `Highest in the ${p.name}: ${peakText(p, step)}`).join(". ")}.`);
}

export function pacificTimes() {
  if (!base) return null;
  const { times } = base.waves;
  return Array.from({ length: (times.at(-1) - times[0]) / STEP_MS + 1 }, (_, i) => times[0] + i * STEP_MS);
}

function onScreen() {
  const { top, bottom } = host.getBoundingClientRect();
  return bottom > 0 && top < innerHeight;
}

/** Show the step nearest to `t`, or to the current time when `t` is null. */
export function showPacificAt(t) {
  picked = t;
  if (!base || hidden()) return;
  clearTimeout(hiddenMap);
  const update = () => {
    if (wantedTime() !== shown) draw();
    loadMissing();
  };
  if (onScreen()) update();
  else hiddenMap = setTimeout(update, REST_MS);
}

/** The next set or layer to load, the one that the reader waits for first. */
function nextToLoad() {
  const first = base.waves.times[0], start = first + (wantedTime() - first) % SET_STEP_MS, wanted = sets.find(set => set.start === start);
  if (!wanted) {
    const set = { start, waves: null, failed: new Set() };
    sets.push(set);
    return { set, name: "waves", load: () => pacificWaves({ from: start, ends: base.waves.times.at(-1) }) };
  }
  for (const set of new Set([wanted, base])) {
    const missing = set.waves ? neededLayers(set).filter(name => !set[name] && !set.failed.has(name)) : [];
    const name = ["directions", LAYER_OF[view]].find(name => missing.includes(name)) ?? missing[0];
    if (name) return { set, name, load: () => LOADERS[name](set.waves) };
  }
  return null;
}

/** One request at a time, because the PacIOOS server is small. */
async function loadMissing() {
  if (!base || loading) return;
  loading = true;
  for (let next = nextToLoad(); next && !hidden(); next = nextToLoad()) {
    const { set, name, load } = next;
    draw();
    try {
      set[name] = await load();
    } catch (error) {
      console.warn("pacific", name, error);
      set.failed.add(name);
    }
  }
  loading = false;
  draw();
}

/** Try again what did not load. */
function forgetFailures() {
  sets = sets.filter(set => set.waves);
  for (const set of sets) set.failed.clear();
}

function showOcean(picked) {
  view = picked;
  if (!loading) forgetFailures();
  showOceanView();
  draw();
  refreshPacific();
}

function chooseView(picked) {
  showOcean(picked);
  keepView(picked);
}

let mayLoad = false, loading = false, loaded = () => {};
/** Load the ocean, or load it again when the kept reply is too old. */
export async function refreshPacific() {
  if (!mayLoad || loading || hidden()) return;
  loading = true;
  try {
    const latest = await pacificWaves();
    if (latest !== base?.waves) {
      base = { start: latest.times[0], waves: latest, failed: new Set() };
      sets = [base];
      if (track && !track.set.directions) track = null;
    }
    failed = false;
  } catch (error) {
    console.warn("pacific", error);
    failed = !base;
  }
  loading = false;
  forgetFailures();
  draw();
  loaded();
  await loadMissing();
}

/** Show the map again after another area. */
export function returnToPacific() {
  draw();
  showOceanView();
  refreshPacific();
}

/** `ready` settles when the page has its own maps, so that the small PacIOOS server gets one request at a time. `onLoad` runs after each load. */
export function startPacific(ready, onLoad) {
  loaded = onLoad;
  draw();
  showOceanView();
  ready.then(() => { mayLoad = true; refreshPacific(); });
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
