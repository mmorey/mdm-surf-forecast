# AGENTS.md

This file provides guidance to coding agents when working with code in this repository.

Surf report for Oahu, live at https://oahuswell.com. It is a static site in plain HTML, CSS and JavaScript modules: no dependencies, no build step, no linter. GitHub Pages serves it. The only server code is a small Cloudflare Worker in `worker/`, which keeps the slow data sources ready.

## Commands

```sh
npm start                                                # http://localhost:8051
npm test                                                 # all tests (Node 20 or later)
node --test test/swells.test.js                          # one file
node --test --test-name-pattern="crosses north" test/swells.test.js   # one test
cd worker && npx wrangler deploy                         # the Cloudflare Worker, after a change in worker/ or js/origins.js
```

**A push to `main` deploys the site, but not the Worker.** GitHub Pages serves the repository root. The `CNAME` file holds the custom domain, so do not delete it. The served files must work as they are, with relative links.

`python3 -m http.server` sometimes drops connections when a page loads many files, and the page then stays on "Loading…". Reload before you look for a fault in the code.

## Architecture

### Pages

- `index.html` is the overview of the island, `shore.html?shore=north|south|west|east` is the full report for one shore, `method.html` explains the calculations, and `install.html` shows how to add the site to a Home Screen. Its pictures (`photos/install-*.webp`) are marked simulator screenshots of iOS 27 and Chrome on Android.
- The code for each page is in an inline module script in its HTML file. Only shared or testable code is in `js/`. The tests cover `js/` modules and do not open the pages, so check a page change in a browser.
- The header, the shore links and the settings icon are fixed HTML, and a small script in `shore.html` sets the shore's name, so that nothing moves between pages. `style.css` keeps the last page on the screen (`@view-transition`) until the new page loses its class `waiting`.
- Each "?" at the top of a box is a link to the method page, and `js/help.js` opens a short explanation in its place. Its texts must match the code too. The part after `#` in the link chooses the text.
- `js/dial.js` draws both swell compasses on a shore page: "Right now" and the one that follows the slider. `js/readings.js` has its calculations, and finds a free spot for each reading. `showDial` in `shore.html` draws both, so that they look the same: only the power scale differs. The swell lists show power too (`swellPower`), and `rank` puts the swell with the most power first. Energy in kJ is only for "Energy by period" and the comparison with normal. `js/trend.js` gives the small text and the curve of the power in "Right now" from buoy readings only, because the forecast power is often too low. Its lines move only while the compass is on the screen, and not with Reduce Motion.
- `js/breeze.js` gives the wind arrows and the words of the side their color: green (`--offshore`), red (`--onshore`) or purple (`--air`). Always show the word too, because some readers cannot tell the green from the red. The arrows on the maps and the wind chart stay in one color. Do not use orange, which is wind swell.
- `ideas/` holds designs for later. No page links to it, but GitHub Pages serves it.
- `js/shores.js` holds everything that differs between shores: buoy, wind stations, tide station, map area and place labels. The comment at its top explains each map field.
- The link preview tags in each page head are fixed text, because the apps that read them do not run JavaScript. `shore.html` has no `og:url`, because one address would send every shared shore link to the north shore.

### Data flow

1. `js/sources.js` defines the sources: `sourcesFor(shore)` for a shore page and `overviewSources(shores)` for the overview. Its `load…` functions download, and its `read…` functions turn a reply into page data. `js/parse.js` reads the raw text and binary formats.
2. `loadAll` calls the page's `show(data)` once at the start and again after each source answers. So `show` must work with any part of `data` missing. `data.pending` separates "Loading…" from "No data available."
3. A source that fails keeps its last value and adds a message to `data.errors`.
4. `js/store.js` keeps replies in IndexedDB: the PacIOOS waves and the forecast check for 2 hours, and the other page data for 1 hour, to show on the next visit until the new values arrive. When a source does not answer, `loadAll` uses values up to 24 hours old and sets `data.savedAt`, and `problemsOf` in `js/page.js` tells the reader. It must never hold warnings. When you change the shape of any page data, raise `VERSION` there.
5. `keepFresh` in `js/page.js` runs the load again every 10 minutes and when the reader returns to the page. On the overview, `preloadShores` in `js/sources.js` then saves the data of the four shore pages, so that the first tap on a shore shows it at once. It leaves out the warnings and the wave maps, and any value saved in the last 30 minutes.
6. `placeTimeline` in `js/page.js` moves the time slider in the page: at the bottom of the screen on a phone, above the content that it moves on a wider screen.
7. Boxes keep their space while their data loads, so that the page does not jump. `main` has the class `waiting` until the first `show`, `holdWarnings` keeps room for the warnings, and `style.css` sets minimum heights. After a layout change, check the layout shift score in Lighthouse.

