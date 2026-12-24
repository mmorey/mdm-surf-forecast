import { OCEAN, paintBands, showScale } from "./bands.js";
import { $, dayAndTime, el, nearest, showDays, svg } from "./page.js";
import { PACIFIC, pacificWaves } from "./sources.js";
import { roughHeight, isMetric } from "./units.js";
import { highestIn } from "./waves.js";

const [WEST, SOUTH, EAST, NORTH] = PACIFIC, HEIGHT_SHARE = (NORTH - SOUTH) / (EAST - WEST);
// West, south, east, north. The areas leave out the Atlantic, the Arctic and the seas behind Asia.
const OCEANS = [{ name: "North Pacific", area: [143, 20, 236, 59], at: [205, 32] }, { name: "South Pacific", area: [155, -57, 283, -12], at: [220, -24] }];
const OAHU = [202.03, 21.47];

let waves = null, failed = false, picked = null, width = 0, height = 0, painted = null;
const host = $("ocean"), colors = el("canvas", { "aria-hidden": "true" }), labels = svg("svg", { role: "img" });
host.append(colors, el("img", { src: "photos/pacific-land.svg", alt: "" }), labels);

const toMap = (lon, lat) => [(lon - WEST) / (EAST - WEST) * width, (NORTH - lat) / (NORTH - SOUTH) * height];
const toLonLat = (x, y) => [WEST + x / width * (EAST - WEST), NORTH - y / height * (NORTH - SOUTH)];
const moments = () => waves.times.map(t => ({ t }));

function label(lon, lat, text, kind) {
  const [x, y] = toMap(lon, lat), left = x > width * 0.85;
  return [svg("circle", { cx: x, cy: y, r: 4, class: kind }), svg("text", { x: x + (left ? -9 : 9), y: y + 5, "text-anchor": left ? "end" : "start", class: "period" }, text)];
}

function draw() {
  width = Math.max(host.clientWidth, 280);
  height = Math.round(width * HEIGHT_SHARE);
  host.style.height = `${height}px`;
  labels.setAttribute("viewBox", `0 0 ${width} ${height}`);
  $("ocean-time").hidden = !waves;
  const nameOf = ({ name, at }) => { const [x, y] = toMap(...at); return svg("text", { x, y, "text-anchor": "middle" }, name); };
  if (!waves) {
    $("ocean-status").textContent = failed ? "The Pacific waves could not be loaded." : "Loading…";
    labels.setAttribute("aria-label", "Map of the Pacific Ocean");
    return labels.replaceChildren(...OCEANS.map(nameOf), ...label(...OAHU, "Oahu", "home"));
  }
  $("ocean-status").textContent = "";
  const now = Date.now(), { t } = nearest(moments(), picked ?? now), step = waves.times.indexOf(t);
  const key = [t, waves.times[0], width, isMetric()].join();
  if (key !== painted) {
    painted = key;
    paintBands(colors, waves, step, width, height, toLonLat, OCEAN);
  }
  const highest = OCEANS.map(({ name, area }) => ({ name, ...highestIn(waves, step, area) })).filter(p => p.feet);
  const covered = ({ at }) => highest.some(p => {
    const [x, y] = toMap(...at), [px, py] = toMap(p.lon, p.lat);
    return Math.abs(px - x) < 100 && Math.abs(py - y) < 18;
  });
  labels.replaceChildren(...OCEANS.filter(ocean => !covered(ocean)).map(nameOf), ...highest.flatMap(p => label(p.lon, p.lat, roughHeight(p.feet), "peak")), ...label(...OAHU, "Oahu", "home"));
  labels.setAttribute("aria-label", `Wave heights across the Pacific. ${highest.map(p => `Highest in the ${p.name}: ${roughHeight(p.feet)}`).join(". ")}.`);

  const slider = $("ocean-slider"), [t0, t1] = [waves.times[0], waves.times.at(-1)];
  slider.min = t0;
  slider.max = t1;
  slider.value = t;
  $("ocean-label").textContent = picked == null ? `Now, ${dayAndTime(t)}` : dayAndTime(t);
  slider.setAttribute("aria-valuetext", $("ocean-label").textContent);
  $("ocean-now").style.visibility = picked == null ? "hidden" : "visible";
  showDays(t0, t1, now, $("ocean-days"));
}

let near = false, loading = false;
/** Load the ocean once the reader is near the map, or again when the kept reply is too old. */
export async function refreshPacific() {
  if (!near || loading) return;
  loading = true;
  try {
    waves = await pacificWaves();
    failed = false;
  } catch (error) {
    console.warn("pacific", error);
    failed = true;
  }
  loading = false;
  draw();
}

/** `ready` settles when the page has its own data, so that the small PacIOOS server gets one request at a time. */
export function startPacific(ready) {
  const scale = () => showScale($("ocean-scale"), OCEAN);
  scale();
  draw();
  new IntersectionObserver(async ([entry], observer) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    await ready;
    near = true;
    refreshPacific();
  }, { rootMargin: "300px" }).observe(host);
  addEventListener("unitschange", () => { scale(); draw(); });
  $("ocean-slider").addEventListener("input", e => { picked = nearest(moments(), Number(e.target.value)).t; draw(); });
  $("ocean-now").addEventListener("click", () => { picked = null; draw(); $("ocean-slider").focus(); });
  let resizing;
  addEventListener("resize", () => { clearTimeout(resizing); resizing = setTimeout(draw, 100); });
}
