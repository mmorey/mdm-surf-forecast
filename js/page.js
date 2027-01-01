export { nearest, timed } from "./moments.js";
const ZONE = "Pacific/Honolulu";
const FORECAST_OFFICE = { name: "National Weather Service in Honolulu", href: "https://www.weather.gov/hfo/" };
const HALVES = { AM: "morning", PM: "afternoon" };
export const halfDay = (day, half) => day === "Today" ? `This ${HALVES[half]}` : day === "Tonight" ? `Tonight ${half === "PM" ? "before" : "after"} midnight` : `${day} ${HALVES[half]}`;
const KINDS = { main: "groundswell", wind: "wind swell" };
const POINTS = ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"];
export const $ = id => document.getElementById(id);
export const sec = p => `${Math.round(p)}\u00a0s`;
export const kj = e => `${Math.round(e).toLocaleString("en-US")} kJ`;
export const point = d => POINTS[Math.round(d / 22.5) % 16];
export const degrees = d => `${Math.round(d) % 360}°`;
export const compass = d => d == null ? "direction unknown" : `${point(d)} ${degrees(d)}`;
export const swellName = s => s.direction == null ? `${KINDS[s.kind]}, direction unknown` : `${point(s.direction)} ${KINDS[s.kind]}`;
export const ARROW = "M0 12L8 -9L0 -4L-8 -9Z";
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children);
  return node;
}
export function svg(tag, attrs = {}, text) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text != null) node.textContent = text;
  return node;
}
// A new formatter is slow to make, and one draw of a page writes hundreds of times.
const formatters = new Map();
export function local(time, options) {
  const key = JSON.stringify(options);
  if (!formatters.has(key)) formatters.set(key, new Intl.DateTimeFormat("en-US", { timeZone: ZONE, ...options }));
  return formatters.get(key).format(new Date(time));
}
export const hourOf = time => Number(local(time, { hour: "numeric", hourCycle: "h23" }));

export function arrow(direction, kind) {
  const icon = svg("svg", { viewBox: "-16 -16 32 32", class: "arrow", "aria-hidden": "true" });
  if (direction != null) icon.append(svg("path", { d: ARROW, fill: `var(--${kind})`, transform: `rotate(${direction})` }));
  return icon;
}

export const dayAndTime = t => `${local(t, { weekday: "short" })} ${local(t, { hour: "numeric", minute: "2-digit" }).replace(":00", "")}`;

export const monthDay = t => local(t, { month: "long", day: "numeric" });

export const clock = t => local(t, { hour: "numeric", minute: "2-digit" });

const phone = matchMedia("(max-width: 560px)"), WARNINGS_KEY = `warnings:${location.pathname}${location.search}`;
/** Keep room for as many warnings as the reader saw last time, so that the page does not jump when they load. */
export function holdWarnings() {
  let count = 1;
  // Private browsing can block storage.
  try { count = Number(localStorage.getItem(WARNINGS_KEY) ?? 1); } catch {}
  if (phone.matches) count = Math.min(count, 1);
  $("warnings").replaceChildren(...Array.from({ length: count }, (_, i) => el("p", { class: "warning" }, i ? "\u00a0" : "Checking for surf warnings…")));
}

let shownWarnings;
/** `list` is null when the surf warnings could not be loaded. `water` has the brown water advisories. A warning can say `where` it applies. */
export function showWarnings(list, water) {
  const box = $("warnings"), current = [...list ?? [], ...water].filter(w => !w.ends || Date.parse(w.ends) > Date.now());
  const unknown = !list;
  if (!unknown) try { localStorage.setItem(WARNINGS_KEY, current.length); } catch {}
  // Drawing the same warnings again would close one that the reader has open.
  const key = JSON.stringify([unknown, current.map(w => [w, Date.parse(w.starts) > Date.now()])]);
  if (key === shownWarnings) return;
  shownWarnings = key;
  const failed = unknown ? [el("p", { class: "warning" }, "Surf warnings could not be loaded. Check the ", el("a", { href: FORECAST_OFFICE.href }, "National Weather Service"), ".")] : [];
  box.replaceChildren(...failed, ...current.map(({ event, starts, ends, text, where, source = FORECAST_OFFICE }) => {
    const from = starts && Date.parse(starts) > Date.now() ? ` from ${dayAndTime(starts)}` : "", until = ends ? ` until ${dayAndTime(ends)}` : "";
    return el("details", { class: event.endsWith("Warning") ? "warning severe" : "warning" },
      el("summary", {}, el("strong", {}, event), (where ? ` ${where}` : "") + from + until), ...text.map(p => el("p", {}, p)),
      el("p", {}, el("a", { href: source.href }, source.name)));
  }));
  foldWarnings();
}

