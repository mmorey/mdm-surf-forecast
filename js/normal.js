import { NORMALS, SHARES } from "./normals.js";

export const sinceYear = cdip => NORMALS[cdip].since;

/** The largest share of past readings, in the same month at this buoy, that `value` is higher than. `name` is "height" or "energy", and `month` is 0 for January. */
export function higherThan(cdip, name, month, value) {
  const above = NORMALS[cdip][name][month].findLastIndex(limit => value >= limit);
  return above < 0 ? 0 : SHARES[above];
}

/** The table has steps of 5%, so the text says "about". */
export function describeNormal(share) {
  if (share === 99) return "Higher than 99%";
  if (share >= 60) return `Higher than about ${share}%`;
  if (share >= 40) return "Close to normal";
  return `Lower than about ${95 - share}%`;
}

/** The estimate comes from one half hour of waves, so it gets no more digits than it deserves. */
export const roughCount = count => count < 1 ? "Fewer than 1" : `About ${count < 10 ? Math.round(count) : Math.round(count / 5) * 5}`;