The site must work without the Worker, so a new source must allow requests from other sites (CORS). The offshore buoys are the only exception. Surf warnings never go through the Worker. NDBC and NOMADS also carry the data of the buoys near Oahu and the forecast, but do not allow them. The Hawaii Department of Health does not either, so the Worker reads its brown water advisories, and safetoswimhawaii.com, an independent site that can change or stop, is only for when the Worker does not answer. The reply holds `at`, and `problemsOf` tells the reader when it is more than 2 hours old. The PacIOOS server is small: make one request at a time and keep the 2-hour cache. That is why the wind of the maps waits for the waves, and the Pacific map (`js/pacific.js`) waits for both, and loads only when the reader chooses it. Its wind and pressure, periods and power load last, after the waves and their directions.

### The Cloudflare Worker

The README has the steps of a request, a table of what each timer stores and for how long, and how to set the Worker up in another account. Keep that table right when you change `worker/helper.js` or `worker/wrangler.toml`.

- A reply comes from Cloudflare's cache, then from Workers KV (`KEPT`), then from the source. When the Worker fails, the browser asks the source itself (`helped` in `js/sources.js`). It rests the Worker for 10 minutes after a failure, but not after a 502, which means that only the source has a fault.
- Each route in `worker/helper.js` has `keep` (the time in the cache) and `load`. A route with `store` has a copy in KV, and a timer renews it. `scheduled` chooses the paths by the text of the schedule, so the schedules in `worker/wrangler.toml` and the constants `MAPS_TIMER` and `BUOYS_TIMER` must be the same.
- A copy of the tides stays for 7 days, because NOAA predicts them far ahead and its server can be down for hours. It covers more days than a page shows, and `readTidesNow` cuts it to those.
- The buoys are loaded on demand, so that they stay fresh. CDIP is sometimes down for an hour, so a timer also keeps the last readings of each CDIP buoy (`buoyCopies`), 3 hours apart to save space. The Worker gives that `copy` for all three parts of a buoy when CDIP fails or takes longer than 5 seconds, because a page waits 10. When the newest reading is more than 2 hours old, `loadBuoyFast` also asks CDIP itself, and `problemsOf` tells the reader its time.
- Cloudflare's cache in front of the Worker repeats each reply for some minutes (`keep`). A timer cannot fill that cache for all locations: we tried, and Honolulu did not see the copies.
- `js/origins.js` holds the addresses of these sources and the paths of the Worker. The browser and the Worker both import it. For a new source, add its address and path there, its route in `worker/helper.js`, and a call of `helped` in `js/sources.js`.
- The Worker answers only a fixed list of paths, made from `js/shores.js`. After a change to a buoy, a map area or `js/origins.js`, deploy the Worker before you push. Until then the pages get a 404 and use the source itself.
- The free plan allows 100,000 requests a day, also for replies from the cache, 1,000 KV writes a day (the timers use at most 888), 10 ms of processor time and 50 outside requests for each request or timer run. So the Worker must not change the grids, and the maps timer stores a quarter of the maps and tides in each run (`mapPaths`). All of them in one run took up to 31 ms. Cloudflare allows that now and then, but stops a Worker that does it all the time. To see the time, run `npx wrangler tail --format json` in `worker/`. A new timer can also bring the account above the 5 that the plan allows. It has 3 now.
- To try the Worker, run `npx wrangler dev --port 8797 --test-scheduled` in `worker/`. It has its own empty store, and http://localhost:8797/cdn-cgi/handler/scheduled?cron=25+*+*+*+* starts the timer with that schedule. To see the live copies, run `npx wrangler kv key list --binding KEPT --remote`.
- It needs no secrets, and gives the CORS header only to the sites in its `SITES` list. Its address is `HELPER` in `js/sources.js`, and `npm start` uses the live Worker too.
- When you change a reply of the Worker, deploy it so that the old pages still work, because readers can have an older copy of the site.
- `wrangler` in `package.json` is only for this deploy. The site must not import packages.