/** On a phone, two or more warnings fold into one line that names the most urgent one. */
function foldWarnings() {
  if (!$("all-warnings")) return;
  const box = $("all-warnings"), list = [...$("warnings").children], fold = phone.matches && list.length > 1 && list.every(warning => warning.matches("details"));
  const line = fold ? `${list[0].querySelector("strong").textContent} and ${list.length - 1} more` : "";
  // The same line again means nothing changed, so a list that the reader opened stays open.
  if (box.dataset.line === line) return;
  box.dataset.line = line;
  box.open = !fold;
  box.className = fold ? list[0].className : "";
  $("warning-line").textContent = line;
}
phone.addEventListener("change", foldWarnings);

// A browser can still run an older page that asks for this name here.
export { shoreWind } from "./breeze.js";
export const capital = text => text.slice(0, 1).toUpperCase() + text.slice(1);

export const isStale = wind => Date.now() - Date.parse(wind.history.at(-1).time) > 3 * 36e5;


export function showDays(t0, t1, now) {
  const root = $("time-days"), width = root.clientWidth, thumb = 24;
  const x = t => thumb / 2 + (t - t0) / (t1 - t0) * (width - thumb), dayWidth = x(t0 + 864e5) - x(t0);
  root.setAttribute("viewBox", `0 0 ${width} 20`);
  root.replaceChildren();
  for (let t = Math.ceil(t0 / 36e5) * 36e5; t <= t1; t += 36e5) if (hourOf(t) === 0) {
    root.append(svg("line", { x1: x(t), x2: x(t), y1: 0, y2: 5, stroke: "var(--axis)" }));
    if (x(t) + dayWidth <= width) root.append(svg("text", { x: x(t) + dayWidth / 2, y: 16, "text-anchor": "middle" },
      local(t, dayWidth < 60 ? { weekday: "narrow" } : { weekday: "short", day: "numeric" })));
  }
  root.append(svg("path", { d: `M${x(now)} 0L${x(now) - 5} 8H${x(now) + 5}Z`, fill: "var(--ink)" }));
}

/** On a phone, the timeline sticks to the bottom, near the thumb, so it goes after the content that it moves. */
export function placeTimeline() {
  const bar = $("time"), content = bar.parentElement, home = document.createComment("timeline");
  bar.before(home);
  const place = () => phone.matches ? content.append(bar) : home.after(bar);
  place();
  phone.addEventListener("change", place);
}

/** Run `start` once, when the reader is near `host` and the page has its own data. */
export function whenNear(host, ready, start) {
  new IntersectionObserver(async ([entry], observer) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    await ready;
    start();
  }, { rootMargin: "300px" }).observe(host);
}

