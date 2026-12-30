const HOUR = 36e5, DAY = 24 * HOUR;
// Hawaii has no daylight saving time, so every day is 24 hours long.
const HAWAII = -10 * HOUR;
export const midnight = t => t - ((t + HAWAII) % DAY + DAY) % DAY;
const weekday = t => new Date(t + HAWAII).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });

/** The surf height period that covers time `t`, or null. "Tonight" runs until 6 AM of the next day. */
export function surfAt({ issued, periods }, t) {
  const today = midnight(Date.parse(issued));
  return periods.find(({ day, half }) => {
    if (day === "Tonight") return half === "PM" ? t >= today + 12 * HOUR && t < today + DAY : t >= today + DAY && t < today + 30 * HOUR;
    const start = day === "Today" ? today : [1, 2, 3, 4, 5, 6, 7].map(n => today + n * DAY).find(d => weekday(d) === day);
    const from = start + (half === "PM" ? 12 * HOUR : 0);
    return t >= from && t < from + 12 * HOUR;
  }) ?? null;
}

// The most clouds, in percent, for each word. The first two match the National Weather Service's own hourly forecast, and the rest follow its scale.
const SKIES = [[25, "Sunny"], [50, "Mostly sunny"], [69, "Partly sunny"], [87, "Mostly cloudy"], [100, "Cloudy"]];
/** The daytime name for a sky with this share of clouds, in percent. */
export const skyName = clouds => SKIES.find(([most]) => clouds <= most)[1];
/** The chance to the nearest 5%, because the forecast is not more exact than that. */
export const rainText = chance => `rain\u00a0${chance < 5 ? "under\u00a05" : Math.round(chance / 5) * 5}%`;

/** Name, hour of the forecast it shows, and hour when it is over. */
const PARTS = [["Morning", 7, 12], ["Afternoon", 13, 17], ["Evening", 17, 20]];
const DAYS = 7;
/** The days that the forecast still covers, each with the parts that are not over and the biggest swell in them, in feet. */
export function dayParts(hours, now) {
  const days = new Map();
  for (const h of hours) {
    const t = Date.parse(h.time), date = midnight(t), part = PARTS.find(([, hour]) => t === date + hour * HOUR);
    if (!part || date + part[2] * HOUR <= now) continue;
    const day = days.get(date) ?? { date, biggest: 0, parts: [] };
    days.set(date, day);
    day.parts.push({ name: part[0], t, hour: h });
    day.biggest = Math.max(day.biggest, ...h.swells.filter(s => s.kind !== "chop").map(s => s.height));
  }
  return [...days.values()].filter(d => d.parts.length).slice(0, DAYS);
}
