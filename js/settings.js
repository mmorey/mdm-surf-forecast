import { $, el, svg } from "./page.js";
import { isMetric, setMetric } from "./units.js";

const CHOICES = {
  theme: { title: "Appearance", options: { auto: "Auto", light: "Light", dark: "Dark" } },
  units: { title: "Units", options: { standard: "Standard", metric: "Metric" }, note: "Standard is feet, miles and mph. Metric is meters, kilometers and km/h." },
};
// Without storage, a choice lasts until the page closes.
const chosen = {};

function read(key) {
  let value = chosen[key];
  try { value = localStorage.getItem(key) ?? value; } catch {}
  return value in CHOICES[key].options ? value : Object.keys(CHOICES[key].options)[0];
}

function apply() {
  applyTheme();
  const metric = read("units") === "metric";
  for (const input of box.querySelectorAll("input")) input.checked = read(input.name) === input.value;
  if (metric === isMetric()) return;
  setMetric(metric);
  dispatchEvent(new Event("unitschange"));
}

function choose({ target: { name, value } }) {
  chosen[name] = value;
  try { localStorage.setItem(name, value); } catch {}
  apply();
}

const group = ([key, { title, options, note }]) => el("fieldset", {}, el("legend", {}, title),
  el("div", { class: "choice" }, ...Object.entries(options).map(([value, label]) => el("label", {}, el("input", { type: "radio", name: key, value }), el("span", {}, label)))),
  ...(note ? [el("p", { class: "muted" }, note)] : []));

const box = el("dialog", { id: "settings-box", "aria-labelledby": "settings-title" }), done = el("button", { type: "button" }, "Done");
// The method page explains the calculations in feet, so it has no units to change.
const shown = Object.entries(CHOICES).filter(([key]) => key === "theme" || !document.querySelector(".prose"));
box.append(el("div", { class: "settings" }, el("div", { class: "settings-head" }, el("h2", { id: "settings-title" }, "Settings"), done), ...shown.map(group),
  ...(document.querySelector(".steps") ? [] : [el("p", { class: "install" }, el("a", { href: "install.html" }, "Add Oahu Swell to your Home Screen"))])));
document.body.append(box);
box.addEventListener("change", choose);
done.addEventListener("click", () => box.close());
// The content fills the box, so a click on the box itself is a click outside.
box.addEventListener("click", e => { if (e.target === box) box.close(); });

const gear = svg("svg", { viewBox: "0 0 24 24", width: 22, height: 22, fill: "none", stroke: "currentColor", "aria-hidden": "true" });
gear.append(svg("circle", { cx: 12, cy: 12, r: 9, "stroke-width": 3, "stroke-dasharray": "3.53 3.54" }), svg("circle", { cx: 12, cy: 12, r: 6, "stroke-width": 3.5 }));
$("settings").append(gear);
$("settings").addEventListener("click", () => box.showModal());

apply();
// Another tab can change a setting, and the back button can show a page from before the change.
addEventListener("storage", apply);
addEventListener("pageshow", e => { if (e.persisted) apply(); });
