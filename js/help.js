import { LIGHT_WIND_MPH } from "./breeze.js";
import { el } from "./page.js";
import { SHORES } from "./shores.js";
import { speedText } from "./units.js";
import { keptView, moreOn, VIEWS } from "./views.js";

const shore = SHORES[new URLSearchParams(location.search).get("shore")] ?? SHORES.north;
// Without storage, only the event tells which view the reader chose.
let view = keptView();
addEventListener("viewchange", ({ detail }) => { view = detail; });

const more = (id, text = "Read more") => [el("a", { href: `method.html${location.search}#${id}` }, text)];
const mapText = () => [VIEWS[view].note(), "These are values from a forecast model of the University of Hawaii, not measurements.",
  ...(view === "power" ? ["Use the power to compare days and places. The surf also depends on the reef, the direction of the swell and the wind."] : [])];
const mapLink = () => moreOn(view, view === "wind" ? "map-wind" : "maps");

const windColors = () => `Green is offshore, which usually keeps the waves clean. Red is onshore, which usually makes them messy. Purple is cross-shore or under ${speedText(LIGHT_WIND_MPH)}.`;

const KAUAI = "Two NOAA buoys northwest of Kauai measure a northwest swell hours before it gets here. We calculate when it arrives from its period and direction.";
const ON_ITS_WAY = {
  north: { text: [KAUAI, "The heights are those at the offshore buoy."], link: more("offshore") },
  east: { text: [KAUAI, "The swell must bend around Oahu and loses height, so the list shows the height that we expect at the buoy for the East Side.", "The list does not cover trade wind swell."], link: more("wrap") },
  west: { text: [KAUAI, "Oahu and Kauai shelter the West Side, so the list shows the height that we expect at the buoy for the West Side."], link: more("wrap-west") },
  south: { text: ["A buoy in American Samoa measures south swells 3 to 4 days before they reach Oahu. We move its readings ahead in time, and longer periods travel faster.", "In winter there is often nothing to show."], link: more("samoa") },
};

// Each name is the part of the method page that the "?" links to, so the link also works on its own.
const HELP = {
  maps: () => ({ text: [...mapText(), ...document.getElementById("areas") ? ['"Islands" shows how the islands block and bend the waves. It uses a coarser model, so its values near Oahu can differ a little. "Pacific" shows the storms that can send swell to Oahu.'] : []], link: mapLink() }),
  words: () => ({
    text: ["Surf is the height of breaking waves, from the National Weather Service. Swell is the strongest swell in open water, at the buoy of each shore. Waves grow in shallow water before they break, so the surf can be much higher.",
      "Power combines the height and the period of all waves at the buoy.",
      `The wind arrow points the way the wind blows. ${windColors()}`],
    link: [...more("words", "Words we use"), ...more("power", "What is power?")],
  }),
  pacific: () => ({
    text: view === "wind"
      ? ["The wind and the pressure show the storms that make the swell. Both come from NOAA's weather model.",
        "The same color is a larger number here than on the map of Oahu, so look at the scale below the map."]
      : ["A wave model for the whole ocean shows the storms that can send swell to Oahu. The University of Hawaii runs it once a day, and this map has a step every 3 hours.",
        "The colors show all waves at that place, not the swell that will reach Oahu.",
        ...(view === "period" ? [] : ["The same color is a larger number here than on the map of Oahu, so look at the scale below the map."])],
    link: [...more("pacific"), ...(view === "power" ? moreOn(view) : [])],
  }),
  arrival: () => ({ text: ["Choose a place, and we draw the shortest way to Oahu. A swell with a longer period travels faster: 15 seconds means about 26 mph.", "A real storm moves and sends waves for days, so use the time as a guide."], link: more("arrival") }),
  swells: () => ({
    text: ["The buoy measures all waves together, and we split them into swells. A longer row with thicker lines has more power.",
      "Blue is groundswell, 10 seconds or longer. Orange is wind swell, 6 to 10 seconds. Chop is under 6 seconds.",
      `The arrow at the edge is the wind. ${windColors()}`,
      "Surf is the height of breaking waves. Swell is in open water at the buoy, so the two numbers differ.",
      "Power combines the height and the period of all waves at the buoy. Its curve shows the past 24 hours, and the small text compares it with the last high or low.",
      "Big waves is an estimate of how many waves an hour are over that height at the buoy."],
    link: [...more("swells"), ...more("power", "What is power?"), ...more("normal", "Big waves and normal")],
  }),
  offshore: () => ON_ITS_WAY[shore.key],
  outlook: () => ({
    text: ["The number on each day is the biggest single swell at the buoy at 7 AM, 1 PM or 5 PM, from NOAA's wave forecast. It is not the surf height.",
      "Each bar below the days is one groundswell, and the dot marks its peak.", "The surf height covers only the first two days, because the National Weather Service gives no numbers after that."],
    link: more("outlook"),
  }),
  read: () => ({
    text: ["The charts show measurements for the past and a forecast for the future, so a line can jump at the present time. The tide is always a prediction.", ...mapText()],
    link: [...more("read", "How to read the report"), ...mapLink()],
  }),
  power: () => ({
    text: ["Power combines the height and the period of the waves at the buoy. It changes more than the height: a wave half as high has a quarter of the power. So a swell that builds or fades is easy to see.",
      "The gray line is all waves, and the blue line is only groundswell, 10 seconds or longer.",
      "The forecast is often lower than the buoy, and on the South Shore often higher. So a step at the present time is not always a change in the waves. Compare the past with the past, and the forecast with the forecast.",
      'The trend below the power in "Right now" uses only the buoy.'],
    link: [...more("trend", "How we calculate the trend"), ...more("power", "What is power?")],
  }),
  compasses: () => ({ text: ["Oahu is in the middle, and north is up. The colored mark on the rim shows where each swell comes from, in degrees.", "Every time uses the same scale, so a swell grows and fades as you move the slider. The lines move much faster than the real swells.", `The arrow at the edge is the wind: green is offshore, red is onshore, and purple is cross-shore or under ${speedText(LIGHT_WIND_MPH)}.`], link: more("compasses") }),
  check: () => ({ text: ["NOAA keeps its earlier forecasts. We compare those from 1, 3 and 5 days ago with the wave height that the buoy measured.", "One day is a small sample, so a good or bad day does not tell you how good the next forecast is."], link: more("check") }),
};

const title = el("h2", { id: "help-title" }), done = el("button", { type: "button" }, "Done"), text = el("div", { class: "help-text" });
const box = el("dialog", { id: "help-box", "aria-labelledby": "help-title" }, el("div", { class: "settings" }, el("div", { class: "settings-head" }, title, done), text));
document.body.append(box);
done.addEventListener("click", () => box.close());
// The content fills the box, so a click on the box itself is a click outside. A link closes it too, so that it is not open after the back button.
box.addEventListener("click", ({ target }) => { if (target === box || target.closest("a")) box.close(); });

for (const how of document.querySelectorAll(".how")) {
  how.setAttribute("aria-haspopup", "dialog");
  how.addEventListener("click", event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    const help = HELP[how.hash.slice(1)]();
    title.textContent = how.parentElement.querySelector("h2, h3").textContent;
    text.replaceChildren(...help.text.map(line => el("p", {}, line)), el("p", { class: "help-links" }, ...help.link));
    box.showModal();
  });
}
