import { NORMALS, SHARES } from "./normals.js";

export const sinceYear = cdip => NORMALS[cdip].since;

/** The largest share of past readings, in the same month at this buoy, that `value` is higher than. `name` is "height" or "energy", and `month` is 0 for January. */
export function higherThan(cdip, name, month, value) {
  const above = NORMALS[cdip][name][month].findLastIndex(limit => value >= limit);
  return above < 0 ? 0 : SHARES[above];
}

export function describeNormal(share, monthName) {
  const readings = `${monthName} readings`;
  if (share >= 60) return `Above ${share}% of ${readings}`;
  if (share >= 40) return `Close to normal for ${monthName}`;
  return `Below ${95 - share}% of ${readings}`;
}

/** The estimate comes from one half hour of waves, so it gets no more digits than it deserves. */
export const roughCount = count => count < 1 ? "Fewer than 1" : `About ${count < 10 ? Math.round(count) : Math.round(count / 5) * 5}`;
