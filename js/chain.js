// All main Hawaiian islands, the second area of the map on the Oahu page. It loads when the reader chooses it.
import { HAWAII } from "./islands.js";
import { chainSources } from "./sources.js";
import { heightText, powerText, speedText } from "./units.js";
import { point, sec, svg } from "./page.js";
import { directionAt, heightAt, periodAt, powerAt, windSpeedAt } from "./waves.js";

export const sources = chainSources;
// The outermost row of the wave model is empty, so the map must end inside it.
export const WEST = -160.8, EAST = -154.2, MIDDLE = 20.58;
export const TITLE = "Waves around all islands";

const LINES = "The curved lines move the way the strongest waves travel. Look for the calmer water behind each island.";
export const NOTES = {
  height: `The colors show the wave height. ${LINES}`,
  period: `The colors show the period of the strongest waves. It jumps where another swell becomes the strongest. ${LINES}`,
  power: `The colors show the power of the waves, from their height and period together. Each color is twice the one before. ${LINES}`,
  wind: "The colors and the arrows show the wind from a forecast model. The arrows move the way the wind blows. Look for the stronger wind between the islands.",
};

const ISLANDS = [
  { name: "Niihau", at: [-160.15, 21.66], wide: true }, { name: "Kauai", at: [-159.52, 22.3] }, { name: "Oahu", at: [-157.98, 21.78] }, { name: "Molokai", at: [-157, 21.28] },
  { name: "Lanai", at: [-156.93, 20.62], wide: true }, { name: "Maui", at: [-156.1, 21.04] }, { name: "Big Island", at: [-155.5, 19.55] },
];
/** Places at sea whose values always show: two toward the open ocean, one between Kauai and Oahu, and two in the shelter of the islands. */
const AT_SEA = [
  { at: [-157.3, 22], side: "right", least: 330 }, { at: [-155.2, 21.2], side: "above" }, { at: [-158.8, 21.55], side: "below" }, { at: [-158, 20.75], side: "left" }, { at: [-156.5, 19.5], side: "left" },
];
// `least` is the width in pixels from which a value fits below the buttons.
const WIDE = 600;

function valueAt(view, { grid, step }, lon, lat) {
  if (step == null) return null;
  if (view === "wind") return `${speedText(windSpeedAt(grid, step, lon, lat))} ${point(directionAt(grid, step, lon, lat))}`;
  if (view === "power") return powerText(powerAt(grid, step, lon, lat));
  return `${heightText(heightAt(grid, step, lon, lat).ft)} ${sec(periodAt(grid, step, lon, lat))}`;
}

/** The names of the islands, and the values at some places at sea. `beside` has the offset and anchor of a label for each side. */
export function labelsOf(view, layer, toMap, width, beside) {
  const names = ISLANDS.filter(({ wide }) => !wide || width >= WIDE).map(({ name, at }) => {
    const [x, y] = toMap(...at);
    return svg("text", { x, y, "text-anchor": "middle" }, name);
  });
  return [...names, ...AT_SEA.filter(({ least = 0 }) => width >= least).flatMap(({ at, side }) => {
    const [x, y] = toMap(...at), [dx, dy, anchor] = beside[side], text = valueAt(view, layer, ...at);
    return text ? [svg("circle", { cx: x, cy: y, r: 4, fill: "#fff" }), svg("text", { x: x + dx, y: y + dy, "text-anchor": anchor, class: "period" }, text)] : [];
  })];
}

/** The land as one path. */
export const landPath = toMap => HAWAII.map(line => `M${line.split(" ").map(pair => {
  const [lon, lat] = pair.split(",").map(Number);
  return toMap(lon - 360, lat).map(v => v.toFixed(1)).join(" ");
}).join("L")}Z`).join("");
