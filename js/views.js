import { BREEZE, COAST, COAST_POWER, PERIOD } from "./bands.js";
import { compass, el, point, sec, svg } from "./page.js";
import { aboutAMile, heightText, powerText, speedText } from "./units.js";
import { directionAt, heightAt, insideModel, periodAt, powerAt, spotFeet, spotPeriod, spotPower, stepAt, windSpeedAt } from "./waves.js";

const LINES_NOTE = "The curved lines move the way the strongest waves travel.";
const atSpots = () => `Each spot shows the waves ${aboutAMile()} offshore, not the size of breaking waves.`;
/** The views of the Oahu map and the shore maps. */
export const VIEWS = {
  height: { label: "Height", name: "Wave heights", source: "waves", model: "wave", scale: COAST, note: () => `The colors show the wave height. ${LINES_NOTE} ${atSpots()}` },
  period: { label: "Period", name: "Wave period", source: "waves", model: "wave", scale: PERIOD, note: () => `The colors show the period of the strongest waves. It jumps where another swell becomes the strongest. ${LINES_NOTE} ${atSpots()}` },
  power: { label: "Power", name: "Wave power", source: "wave_power", model: "wave", scale: COAST_POWER, note: () => `The colors show the power of the waves, from their height and period together. It is the energy that arrives each second along each meter of a wave. Each color is twice the one before. ${LINES_NOTE} ${atSpots()}` },
  wind: { label: "Wind", name: "Wind", source: "wind_map", model: "wind", scale: BREEZE, note: () => "The colors and the arrows show the wind from a forecast model, so a weather station can measure something else. The arrows move the way the wind blows. Each spot shows its wind speed and where the wind comes from." },
};

/** A link to the part of the method page about a view. Power has its own, because it needs more words than fit below a map. */
export const moreOn = (view, section) => {
  const [id, text] = view === "power" ? ["power", "What is power?"] : [section, "More about the map"];
  return [" ", el("a", { href: `method.html${location.search}#${id}` }, text)];
};

/** The model values of a view and their step nearest to `t`. The step is null when there are none for that time. */
export function layerAt(view, { waves, wave_power, wind_map }, t) {
  const layers = (view === "wind" ? [wind_map?.oahu, wind_map?.hawaii] : [view === "power" ? wave_power : waves]).filter(Boolean).map(grid => ({ grid, step: stepAt(grid, t) }));
  const away = ({ grid, step }) => step == null ? Infinity : Math.abs(grid.times[step] - t);
  return layers.reduce((best, layer) => best && away(best) <= away(layer) ? best : layer, null) ?? { grid: null, step: null };
}

// All maps share the choice. Private browsing can block storage.
const VIEW_KEY = "island-view";
export function keptView() {
  try {
    const kept = localStorage.getItem(VIEW_KEY);
    return Object.hasOwn(VIEWS, kept) ? kept : "height";
  } catch { return "height"; }
}
/** Keep the choice for the next page, and tell the other map on this page with a `viewchange` event. */
export function keepView(view) {
  try { localStorage.setItem(VIEW_KEY, view); } catch {}
  dispatchEvent(new CustomEvent("viewchange", { detail: view }));
}

/** The waves at a spot, the same for the height and the period, or their power, or its wind. */
export function spotText(view, { grid, step }, lon, lat) {
  if (step == null) return null;
  if (view === "wind") return `${speedText(windSpeedAt(grid, step, lon, lat))} ${point(directionAt(grid, step, lon, lat))}`;
  if (view === "power") {
    const kw = spotPower(grid, step, lon, lat);
    return kw == null ? null : powerText(kw);
  }
  const feet = spotFeet(grid, step, lon, lat), period = spotPeriod(grid, step, lon, lat);
  return feet == null || period == null ? null : `${heightText(feet)} ${sec(period)}`;
}

const LINE = 15;
/** The name of a spot and its waves or wind, `found`, beside the point x, y. A phone has no room for one long line, so there `found` goes below the name. */
export function spotLabel(name, found, x, y, [dx, dy, anchor], stacked) {
  const lines = stacked && found, up = !lines ? 0 : dx ? LINE / 2 : dy < 0 ? LINE : 0;
  const text = svg("text", { x: x + dx, y: y + dy - up, "text-anchor": anchor }, name);
  if (found) text.append(...lines ? [] : [" "], svg("tspan", { class: "period", ...lines ? { x: x + dx, dy: LINE } : {} }, found));
  return text;
}