const WATER_STALE_MS = 2 * 36e5, BUOY_STALE_MS = 2 * 36e5;
/** One sentence for each time of the newest readings that are old, with the shores that it is for. A shore page has only its own `buoy`. */
function oldReadings(data, moment) {
  const shoresAt = new Map();
  for (const [name, buoy] of Object.entries(data)) {
    const found = name.match(/^(?:(\w+)_)?buoy$/), t = Date.parse(buoy?.time);
    if (!found || data.pending.has(name) || !(Date.now() - t > BUOY_STALE_MS)) continue;
    shoresAt.set(moment(t), [...shoresAt.get(moment(t)) ?? [], ...found[1] ? [found[1]] : []]);
  }
  return [...shoresAt].map(([from, shores]) => `The newest buoy reading${shores.length ? ` for the ${new Intl.ListFormat("en-GB").format(shores)} shore${shores.length > 1 ? "s" : ""}` : ""} is from ${from}.`);
}
/** What the reader must know about `data` that is missing or old. */
export function problemsOf(data) {
  const { reached, pending, errors, savedAt, brown_water } = data;
  const moment = t => `${local(t, { weekday: "short" })} ${clock(t)}`.replaceAll(" ", "\u00a0"), from = savedAt && moment(savedAt);
  if (reached) return [...errors, ...savedAt && Date.now() - savedAt > 36e5 ? [`Some of the data is from ${from}.`] : [],
    ...brown_water && Date.now() - brown_water.at > WATER_STALE_MS ? [`The Department of Health has not answered since ${moment(brown_water.at)}, so brown water advisories can be missing or out of date.`] : [],
    ...oldReadings(data, moment)];
  if (pending.size) return savedAt ? [`Still waiting for new data. Until then, this is the report from ${from}.`] : [];
  if (!errors.length) return [];
  return [savedAt ? `No connection. This is the report from ${from}.` : "No connection. Try again when you have a signal."];
}

/** Lets the site open without a connection. A copy would hide changes from someone who works on the site at localhost. */
let copying = false;
function keepCopy() {
  if (copying || !navigator.serviceWorker || location.hostname === "localhost") return;
  copying = true;
  let outdated = false;
  navigator.serviceWorker.addEventListener("message", event => { outdated ||= event.data === "new version"; });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && outdated) location.reload(); });
  navigator.serviceWorker.register("sw.js").catch(error => console.warn("copy", error));
}

const REFRESH_MS = 10 * 60 * 1000;
/** Load now, every 10 minutes, and when the reader comes back or pulls the page down. */
export function keepFresh(load) {
  let loading = null, refreshed, answered = false;
  const refresh = () => loading ??= update().finally(() => { loading = null; });
  async function update() {
    refreshed = Date.now();
    navigator.serviceWorker?.controller?.postMessage("check");
    const { reached } = await load();
    keepCopy();
    // Without an answer, the time of the last check that had one stays.
    if (reached || !answered) $("checked").textContent = !reached ? "Not connected" : `Last checked ${local(Date.now(), { weekday: "short" })} ${local(Date.now(), { hour: "numeric", minute: "2-digit", timeZoneName: "short" })}`;
    answered ||= reached;
  }
  refresh();
  setInterval(refresh, REFRESH_MS);
  // Phones pause timers while the page is in the background.
  document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - refreshed > REFRESH_MS / 2) refresh(); });
  // Browsers have their own pull to refresh, but iPhone home screen apps do not.
  if (navigator.standalone || matchMedia("(display-mode: standalone)").matches) pullToRefresh(refresh);
}

function pullToRefresh(refresh) {
  const TRIGGER_PX = 64, HOLD_PX = 44, pull = $("pull");
  let start = null, pulled = 0, busy = false;
  const settle = height => { pull.classList.remove("pulling"); pull.style.height = `${height}px`; };
  addEventListener("touchstart", e => {
    pulled = 0;
    const [{ clientX: x, clientY: y }] = e.touches;
    start = !busy && scrollY <= 0 && e.touches.length === 1 && !e.target.closest("input") ? { x, y } : null;
  }, { passive: true });
  addEventListener("touchmove", e => {
    if (!start) return;
    const down = e.touches[0].clientY - start.y, across = Math.abs(e.touches[0].clientX - start.x);
    if (!pulled && down <= across) { start = null; return; }
    if (e.cancelable) e.preventDefault();
    pulled = Math.max(1, Math.min(down / 2, TRIGGER_PX * 1.5));
    pull.classList.add("pulling");
    pull.style.height = `${pulled}px`;
    pull.textContent = pulled >= TRIGGER_PX ? "Release to refresh" : "Pull to refresh";
  }, { passive: false });
  addEventListener("touchend", async () => {
    if (!start) return;
    start = null;
    if (pulled < TRIGGER_PX) return settle(0);
    busy = true;
    pull.textContent = "Refreshing…";
    settle(HOLD_PX);
    try {
      await refresh();
    } finally {
      busy = false;
      settle(0);
    }
  });
  addEventListener("touchcancel", () => { start = null; if (!busy) settle(0); });
}