### Offshore buoys

- `js/offshore.js` turns the spectra into "On its way" on the North, West and East pages. On the East page it covers only north and northwest swell: buoys 51000, 51004, Pauwela and Hilo gave no reliable notice of trade wind swell, so do not add them. The swell bends around Oahu to reach the East and West sides, so their pages show the height expected at the shore's buoy (`afterWrap`), from a list of parts by direction in `offshore_share`. The lists were chosen on readings from 2023 and 2024, and checked on later ones. The North page shows the heights offshore. A shore shows it when it has an `offshore_share` in `js/shores.js`. Its settings were chosen on 45 days of readings, and `method.html` gives the results.
- The South page has a `samoa_share` instead. `expectedFromSamoa` moves 5 days of readings of the CDIP buoy in American Samoa ahead, band by band, because its swells need 3 to 4 days. It was chosen on the first half of the summer of 2026 and checked on the second half. In winter it often has nothing to show.
- `js/route.js` draws the small map with the way of each swell, and `js/islands.js` holds its outlines. The buoys near Kauai show what they measure now, so the swells on that map always sit near the buoy. Faint lines move from there to the shore, and stop off the screen and with Reduce Motion.
- When the Worker or NDBC does not answer, the page uses the saved values and tells the reader, as for every other source.

### Use without a connection

- `sw.js` keeps a copy of the site files, so that the site opens without a connection. It never handles weather data. It takes each page and its files from one copy. After a visit it compares the copy with the site, so a reader gets a new version on the next page or when they return to the app, not at once.
- **Add each new file to `FILES` in `sw.js`, and each new or changed photo with its size in bytes to `PHOTOS`.** A changed photo is downloaded again only when its size there changes. `test/copy.test.js` checks both lists.
- It is off at `localhost`, so that you always see your changes. To try it, open http://127.0.0.1:8051 instead. The built-in browser of the Claude app does not run it, so use Chrome.
- A browser that does not run `sw.js` keeps each file for up to 10 minutes, so after a deploy it can join a new page with old modules. Then a value that you just added to the page data is missing, so a page must not stop on that.
- Safari deletes the storage of a site that the reader has never tapped, so tap the page before you test there.

### Swells

- `js/swells.js` splits the buoy spectrum into swells with our own method. The forecast does not use the split, because NOAA's model already lists separate swells.
- The settings at the top of `js/swells.js` were chosen by comparison with many buoy readings. The comments there give the results. Do not tune them by eye.
- `js/normals.js` holds the past wave heights and energies of the four buoys by month. `node tools/normals.mjs` writes it from the CDIP archive, so do not edit it by hand. Run it again after a change to a buoy or to `totalEnergy`. `big_wave` in `js/shores.js` sets which waves the "Big waves" fact counts.
- Swell kinds are `main` (groundswell, 10 s or longer), `wind` (wind swell, 6 to 10 s) and `chop` (under 6 s).
- `js/outlook.js` finds swell events in the forecast, for the bars and sentences in "Next 7 days".