/** One small map for each view, below the main map. `draw` makes the picture in a small map, and `pick` hears the reader's choice. */
export function viewBoxes(host, views, draw, pick) {
  const boxes = Object.entries(views).map(([view, { label }]) => {
    const map = el("span", { class: "map" }), button = el("button", { type: "button" }, map, el("b", {}, label));
    button.addEventListener("click", () => pick(view));
    host.append(button);
    return { view, map, button, picture: draw(map) };
  });
  return {
    boxes,
    mark(view) { for (const box of boxes) box.button.setAttribute("aria-pressed", box.view === view); },
    /** Make each small map cover its box above the label. `share` is the height of the map as a share of its width. */
    fit(share) {
      const { button } = boxes[0], w = button.clientWidth, h = button.clientHeight - button.lastElementChild.offsetHeight, width = Math.ceil(Math.max(w, h / share)), height = Math.ceil(width * share);
      for (const { map } of boxes) map.style.cssText = `left: ${(w - width) / 2}px; top: ${(h - height) / 2}px; width: ${width}px; height: ${height}px`;
      return [width, height];
    },
  };
}

const ROOM = 12, MARGIN = 6;
/** A small box with the values at the place that the reader tapped. `toPoint` turns degrees into a position on the map, and `read` gives rows of a name and a value. */
export function placeBox(host, toPoint, read) {
  const dot = el("i", { class: "tapped-dot" }), list = el("dl"), close = el("button", { type: "button", "aria-label": "Close" }, "×"), box = el("div", { class: "tapped", role: "status" }, list, close);
  let at = null;
  dot.hidden = box.hidden = true;
  host.append(dot, box);
  function show() {
    dot.hidden = box.hidden = !at;
    if (!at) return;
    list.replaceChildren(...read(...at).flatMap(([name, value]) => [el("dt", {}, name), el("dd", {}, value)]));
    const [x, y] = toPoint(...at), [w, h, wide, tall] = [box.offsetWidth, box.offsetHeight, host.clientWidth, host.clientHeight];
    const within = (value, size, whole) => Math.max(MARGIN, Math.min(whole - size - MARGIN, value));
    const above = y - h - ROOM, below = y + ROOM, upright = above >= MARGIN ? above : below + h <= tall - MARGIN ? below : null;
    const left = upright == null ? (x > wide / 2 ? x - w - ROOM : x + ROOM) : x - w / 2;
    dot.style.cssText = `left: ${x}px; top: ${y}px`;
    box.style.cssText = `left: ${within(left, w, wide)}px; top: ${upright ?? within(y - h / 2, h, tall)}px`;
  }
  const shut = () => { at = null; show(); };
  close.addEventListener("click", shut);
  // A tap on the box must not choose the place below it.
  box.addEventListener("click", event => event.stopPropagation());
  addEventListener("keydown", event => { if (event.key === "Escape") shut(); });
  return { show, close: shut, open(lon, lat) { at = [lon, lat]; show(); } };
}

/** Let the reader tap a map of Oahu. The names of the spots on the Oahu page are links, so they keep their own tap. */
export function tapPlaces(host, toPoint, toLonLat, read) {
  const box = placeBox(host, toPoint, read);
  host.addEventListener("click", ({ target, clientX, clientY }) => {
    const { left, top } = host.getBoundingClientRect();
    if (!target.closest("a")) box.open(...toLonLat(clientX - left, clientY - top));
  });
  return box;
}

const MIN_SEA = 0.5;
/** The height, period, power and direction of the waves, and the wind, at a place on a map of Oahu. */
export function valuesAt(data, t, lon, lat) {
  const { grid, step } = layerAt("height", data, t), air = layerAt("wind", data, t), power = layerAt("power", data, t), rows = [];
  if (step != null) {
    const place = insideModel(grid, lon, lat), water = heightAt(grid, step, ...place);
    if (water?.sea >= MIN_SEA) {
      const kw = power.step == null ? null : powerAt(power.grid, power.step, ...place);
      rows.push(["Height", heightText(water.ft)], ["Period", sec(periodAt(grid, step, ...place))], ...kw == null ? [] : [["Power", powerText(kw)]], ["Waves from", compass(directionAt(grid, step, ...place))]);
    }
  }
  if (air.step != null) rows.push(["Wind", speedText(windSpeedAt(air.grid, air.step, lon, lat))], ["Wind from", compass(directionAt(air.grid, air.step, lon, lat))]);
  return rows.length ? rows : [["No data", "for this time"]];
}
