import { stamp } from "./parse.js";
import { SHORES } from "./shores.js";

const MAX_NAMED = 3;
const SOURCE = { name: "Hawaii Department of Health", href: "https://eha-cloud.doh.hawaii.gov/cwb/" };

export const plain = text => (text ?? "").normalize("NFD").replace(/[\u0300-\u036f'`‘’ʻʼ]/g, "").toLowerCase();

const advisory = ({ place, title, everywhere, posted, cause }) => ({ place: place || title.replace(/^Brown Water Advisory,? (at |for )?/, ""), everywhere,
  posted: stamp(`${posted.slice(0, 19)}Z`), cause: cause?.trim().replace(/\.$/, "") || null });
const isOpen = ({ type, status }) => type === "Brown Water Advisory" && status === "Open";

/** The advisories for Oahu, from the reply of the Department of Health. Only the fields that we show, because the reply also names its staff. */
export function readHealthDepartment({ list }) {
  if (!Array.isArray(list)) throw new Error("no advisories from the Department of Health");
  return list.filter(e => isOpen(e) && (e.isStatewide || plain(e.island?.cleanName) === "oahu"))
    .map(e => advisory({ place: e.locationName, title: e.title, everywhere: e.isStatewide || e.isIslandWide, posted: e.postedDate, cause: e.cause }));
}

/** The same advisories, from the reply of Safe to Swim Hawaii. */
export function readSafeToSwim({ dohReachable, active }) {
  if (dohReachable !== true || !Array.isArray(active)) throw new Error("no advisories from the Department of Health");
  return active.filter(a => isOpen(a) && (a.statewide || plain(a.island) === "oahu"))
    .map(a => advisory({ place: a.location, title: a.title, everywhere: a.statewide || a.islandWide, posted: a.issuanceDate, cause: a.cause }));
}

/** The shores that an advisory names, as free text such as "Ka'ena Point to Waialua". Every shore when we do not know the place, so that no advisory is lost. */
export function shoresOf({ place, everywhere }) {
  const all = Object.values(SHORES), text = plain(place);
  if (everywhere) return all.map(({ key }) => key);
  const sides = /\b(shores?|side|coast)\b/.test(text);
  const named = all.filter(({ key, coast }) => sides && text.includes(key) || new RegExp(`\\b(${coast.join("|")})\\b`).test(text));
  return (named.length ? named : all).map(({ key }) => key);
}

/** One warning for all the open advisories on a shore, or on the island when `key` is null. `day` writes a date. */
export function waterWarnings({ list }, key, day) {
  const found = list.filter(advisory => !key || shoresOf(advisory).includes(key));
  if (!found.length) return [];
  const names = [...new Set(found.map(({ place }) => place))], more = names.length - MAX_NAMED;
  const where = found.some(({ everywhere }) => everywhere) ? "for all of Oahu"
    : `at ${more > 0 ? `${names.slice(0, MAX_NAMED).join(", ")} and ${more} more` : names.join(", ").replace(/, ([^,]*)$/, " and $1")}`;
  return [{ event: "Brown Water Advisory", starts: null, ends: null, where, source: SOURCE,
    text: [...found.map(({ place, everywhere, posted, cause }) => `${everywhere ? "All of Oahu" : place}: posted ${day(posted)}.${cause ? ` Cause: ${cause}.` : ""}`),
      "The Department of Health says to stay out of water that looks brown or murky. After a storm it can hold more pollutants than normal. Wait 48 to 72 hours after the rain stops."] }];
}
