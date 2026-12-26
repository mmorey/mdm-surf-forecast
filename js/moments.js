const MEASURED_WITHIN = 1.5 * 36e5;

export const timed = rows => (rows ?? []).map(h => ({ ...h, t: Date.parse(h.time) }));
export const nearest = (rows, t) => rows.reduce((best, h) => !best || Math.abs(h.t - t) < Math.abs(best.t - t) ? h : best, null);
/** The forecast starts before the newest reading, so keep only the part that comes later. */
export const after = (rows, past) => rows.filter(h => !past.length || h.t > past.at(-1).t);

export function moments({ buoy, forecast }) {
  const past = timed(buoy?.history).map(h => ({ ...h, source: "measured" }));
  return [...past, ...after(timed(forecast?.hours), past).map(h => ({ ...h, source: "forecast" }))];
}

export function forecastWind(wind_forecast, t) {
  const hour = timed(wind_forecast?.hours).findLast(h => h.t <= t);
  return hour ? { ...hour, source: "forecast" } : null;
}

export function windAt({ station, wind, wind_forecast }, t, now = Date.now()) {
  const reading = nearest(timed(wind?.history), t);
  if (reading && Math.abs(reading.t - t) <= MEASURED_WITHIN && t <= now) return { ...reading, source: `at ${station.winds[0].name}` };
  return forecastWind(wind_forecast, t);
}
