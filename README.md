# Oahu surf report

A static page that shows swell, wind and tide from public data for the north, south, west and east shores of Oahu. [method.html](method.html) explains the method and the sources.

## How it works

- The browser does the calculations: `js/swells.js` splits the buoy spectrum into swells, and `js/sources.js` loads the data.
- The browser loads everything directly: the buoy spectra from CDIP, the wave model bulletin from NOAA's public S3 bucket, wind, warnings and surf heights from the National Weather Service and tide from NOAA CO-OPS. There is no server and no scheduled job.
- `photos/` holds the coastline photos, built once from the USGS tile cache. The USGS export service can take 30 seconds or fail, so the page does not call it.
- `js/shores.js` lists the buoy, beach, wind stations, tide station and map for each shore. `?shore=south` (or `west`, `east`) picks one, and north is the default.
- `js/parse.js` reads the two text formats.
- `js/outlook.js` finds the swell events in the forecast and writes the outlook. `js/sun.js` calculates sunrise and sunset.
- NDBC and NOMADS carry the same buoy and forecast data, but they do not allow browser requests.

## Run it locally

Node 20 or later is needed for the tests only.

```sh
npm start   # http://localhost:8051
npm test
```
