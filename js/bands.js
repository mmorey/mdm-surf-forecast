import { $, el } from "./page.js";
import { bandFeet, bandLabel, bandSpeed, bandSpeedLabel } from "./units.js";
import { heightAt, windSpeedAt } from "./waves.js";

const HEIGHT = { band: bandFeet, label: bandLabel, read: (...place) => heightAt(...place)?.ft }, SPEED = { band: bandSpeed, label: bandSpeedLabel, read: windSpeedAt };
const scaleOf = (size, colors, kind = HEIGHT) => ({ size, colors, ...kind, rgb: colors.map(hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))) });
export const COAST = scaleOf({ ft: 2, m: 0.6 }, ["#103446", "#12495a", "#14606f", "#187985", "#2c949b", "#55b0b1", "#8dcdca", "#cdebe6"]);
// Storms at sea reach 50 ft, so the ocean needs larger steps, and warm colors to make the storms stand out.
export const OCEAN = scaleOf({ ft: 5, m: 1.5 }, ["#103446", "#14606f", "#2c949b", "#8dcdca", "#f3e6a8", "#f2a65a", "#de5f3a", "#a8233d"]);
// Other colors than the waves, so that nobody reads wind as wave height.
export const WIND = scaleOf({ mph: 10, kmh: 15 }, ["#131c38", "#1d2f5c", "#2f4a86", "#4f6bb0", "#8480c4", "#b985c9", "#e58fb5", "#ffc2a8"], SPEED);

export const colorOf = (feet, { size, colors } = COAST) => colors[Math.min(colors.length - 1, Math.floor(feet / bandFeet(size)))];

export function showScale(host = $("scale"), { size, colors, label } = COAST) {
  host.replaceChildren(label(0, size), el("div", {}, ...colors.map(color => el("i", { style: `background:${color}` }))), `${label(colors.length - 1, size)} or more`);
}

/** Color the map by wave height or wind speed. `toLonLat` turns a position on the map into degrees. A null step clears the colors. */
export function paintBands(canvas, grid, step, width, height, toLonLat, { size, rgb, band: bandOf, read } = COAST) {
  const scale = width < 600 ? 1 : 2, w = canvas.width = Math.round(width / scale), h = canvas.height = Math.round(height / scale);
  if (step == null) return;
  const context = canvas.getContext("2d"), image = context.createImageData(w, h);
  // The map can reach a little past the last model point, so its edge repeats the nearest one.
  const band = bandOf(size), inside = (v, axis) => Math.min(axis.at(-1) - 1e-6, Math.max(axis[0], v));
  const lons = Array.from({ length: w }, (_, x) => inside(toLonLat((x + 0.5) * scale, 0)[0], grid.lons));
  for (let y = 0; y < h; y++) {
    const lat = inside(toLonLat(0, (y + 0.5) * scale)[1], grid.lats);
    for (let x = 0; x < w; x++) {
      const found = read(grid, step, lons[x], lat);
      if (found != null) image.data.set([...rgb[Math.min(rgb.length - 1, Math.floor(found / band))], 255], 4 * (y * w + x));
    }
  }
  context.putImageData(image, 0, 0);
}
