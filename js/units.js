import { FEET } from "./swells.js";

// The code calculates in feet, miles and miles per hour. Only this file turns them into what the reader chose.
const KM_PER_MILE = 1.609344;
let metric = false;
export const isMetric = () => metric;
export function setMetric(on) { metric = on; }

const fixed = (value, digits) => value.toFixed(digits).replace(/^-(0(\.0+)?)$/, "$1");
// A no-break space keeps a number and its unit on one line.
const lengthUnit = () => metric ? "\u00a0m" : "\u00a0ft";
const roughDigits = () => metric ? 1 : 0;

export const chartHeight = feet => metric ? feet / FEET : feet;
export const chartSpeed = mph => metric ? mph * KM_PER_MILE : mph;
export const heightUnitName = () => metric ? "Meters" : "Feet";
export const speedUnit = () => metric ? "km/h" : "mph";

export const heightText = feet => `${fixed(chartHeight(feet), 1)}${lengthUnit()}`;
/** The difference between two heights as `heightText` shows them, so that a reader who subtracts gets the same number. */
export function heightGap(from, to) {
  const [a, b] = [from, to].map(feet => Number(fixed(chartHeight(feet), 1))), gap = b - a;
  return Math.abs(gap) < 0.05 ? "the same" : `${fixed(Math.abs(gap), 1)}${lengthUnit()} too ${gap > 0 ? "high" : "low"}`;
}
/** For heights that are only known to about a foot. */
export const roughHeight = feet => `${fixed(chartHeight(feet), roughDigits())}${lengthUnit()}`;
export const heightRange = (low, high, between = " to ") => {
  const [from, to] = [low, high].map(feet => fixed(chartHeight(feet), roughDigits()));
  return `${from === to ? from : from + between + to}${lengthUnit()}`;
};
/** Tides in Hawaii differ by less than a meter, so meters need a second digit where there is room. */
export const tideNumber = (feet, narrow = false) => fixed(chartHeight(feet), metric && !narrow ? 2 : 1);
export const tideText = feet => `${tideNumber(feet)}${lengthUnit()}`;
/** Power has the same unit in both systems. Two digits, because the model does not know it better. `places` shows weak swells apart. */
export const powerText = (kw, places = 0) => `${places && kw < 0.05 ? "<0.1" : Number(kw.toPrecision(2)).toLocaleString("en-US", { maximumFractionDigits: places })}\u00a0kW/m`;
export const speedText = mph => `${Math.round(chartSpeed(mph))}\u00a0${speedUnit()}`;
export const distanceText = miles => metric ? `${Math.round(miles * KM_PER_MILE).toLocaleString("en-US")} km` : `${miles.toLocaleString("en-US")} miles`;
/** A distance that only needs to be about right. */
export const offshoreMiles = miles => metric ? `${Math.round(miles * KM_PER_MILE / 10) * 10} km` : `${Math.round(miles / 10) * 10} miles`;
export const temperatureText = (celsius, places = 1) => metric ? `${fixed(celsius, places)}\u00a0°C` : `${Math.round(celsius * 9 / 5 + 32)}\u00a0°F`;
export const aboutAMile = () => metric ? "about 1.5 km" : "about a mile";

/** Height of one color on a map, in feet. `size` is that height in both units. */
export const bandFeet = size => metric ? size.m * FEET : size.ft;
export const bandLabel = (bands, size) => metric ? `${bands ? fixed(bands * size.m, 1) : 0} m` : `${bands * size.ft} ft`;
/** The same for wind, in miles per hour. */
export const bandSpeed = size => metric ? size.kmh / KM_PER_MILE : size.mph;
export const bandSpeedLabel = (bands, size) => `${bands * (metric ? size.kmh : size.mph)} ${speedUnit()}`;
