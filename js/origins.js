// The addresses of the slow sources. The browser and our helper (worker/helper.js) both use this file, so that they ask for the same data.
import { MOMENTS } from "./parse.js";

const CDIP = "https://thredds.cdip.ucsd.edu/thredds/dodsC/cdip/realtime";
const WAVE_MODEL = "https://noaa-gfs-bdp-pds.s3.amazonaws.com";
const OCEAN_MODEL = "https://pae-paha.pacioos.hawaii.edu/erddap/griddap/ww3_global.dods";
const WEATHER_MODEL = "https://pae-paha.pacioos.hawaii.edu/erddap/griddap/ncep_global.dods";
const ISLANDS_MODEL = "https://pae-paha.pacioos.hawaii.edu/erddap/griddap/ww3_hawaii.dods";
const NEARSHORE_MODEL = "https://pae-paha.pacioos.hawaii.edu/erddap/griddap/swan_oahu.dods";
/** The open advisories of the Department of Health for all islands. It does not allow browser requests. */
export const HEALTH_DEPARTMENT = "https://eha-cloud.doh.hawaii.gov/cwb/api/json/reply/GetEvents?status=Open";
const HOUR = 36e5;
const READINGS_PER_HOUR = 2;
const WATER_READINGS = 6;
export const HISTORY_HOURS = 48;

/** Part of a buoy's history: `hours` back from now, and every how many readings. */
// One recent reading is enough for the overview. A few more allow for readings that the buoy marks as bad.
export const LATEST = { hours: 3, every: 1 };
export const HISTORY = { hours: HISTORY_HOURS, every: 1 };
// The slider on the overview moves 3 hours at a time, and a full history of 4 buoys is 1.5 MB.
export const THINNED = { hours: HISTORY_HOURS, every: 3 * READINGS_PER_HOUR };

/** A swell of 13 seconds, the shortest that we follow, takes almost 5 days from Samoa. */
export const FROM_SAMOA = { hours: 5 * 24, every: 3 * READINGS_PER_HOUR };

/** West, south, east, north in degrees. */
export const ISLAND = [-158.35, 21.2, -157.605, 21.75];
/** The Pacific in degrees east: west, south, east, north. */
export const PACIFIC = [120, -58, 290, 60];
const OCEAN_STEP_HOURS = 12;
/** Every 3 hours of the Pacific would be 8 MB. So a request takes every fourth step, and the next three starts have the steps between. */
export const OCEAN_SETS = OCEAN_STEP_HOURS / 3;

const lastRows = (contents, time, back, every = 1) => {
  const count = Number(contents.match(new RegExp(`${time}\\[${time} = (\\d+)\\]`))?.[1]);
  return count ? `[${Math.max(0, count - 1 - back)}:${every}:${count - 1}]` : null;
};

export async function buoyText(cdip, { hours, every }, read) {
  const file = `${CDIP}/${cdip}p1_rt.nc`, contents = await read(`${file}.dds`);
  const rows = lastRows(contents, "waveTime", hours * READINGS_PER_HOUR, every), waterRows = lastRows(contents, "sstTime", WATER_READINGS);
  const grids = ["waveEnergyDensity", ...MOMENTS].map(name => `${name}.${name}${rows}`);
  return read(`${file}.ascii?waveTime${rows},waveFlagPrimary${rows},waveFrequency,${grids}${waterRows ? `,sstFlagPrimary${waterRows},sstSeaSurfaceTemperature${waterRows}` : ""}`);
}

/** Only the total wave height, which is a much smaller request than the spectra. */
export async function heightsText(cdip, hours, read) {
  const file = `${CDIP}/${cdip}p1_rt.nc`, rows = lastRows(await read(`${file}.dds`), "waveTime", hours * READINGS_PER_HOUR);
  return read(`${file}.ascii?${["waveTime", "waveFlagPrimary", "waveHs"].map(name => name + rows)}`);
}

/** The high and low tides at a station. They cover 7 days more than a page shows, so that a kept reply of a week ago is still enough. */
export const TIDES_KEPT_DAYS = 7;
export function tideUrl(id, now) {
  const day = offset => new Date(now + offset * 24 * HOUR).toISOString().slice(0, 10).replaceAll("-", "");
  return "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?" + new URLSearchParams({ product: "predictions", interval: "hilo",
    datum: "MLLW", units: "english", time_zone: "gmt", format: "json", station: id, begin_date: day(-4), end_date: day(9 + TIDES_KEPT_DAYS) });
}