**`method.html` must match the code.** Every algorithm, formula and correction must be on it. What differs between shores goes in its section `shores`, and each formula in its section `formulas`. Tests search its text for the current settings, a worked example (`test/fixtures/`) and the sun times. When you change a setting or a calculation, update the page too. Change its "Last updated" date with it. The page has four parts: read the report, how we calculate it, accuracy and limits, and reference. Put how a chart, map or slider works in `read`, and each test result in the table of `accuracy` too, with what we did not test. Long tests and formulas go in a `<details>`. Give each section an `id` and a link in its contents list. The boxes of the report link to these ids, so keep them, and do not use an id that `style.css` or a report page already styles. A small script copies the list into the box that the button at the bottom opens on narrow screens.

### Units and theme

- Page data is in feet, miles and mph. Only `js/units.js` converts to the units that the reader chose, so format every displayed value with its functions. A chart also needs `scale` (`chartHeight` or `chartSpeed`) for its axis.
- `js/settings.js` sends a `unitschange` event, and each page redraws from the data it already has. Text that is set once, outside `show`, must be redrawn there too.
- Quoted National Weather Service text stays in feet, and so does `method.html`.
- `js/theme.js` is a plain script in the page head, so that the theme applies before the first paint. Colors are `light-dark()` variables in `style.css`. The maps are always dark.
- Wrap each use of `localStorage` in try/catch, because private browsing can block it.

### Maps

- Every map has a row of small maps below it, one for each view, that choose the view (`viewBoxes` in `js/views.js`). The main map and the small ones use the same drawing code. All maps share the kept view: `keepView` stores it and sends a `viewchange` event, so that the map keeps its view when the reader changes the area. On the maps, a curved line is always a wave, and an arrow is wind.
- The wind view of the Oahu map and the shore maps joins two PacIOOS forecasts, `oahu` and `hawaii` in `WIND_MODELS`. The first has more detail, but ends after 2 to 4 days. `layerAt` in `js/views.js` picks one for each time. All pages share one kept copy.
- Every map has 3-hour steps. For the Pacific, that is about 8 MB, so `js/pacific.js` loads it in four sets of 12-hour steps that start 3 hours apart (`OCEAN_SETS`). The first set has the step nearest to now and all layers. The others load when the slider needs them, with only the layers of the chosen view, until the reader taps the map. The map shows a set when it is complete, so that its colors, lines and labels have the same time.
- The map on the Oahu page has three areas: Oahu, "Islands" (`js/chain.js`) and "Pacific" (`js/pacific.js`). Oahu and "Islands" both use `showMap` in `index.html`. The Pacific has its own map in the same place, and the class `pacific` of `main` shows the one or the other (`.island-part`, `.ocean-part`). A hidden map has no width, so it must not draw or load. The three maps have the same shape, so that the page does not move: the Pacific leaves out 10 degrees of its data on each side for that. `chainSources` gives its data the same names and shapes as the data of Oahu. `index.html` imports the code of the last two areas only when the reader chooses them, and `inTurn` in `js/sources.js` keeps its requests apart from those of the Pacific map. The buttons sit on the top right corner of the map, so keep labels away from there. On a phone they are above the map.
- A tap on a map opens a box with the values at that place (`placeBox` in `js/views.js`). The names on the Oahu map are links and keep their own tap.
- The maps of Oahu show power, from the height and the average period of all waves × 1.2 (`ENERGY_TO_AVERAGE`, chosen on buoy readings). Do not use the period of the strongest waves for it, which was much less steady. They do not show energy, which was up to 4 times too high (`method.html` gives the numbers). The Pacific model lists the swell and the wind waves separately, so its power adds the two. The average period has its own small request, after the waves and the wind, so that the maps show as fast as without it. The boxes of the shores on the Oahu page show the power of all waves at the buoy (`power` in `readBuoy` and `readForecast`), which is not the power on the map. Power (kW/m) grows with height² × period, and the energy in one wave (kJ) with height² × period².
- `photos/` holds coastline photos that are transparent over the sea, so the wave colors show through. They were built once, and the script is not in this repository. A change to a shore's `photo` area needs a new photo.
- Label positions in `js/shores.js` and `index.html` were set by hand to avoid overlaps. After a change, check the labels in both units at phone and desktop widths.
