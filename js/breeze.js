/** Below this speed, the direction hardly changes the waves. */
export const LIGHT_WIND_MPH = 5;

const SIDES = ["onshore", "cross-onshore", "cross-shore", "cross-offshore", "offshore"];
export function shoreWind(direction, beachFaces) {
  const gap = Math.abs((direction - beachFaces + 540) % 360 - 180);
  return SIDES[Math.round(gap / 45)];
}

/** The name of the color for a wind: `offshore`, `onshore`, or `air` when the side does not matter. */
export function windColor({ speed, direction }, beachFaces) {
  // Rounded, so that the color agrees with the number that the reader sees.
  if (direction == null || Math.round(speed) < LIGHT_WIND_MPH) return "air";
  return shoreWind(direction, beachFaces).match(/(?:off|on)shore/)?.[0] ?? "air";
}

/** The side in words, in the color of its arrow, because some readers cannot tell the colors apart. */
export function windSide(breeze, beachFaces, { upper = false } = {}) {
  const side = shoreWind(breeze.direction, beachFaces), word = document.createElement("span");
  word.style.color = `var(--${windColor(breeze, beachFaces)})`;
  word.textContent = upper ? side[0].toUpperCase() + side.slice(1) : side;
  return word;
}
