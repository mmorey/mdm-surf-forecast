# Oahu Swell

Live at https://oahuswell.com.

A static site that shows swell, wind and tide from public data for the north, south, west and east shores of Oahu. [method.html](method.html) explains the method and the sources.

## How it works

- `index.html` is the overview: a map of the waves around Oahu, around all main islands or across the Pacific, and the conditions on each shore. `shore.html` is the full report for one shore. Old `/?shore=` links go to it. `install.html` shows how to add the site to a Home Screen.
- The browser does the calculations: `js/swells.js` splits the buoy spectrum into swells, and `js/sources.js` loads the data.
- The browser loads wind, warnings and surf heights from the National Weather Service. GitHub Pages serves the site.
- The slow sources go through a small Cloudflare Worker, which keeps copies of them. [The Cloudflare Worker](#the-cloudflare-worker) explains it.
- `js/offshore.js` turns two NDBC buoys northwest of Kauai into "On its way" on the North, West and East pages. They show a northwest swell hours before it reaches Oahu. The South page uses the CDIP buoy in American Samoa, which sees a south swell 3 to 4 days early.
- When the overview has its own data, or after one second, it loads the data of the four shore pages (about 0.9 MB compressed), so that the first tap on a shore shows it at once. It leaves out the warnings, which must be new, and the wave and wind maps, which are large.
- PacIOOS runs a small server that times out when it gets about nine large requests at once. So the Worker asks for one map at a time, and a page asks PacIOOS itself only when the Worker does not answer. A shore page needs four replies: its waves, then two wind forecasts that all pages share, then the average periods for the power. The overview needs five more for the Pacific map, one after the other, and only when the reader chooses it and the page has its own waves and wind. `js/store.js` keeps the replies in the browser for 2 hours, also when the reader opens another page.
- `sw.js` keeps a copy of the site in the browser, so that it opens without a connection and shows the last report.
- `photos/` holds the coastline photos, the land outline of the Pacific map, the pictures for `install.html` and the link preview. The coastline photos were built once from the USGS tile cache. They are transparent over the sea, beyond about 220 m from the Census Bureau 1:500,000 coastline. The USGS export service can take 30 seconds or fail, so the page does not call it.
- `js/shores.js` lists the buoy, beach, wind stations, tide station and map for each shore. `?shore=south` (or `west`, `east`) picks one, and north is the default.
- `js/parse.js` reads the text formats and the binary PacIOOS grids.
- `js/waves.js` reads heights, directions and periods from the PacIOOS grid, and calculates the power, and `js/crests.js` draws the moving lines and wind arrows on the maps of Oahu. `js/views.js` holds the map views, the small maps that choose them, what the reader chose, and the box with the values where the reader taps. `js/moments.js` finds the swells and the wind at the time on a slider. `js/bands.js` colors the water by height, period or wind.
- `js/dial.js` draws the two swell compasses on a shore page, and `js/readings.js` finds a free spot for each reading on them. `js/route.js` draws the small map in "On its way". `js/islands.js` holds the island outlines for both, and for the map of all islands.
- `js/water.js` sorts the brown water advisories by shore.
- `js/check.js` compares the forecasts from 1, 3 and 5 days ago with the buoy. `js/normal.js` compares the buoy now with `js/normals.js`, which `node tools/normals.mjs` writes from the CDIP archive.
- `js/travel.js` calculates how swells travel for the Pacific map.
- `js/chain.js` holds the map of all main islands. It loads when the reader chooses "Islands" on the map of the overview, with three requests to PacIOOS (about 1.5 MB compressed): the waves, the wind and the power. `index.html` draws it with the same code as the map of Oahu.
- `js/pacific.js` draws the Pacific map on the overview, and loads when the reader chooses "Pacific". The NOAA AWS mirror has the same kind of data, but it sends about 430 KB for each moment in a format that needs a JPEG 2000 decoder. PacIOOS sends about 460 KB for a set of 12-hour steps. The map has 3-hour steps, in four such sets, and it loads the last three only when the slider needs them. The wave directions need a second, small request, because the server cannot thin out one field more than another. The periods for the colors are a third request (about 215 KB compressed), which goes after the wind and pressure unless the reader chooses the period. The power is one more request (about 1.5 MB, or 0.5 MB compressed), with a point every 2 degrees, because it needs four fields: the height and period of the swell and of the wind waves. `photos/pacific-land.svg` is the Natural Earth 1:110 million land outline from 120 to 290 degrees east and 58 south to 60 north.
- The Pacific map also has a "Wind and pressure" view. `js/storms.js` finds the pressure lines and the centers of lows and highs in the GFS weather model, which PacIOOS serves too. The browser asks for it (about 1.2 MB, or 0.8 MB compressed) after the waves and their directions, because a small map below the main one shows it.
- `js/page.js` holds what both pages share.
- `js/units.js` turns feet, miles and mph into the units that the reader chose. The rest of the code calculates in feet, miles and mph. `js/settings.js` is the settings box, and `js/theme.js` applies the chosen colors before the first paint. The browser keeps both choices.
- `js/outlook.js` finds the swell events in the forecast for the outlook. `js/days.js` splits the forecast into days. `js/sun.js` calculates sunrise and sunset.
- NDBC and NOMADS also carry the data of the buoys near Oahu and the forecast, but they do not allow browser requests. CDIP and the S3 bucket do, so the browser can use them without the Worker.

## The Cloudflare Worker

`worker/helper.js` is a small program on Cloudflare's servers, at `ndbc.matthew-morey.workers.dev`. It does two jobs:

- It keeps copies of the slow sources, so that the pages open faster and still work when a source is down.
- It passes on two sources that do not allow browser requests: NDBC and the Department of Health.

A request takes these steps, and stops at the first one that has an answer:

1. **Cache:** Cloudflare repeats a recent reply from its location near the reader.
2. **Store:** the Worker reads the copy in Workers KV, a store that all locations share.
3. **Source:** the Worker asks the source itself.
4. **Browser:** when the Worker fails, the browser asks the source itself. Only the two NDBC buoys have no such way. For the brown water advisories, the browser asks Safe to Swim Hawaii, an independent site.

For the CDIP buoys, the Worker asks the source before the store, so that the readings are new. It uses the copy only when CDIP fails or takes longer than 5 seconds.

Timers fill the store:

| Data | Source | Timer | Copy lasts | Cache |
| --- | --- | --- | --- | --- |
| Swell forecasts | NOAA's public S3 bucket | Every 30 minutes | 6 hours | 10 minutes |
| Brown water advisories | Hawaii Department of Health | Every 30 minutes | 24 hours | 5 minutes |
| Maps of waves, wind and pressure | PacIOOS | A quarter every 30 minutes, so each one every 2 hours | 12 hours | 30 minutes |
| Tides | NOAA CO-OPS | With the maps | 7 days | 6 hours |
| Buoys near Oahu | CDIP | Every hour, only for when CDIP is down | 24 hours | 5 minutes |
| Buoy in American Samoa | CDIP | Every hour, only for when CDIP is down | 24 hours | 30 minutes |
| Two buoys northwest of Kauai | NDBC | None | No copy | 5 minutes |

After the cache time, Cloudflare can give the old reply once more for the same time, while it gets a new one.

The surf warnings, the surf heights, the wind at the stations and the wind forecast never go through the Worker. The browser gets them from the National Weather Service.

The files that belong to it:

- `worker/helper.js` has the paths, the timers and the times in the table.
- `worker/wrangler.toml` has the name, the schedule of the timers, the cache and the store (`KEPT`).
- `js/origins.js` has the addresses of the sources and the paths of the Worker. The browser uses it too, so that both ask for the same data.
- `js/sources.js` has the address of the Worker (`HELPER`), and asks the source when the Worker fails (`helped`).

It fits in Cloudflare's free plan. The closest limits are the 1,000 writes to the store a day, of which the timers use at most 888, and 10 ms of processor time for each run. The plan also allows 100,000 requests a day.

To set it up in another Cloudflare account:

1. Sign in with `npx wrangler login`.
2. In `worker/`, make a store with `npx wrangler kv namespace create KEPT`, and put its id in `wrangler.toml`.
3. Put the address of your site in `SITES` in `helper.js`. Other sites cannot read the replies in a browser.
4. Deploy with `npx wrangler deploy`, and put the address that it shows in `HELPER` in `js/sources.js`.

The timers fill the store in the next 2 hours. Until then, the Worker asks the sources itself.

## Run it locally

The site has no dependencies and no build step. Node 20 or later is needed for the tests only, and `npm install` only to deploy the Worker.

```sh
npm start   # http://localhost:8051
npm test
```

The local site uses the live Worker.

## Deploy

A push to `main` deploys the site to GitHub Pages. It does not deploy the Worker. After a change in `worker/` or `js/origins.js`, or to a buoy or a map area in `js/shores.js` or `js/offshore.js`, deploy the Worker before you push:

```sh
npx wrangler login    # once, with the Cloudflare account that has the Worker
cd worker && npx wrangler deploy
```

The settings of the Worker are in `worker/wrangler.toml`, and it needs no secrets. A new timer can need some minutes to start. `npx wrangler rollback` brings back the version before.
