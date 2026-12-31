import { $, el } from "./page.js";
import { bandFeet, bandLabel, bandSpeed, bandSpeedLabel, powerText } from "./units.js";
import { heightAt, periodAt, powerAt, windSpeedAt } from "./waves.js";

const HEIGHT = { band: bandFeet, label: bandLabel, read: (...place) => heightAt(...place)?.ft }, SPEED = { band: bandSpeed, label: bandSpeedLabel, read: windSpeedAt };
const scaleOf = (size, colors, kind = HEIGHT) => ({ size, colors, ...kind, rgb: colors.map(hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))) });
export const COAST = scaleOf({ ft: 2, m: 0.6 }, ["#103446", "#12495a", "#14606f", "#187985", "#2c949b", "#55b0b1", "#8dcdca", "#cdebe6"]);
// Storms at sea reach 50 ft, so the ocean needs larger steps, and warm colors to make the storms stand out.
export const OCEAN = scaleOf({ ft: 5, m: 1.5 }, ["#103446", "#14606f", "#2c949b", "#8dcdca", "#f3e6a8", "#f2a65a", "#de5f3a", "#a8233d"]);
// Other colors than the waves, so that nobody reads wind as wave height.
export const WIND = scaleOf({ mph: 10, kmh: 15 }, ["#131c38", "#1d2f5c", "#2f4a86", "#4f6bb0", "#8480c4", "#b985c9", "#e58fb5", "#ffc2a8"], SPEED);
/** The wind near Oahu is rarely over 35 mph, so its maps need smaller steps. */
export const BREEZE = { ...WIND, size: { mph: 5, kmh: 10 } };

// A new color starts at 10 seconds, where groundswell starts. Again other colors, so that nobody reads a period as a height.
export const PERIOD = { ...scaleOf(2, ["#2d1f55", "#3a3a78", "#37598a", "#2f7a8c", "#339a80", "#6bb767", "#b3cd57", "#f4e06a"],
  { band: seconds => seconds, label: (bands, size) => bands ? `${PERIOD.from + bands * size} s` : `Under ${PERIOD.from + size} s`, read: periodAt }), from: 6 };

// Power goes from under 2 to over 1,000, so each color is twice the one before. Again other colors. `least` is half of where the second color starts.
const powerScale = least => ({ ...scaleOf(1, ["#2b1420", "#4d1a33", "#7a2140", "#a93242", "#d2523a", "#ec8136", "#f8b84a", "#fdeea0"],
  { band: doublings => doublings, label: bands => bands ? powerText(least * 2 ** bands) : `Under ${powerText(least * 2)}`, read: (...place) => { const kw = powerAt(...place); return kw == null ? null : Math.log2(kw / least); } }) });
export const POWER = powerScale(5);
/** Near Oahu there is less power than in a storm at sea. */
export const COAST_POWER = powerScale(1);

const bandIndex = (value, { size, band, colors, from = 0 }) => Math.min(colors.length - 1, Math.max(0, Math.floor((value - from) / band(size))));
export const colorOf = (value, scale = COAST) => scale.colors[bandIndex(value, scale)];

export const coastPowerColor = kw => colorOf(Math.log2(kw), COAST_POWER);

export function showScale(host = $("scale"), { size, colors, label } = COAST) {
  host.replaceChildren(label(0, size), el("div", {}, ...colors.map(color => el("i", { style: `background:${color}` }))), `${label(colors.length - 1, size)} or more`);
}

/** Color the map by wave height, wave period, wave power or wind speed. `toLonLat` turns a position on the map into degrees. A null step clears the colors. */
export function paintBands(canvas, grid, step, width, height, toLonLat, scale = COAST) {
  const pixel = width < 600 ? 1 : 2, w = canvas.width = Math.round(width / pixel), h = canvas.height = Math.round(height / pixel);
  if (step == null) return;
  const context = canvas.getContext("2d"), image = context.createImageData(w, h);
  // The map can reach a little past the last model point, so its edge repeats the nearest one.
  const inside = (v, axis) => Math.min(axis.at(-1) - 1e-6, Math.max(axis[0], v));
  const lons = Array.from({ length: w }, (_, x) => inside(toLonLat((x + 0.5) * pixel, 0)[0], grid.lons));
  for (let y = 0; y < h; y++) {
    const lat = inside(toLonLat(0, (y + 0.5) * pixel)[1], grid.lats);
    for (let x = 0; x < w; x++) {
      const found = scale.read(grid, step, lons[x], lat);
      if (found != null) image.data.set([...scale.rgb[bandIndex(found, scale)], 255], 4 * (y * w + x));
    }
  }
  context.putImageData(image, 0, 0);
}
