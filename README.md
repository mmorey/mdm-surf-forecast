# North Shore, Oahu surf report

A static page that shows swell, wind and tide from public United States government data. [method.html](method.html) explains the method and the sources.

## How it works

- The browser does the calculations: `js/swells.js` splits the buoy spectrum into swells, and `js/sources.js` loads the data.
- Wind (National Weather Service) and tide (NOAA CO-OPS) load directly in the browser.
- The buoy (NDBC) and wave model (NOMADS) servers do not allow browser requests. The `Update NOAA data` workflow copies their data to `buoy.json` and `forecast.json` on the `data` branch, and the page reads those files from `raw.githubusercontent.com`.
- The workflow replaces the single commit on the `data` branch each time, so the repository does not grow.

## Run it locally

Node 20 or later is needed for the tests only.

```sh
npm start   # http://localhost:8051
npm test
node scripts/update-data.js data   # try the copy step; writes to ./data
```
