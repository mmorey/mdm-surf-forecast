# AGENTS.md

This file provides guidance to coding agents when working with code in this repository.

Surf report for Oahu, live at https://oahuswell.com. It is a static site in plain HTML, CSS and JavaScript modules: no dependencies, no build step, no linter, no server.

## Commands

```sh
npm start                                                # http://localhost:8051
npm test                                                 # all tests (Node 20 or later)
node --test test/swells.test.js                          # one file
node --test --test-name-pattern="crosses north" test/swells.test.js   # one test
```

**A push to `main` deploys the site.** GitHub Pages serves the repository root. The `CNAME` file holds the custom domain, so do not delete it. The served files must work as they are, with relative links.

`python3 -m http.server` sometimes drops connections when a page loads many files, and the page then stays on "Loading…". Reload before you look for a fault in the code.

## Architecture

### Pages

- `index.html` is the overview of the island, `shore.html?shore=north|south|west|east` is the full report for one shore, `method.html` explains the calculations, and `install.html` shows how to add the site to a Home Screen. Its pictures (`photos/install-*.webp`) are marked simulator screenshots of iOS 27 and Chrome on Android.
- The code for each page is in an inline module script in its HTML file. Only shared or testable code is in `js/`. The tests cover `js/` modules and do not open the pages, so check a page change in a browser.
- `js/shores.js` holds everything that differs between shores: buoy, wind stations, tide station, map area and place labels. The comment at its top explains each map field.
- The link preview tags in each page head are fixed text, because the apps that read them do not run JavaScript. `shore.html` has no `og:url`, because one address would send every shared shore link to the north shore.

### Data flow

1. `js/sources.js` defines the sources: `sourcesFor(shore)` for a shore page and `overviewSources(shores)` for the overview. Its `load…` functions download, and its `read…` functions turn a reply into page data. `js/parse.js` reads the raw text and binary formats.
2. `loadAll` calls the page's `show(data)` once at the start and again after each source answers. So `show` must work with any part of `data` missing. `data.pending` separates "Loading…" from "No data available."
3. A source that fails keeps its last value and adds a message to `data.errors`.
4. `js/store.js` keeps replies in IndexedDB: the PacIOOS waves and the forecast check for 2 hours, and the other page data for 1 hour, to show on the next visit until the new values arrive. It must never hold warnings. When you change the shape of any page data, raise `VERSION` there.
5. `keepFresh` in `js/page.js` runs the load again every 10 minutes and when the reader returns to the page.
6. `placeTimeline` in `js/page.js` moves the time slider in the page: at the bottom of the screen on a phone, above the content that it moves on a wider screen.
7. Boxes keep their space while their data loads, so that the page does not jump. `main` has the class `waiting` until the first `show`, `holdWarnings` keeps room for the warnings, and `style.css` sets minimum heights. After a layout change, check the layout shift score in Lighthouse.

Every source loads directly in the browser, so a new source must allow requests from other sites (CORS). NDBC and NOMADS carry the same buoy and forecast data but do not allow them. The Hawaii Department of Health does not either, so its brown water advisories come through safetoswimhawaii.com, an independent site that can change or stop. The PacIOOS server is small: make one request at a time and keep the 2-hour cache. That is why the Pacific map (`js/pacific.js`) waits for the page data and for the reader to scroll near it.

### Swells

- `js/swells.js` splits the buoy spectrum into swells with our own method. The forecast does not use the split, because NOAA's model already lists separate swells.
- The settings at the top of `js/swells.js` were chosen by comparison with many buoy readings. The comments there give the results. Do not tune them by eye.
- Swell kinds are `main` (groundswell, 10 s or longer), `wind` (wind swell, 6 to 10 s) and `chop` (under 6 s).
- `js/outlook.js` finds swell events in the forecast, for the bars and sentences in "Next 7 days".

**`method.html` must match the code.** Tests search its text for the current settings, a worked example (`test/fixtures/`) and the sun times. When you change a setting or a calculation, update the page too.

### Units and theme

- Page data is in feet, miles and mph. Only `js/units.js` converts to the units that the reader chose, so format every displayed value with its functions. A chart also needs `scale` (`chartHeight` or `chartSpeed`) for its axis.
- `js/settings.js` sends a `unitschange` event, and each page redraws from the data it already has. Text that is set once, outside `show`, must be redrawn there too.
- Quoted National Weather Service text stays in feet, and so does `method.html`.
- `js/theme.js` is a plain script in the page head, so that the theme applies before the first paint. Colors are `light-dark()` variables in `style.css`. The maps are always dark.
- Wrap each use of `localStorage` in try/catch, because private browsing can block it.

### Maps

- Both pages have two map views and a small preview that swaps them. The main map and the preview use the same drawing code at two sizes.
- `photos/` holds coastline photos that are transparent over the sea, so the wave colors show through. They were built once, and the script is not in this repository. A change to a shore's `photo` area needs a new photo.
- Label positions in `js/shores.js` and `index.html` were set by hand to avoid overlaps. After a change, check the labels in both units at phone and desktop widths.