/** The newest forecast bulletin at `now`. `read` must throw an error with the `status` of the reply. */
export async function bulletinText(ndbc, read, now) {
  const run = 6 * HOUR;
  for (let back = 0; back < 6; back++) {
    const [day, hour] = new Date((Math.floor(now / run) - back) * run).toISOString().replaceAll("-", "").split(/[T:]/);
    try {
      return await read(`${WAVE_MODEL}/gfs.${day}/${hour}/wave/station/bulls.t${hour}z/gfswave.${ndbc}.bull`);
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }
  throw new Error("no recent forecast bulletin found");
}

const toSecond = t => new Date(t).toISOString().slice(0, 19);

/** Height, and the direction and period of the strongest waves. */
export const WAVE_NAMES = ["shgt", "pdir", "pper"];
const STEP_HOURS = 3;
// Every area must have the same steps at any time of download, or two maps show different hours for the same moment.
const stepsFrom = now => Math.floor(now / HOUR / STEP_HOURS) * STEP_HOURS * HOUR - HISTORY_HOURS * HOUR;
/** The nearshore model has a point every 0.005 degrees, and we take every second one, or fewer with a larger `every`. */
export function wavesUrl([west, south, east, north], names, now, every = 2) {
  const from = toSecond(stepsFrom(now));
  const rows = `[(${from}Z):${STEP_HOURS}:(last)][(0.0)][(${south}):${every}:(${north})][(${360 + west}):${every}:(${360 + east})]`;
  return `${NEARSHORE_MODEL}?${names.map(name => name + rows)}`;
}

/** The average period of all waves, for the power. It changes little from point to point, so fewer points keep the reply small. */
export const averagePeriodUrl = (area, now) => wavesUrl(area, ["mper"], now, 4);

/** The wind forecasts of PacIOOS. The one for Oahu has more detail, but ends after 2 to 4 days. Both cover the same area, which is larger than every map. */
export const WIND_MODELS = { oahu: { id: "wrf_oa", every: 2 }, hawaii: { id: "wrf_hi", every: 1 } };
const WIND_AREA = [-158.575, 21.06, -157.45, 21.915];
export function windUrl(model, now) {
  const { id, every } = WIND_MODELS[model], [west, south, east, north] = WIND_AREA;
  const rows = `[(${toSecond(stepsFrom(now))}Z):${STEP_HOURS}:(last)][(${south}):${every}:(${north})][(${west}):${every}:(${east})]`;
  return `https://pae-paha.pacioos.hawaii.edu/erddap/griddap/${id}.dods?${["Uwind", "Vwind"].map(name => name + rows)}`;
}

/** All main islands: west, south, east, north. */
const CHAIN = [-161, 18, -154, 23];
/** The wave model of all islands has a point every 0.05 degrees, and the wind model about every 0.06. */
export const CHAIN_FIELDS = { waves: { names: ["Thgt", "Tdir", "Tper"], every: 2 }, wind: { names: ["Uwind", "Vwind"], every: 3 }, power: { names: ["shgt", "sper", "whgt", "wper"], every: 3 } };
export function chainUrl(fields, now) {
  const { names, every } = CHAIN_FIELDS[fields], [west, south, east, north] = CHAIN, time = `[(${toSecond(stepsFrom(now))}Z):${STEP_HOURS}:(last)]`;
  const [model, rows] = fields === "wind" ? [`https://pae-paha.pacioos.hawaii.edu/erddap/griddap/${WIND_MODELS.hawaii.id}.dods`, `${time}[(${south}):${every}:(${north})][(${west}):${every}:(${east})]`]
    : [ISLANDS_MODEL, `${time}[(0.0)][(${south}):${every}:(${north})][(${360 + west}):${every}:(${360 + east})]`];
  return `${model}?${names.map(name => name + rows)}`;
}

/** The first time on the Pacific map. Readers in the same 3 hours ask for the same times, so one kept reply serves them all. The steps from here include the one nearest to `now`, which the map of Oahu shows too. */
export const oceanStart = now => stepsFrom(now + STEP_HOURS / 2 * HOUR);

/** The ocean model has a point every half degree and every hour. We take every second point for the heights, and one every 4 degrees for the directions. The detailed periods are only for the colors. The power needs the height and period of the swell and of the wind waves, so it has fewer points.
 * The server cannot thin out one field more than another in the same request. */
export const OCEAN_FIELDS = { heights: { names: ["Thgt"], every: 2 }, directions: { names: ["Tdir", "Tper"], every: 8 }, periods: { names: ["Tper"], every: 2 }, power: { names: ["shgt", "sper", "whgt", "wper"], every: 4 }, storms: { names: ["ugrd10m", "vgrd10m", "prmslmsl"], every: 4 } };
const WEATHER_STEP_HOURS = 3;
export function oceanUrl(fields, start) {
  const { names, every } = OCEAN_FIELDS[fields], [west, south, east, north] = PACIFIC;
  if (fields === "storms") {
    // The weather model lists its latitudes from north to south, and has a time every 3 hours.
    const part = `[(${toSecond(start)}Z):${OCEAN_STEP_HOURS / WEATHER_STEP_HOURS}:(last)][(${north}):${every}:(${south})][(${west}):${every}:(${east})]`;
    return `${WEATHER_MODEL}?${names.map(name => name + part)}`;
  }
  const rows = `[(${toSecond(start)}Z):${OCEAN_STEP_HOURS}:(last)][(0.0)][(${south}):${every}:(${north})][(${west}):${every}:(${east})]`;
  return `${OCEAN_MODEL}?${names.map(name => name + rows)}`;
}

/** The addresses at our helper. */
export const helperPath = {
  buoy: (cdip, { hours, every }) => `/buoy/${cdip}/${hours}/${every}`,
  tide: id => `/tide/${id}`,
  forecast: ndbc => `/forecast/${ndbc}`,
  waves: area => `/waves/${area}`,
  averagePeriod: area => `/average-period/${area}`,
  wind: model => `/wind/${model}`,
  chain: fields => `/islands/${fields}`,
  ocean: (fields, start) => `/pacific/${fields}/${start / HOUR}`,
  offshore: id => `/${id}`,
  brownWater: "/brown-water",
};
