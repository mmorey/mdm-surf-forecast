import { HAWAII, SOUTH_PACIFIC } from "./islands.js";
import { groupFronts } from "./offshore.js";
import { sec, svg } from "./page.js";
import { placeAlong } from "./travel.js";

const WIDTH = 360, HEIGHT = 200;
// The middle of the map in degrees east and north, and its height in degrees.
const NEAR = { middle: [200.1, 22.75], tall: 4.1 }, FAR = { middle: [194, 3.5], tall: 47 };
const FRONT_HALF = 18;

const east = lon => (lon + 360) % 360;
function projection({ middle: [lon0, lat0], tall }) {
  const scale = HEIGHT / tall, narrow = Math.cos(lat0 * Math.PI / 180);
  return ([lon, lat]) => [WIDTH / 2 + (east(lon) - lon0) * narrow * scale, HEIGHT / 2 + (lat0 - lat) * scale];
}

/** The way of a swell from a buoy far out to the shore. `from` and `to` are [longitude, latitude]. `far` takes in the South Pacific. */
export function drawRoute(host, { from, to, fronts, far, fromName, toName, distance }) {
  const place = projection(far ? FAR : NEAR), path = points => points.map(p => place(p).map(v => v.toFixed(1)).join(" ")).join("L");
  const [x1, y1] = place(from), [x2, y2] = place(to), length = Math.hypot(x2 - x1, y2 - y1);
  const text = (x, y, words, name = "", anchor = "start") => svg("text", { x: x.toFixed(1), y: y.toFixed(1), class: name, "text-anchor": anchor }, words);
  const outlines = (far ? [...HAWAII, ...SOUTH_PACIFIC] : HAWAII).map(line => `M${path(line.split(" ").map(p => p.split(",").map(Number)))}Z`).join("");
  const [, equator] = place([0, 0]);
  const groups = groupFronts(fronts, length), beside = place(placeAlong(from, to, far ? 0.3 : 0.5));
  const marks = groups.flatMap(group => {
    const lines = group.map(({ share, direction }) => {
      const [x, y] = place(placeAlong(from, to, share));
      return svg("path", { class: "front", d: `M${-FRONT_HALF} -1.5H${FRONT_HALF}V1.5H${-FRONT_HALF}ZM-6 -3H6L0 -12Z`, transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${((direction + 180) % 360).toFixed()})` });
    });
    const [x, y] = place(placeAlong(from, to, group.at(-1).share));
    return [...lines, text(x + FRONT_HALF + 6, y + 4, [...new Set(group.map(f => sec(f.period)))].join(", "), "name")];
  });
  host.setAttribute("aria-label", `Map of the way from ${fromName} to the ${toName}, ${distance}. ${groups.flat().map(f => `The ${sec(f.period)} swell has come about ${Math.round(f.share * 100)}% of the way.`).join(" ")}`.trim());
  host.replaceChildren(
    ...(far ? [svg("path", { class: "equator", d: `M0 ${equator}H${WIDTH}` }), text(8, equator - 5, "Equator")] : []),
    svg("path", { class: "land", d: outlines }),
    svg("path", { class: "way", d: `M${path(Array.from({ length: 21 }, (_, i) => placeAlong(from, to, i / 20)))}` }),
    svg("circle", { class: "place", cx: x1, cy: y1, r: 4 }), svg("circle", { class: "place", cx: x2, cy: y2, r: 4 }),
    text(beside[0] - 20, beside[1] + 14, distance, "", "end"),
    text(x1, far ? y1 + 19 : y1 - 9, fromName, "name", "middle"),
    far ? text(x2, y2 - 9, toName, "name", "middle") : text(x2 + 8, y2 - 8, toName, "name"),
    ...marks);
}
