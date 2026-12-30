import { COAST, PERIOD } from "./bands.js";
import { el, sec } from "./page.js";
import { heightText } from "./units.js";
import { spotFeet, spotPeriod } from "./waves.js";

/** The views of the Oahu map and the shore maps. Without `colored`, the map shows moving lines. */
export const VIEWS = {
  height: { label: "Height", name: "Wave heights", scale: COAST, colored: true, note: "The colors show the wave height." },
  period: { label: "Period", name: "Wave period", scale: PERIOD, colored: true, note: "The colors show the period of the strongest waves. It jumps where another swell becomes the strongest." },
  lines: { label: "Direction", name: "Wave direction", scale: COAST, colored: false, note: "The moving lines travel the way the strongest waves travel. Their color and length show the wave height." },
};

// The Oahu map and the shore maps share the choice. Private browsing can block storage.
const VIEW_KEY = "island-view";
export function keptView() {
  try {
    const kept = localStorage.getItem(VIEW_KEY);
    return Object.hasOwn(VIEWS, kept) ? kept : "height";
  } catch { return "height"; }
}
export function keepView(view) { try { localStorage.setItem(VIEW_KEY, view); } catch {} }

/** The waves at a spot. A phone has room for one number, so only the period view shows the period there. */
export function spotText(waves, step, lon, lat, narrow, view) {
  const feet = spotFeet(waves, step, lon, lat), period = spotPeriod(waves, step, lon, lat);
  if (feet == null || period == null) return null;
  if (narrow) return view === "period" ? sec(period) : heightText(feet);
  return `${heightText(feet)} ${sec(period)}`;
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
