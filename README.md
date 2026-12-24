# Oahu surf report

Live at https://oahuswell.com.

A static site that shows swell, wind and tide from public data for the north, south, west and east shores of Oahu. [method.html](method.html) explains the method and the sources.

## How it works

- `index.html` is the overview: a map of the whole island with moving waves and a card for each shore. `shore.html` is the full report for one shore. Old `/?shore=` links go to it.
- The browser does the calculations: `js/swells.js` splits the buoy spectrum into swells, and `js/sources.js` loads the data.
- The browser loads everything directly: the buoy spectra from CDIP, the wave model bulletin from NOAA's public S3 bucket, wind, warnings and surf heights from the National Weather Service, tide from NOAA CO-OPS and the waves on the maps from PacIOOS. There is no server and no scheduled job.
- PacIOOS runs a small server that times out when it gets about nine large requests at once. Each page makes one request and keeps the reply for 2 hours.
- `photos/` holds the coastline photos, built once from the USGS tile cache. They are transparent over the sea, beyond about 220 m from the Census Bureau 1:500,000 coastline. The USGS export service can take 30 seconds or fail, so the page does not call it.
- `js/shores.js` lists the buoy, beach, wind stations, tide station and map for each shore. `?shore=south` (or `west`, `east`) picks one, and north is the default.
- `js/parse.js` reads the text formats and the binary PacIOOS grids.
- `js/waves.js` reads heights and directions from the PacIOOS grid, and `js/crests.js` draws the moving lines on the overview. `js/bands.js` colors the water in the wave heights view.
- `js/page.js` holds what both pages share.
- `js/units.js` turns feet, miles and mph into the units that the reader chose. The rest of the code calculates in feet, miles and mph. `js/settings.js` is the settings box, and `js/theme.js` applies the chosen colors before the first paint. The browser keeps both choices.
- `js/outlook.js` finds the swell events in the forecast and writes the outlook. `js/sun.js` calculates sunrise and sunset.
- NDBC and NOMADS carry the same buoy and forecast data, but they do not allow browser requests.

## Run it locally

Node 20 or later is needed for the tests only.

```sh
npm start   # http://localhost:8051
npm test
```
