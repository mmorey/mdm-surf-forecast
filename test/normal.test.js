import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { describeNormal, higherThan, roughCount } from "../js/normal.js";
import { NORMALS, SHARES } from "../js/normals.js";
import { SHORES } from "../js/shores.js";
import { bandDetails, energyKj, totalEnergy, wavesPerHour } from "../js/swells.js";

const DECEMBER = 11, JULY = 6;
const page = readFileSync(new URL("../method.html", import.meta.url), "utf8");

test("every buoy has rising limits for every month", () => {
  for (const { buoy } of Object.values(SHORES)) for (const name of ["height", "energy"]) {
    const months = NORMALS[buoy.cdip][name];
    assert.equal(months.length, 12);
    for (const limits of months) assert.ok(limits.length === SHARES.length && limits.every((v, i) => !i || v >= limits[i - 1]));
  }
});

test("a reading is compared with the same month", () => {
  const at = feet => describeNormal(higherThan("106", "height", DECEMBER, feet), "December");
  assert.equal(at(30), "Above 99% of December readings");
  assert.equal(at(10.8), "Above 90% of December readings");
  assert.equal(at(6.8), "Close to normal for December");
  assert.equal(at(1), "Below 95% of December readings");
  assert.ok(higherThan("106", "energy", JULY, 800) > higherThan("106", "energy", DECEMBER, 800));
});

test("total energy adds the bands with their own periods", () => {
  assert.equal(totalEnergy([{ height: 3, period: 8 }, { height: 4, period: 16 }]), energyKj(3, 8) + energyKj(4, 16));
});

test("big waves follow the Rayleigh distribution and skip short periods", () => {
  const swell = { height: 6, period: 12 };
  assert.ok(Math.abs(wavesPerHour([swell, { height: 9, period: 7 }], 6, 10) - 300 * Math.exp(-2)) < 1e-9);
  assert.equal(wavesPerHour([{ height: 9, period: 7 }], 6, 10), 0);
  assert.deepEqual([0.4, 3.4, 9.7, 43].map(roughCount), ["Fewer than 1", "About 3", "About 10", "About 45"]);
});

test("a period of exactly 10 seconds counts as groundswell", () => {
  const [band] = bandDetails([0.1, 0.11], [1, 0], [0, 0]);
  assert.ok(wavesPerHour([band], 1, 10) > 0);
});

test("the method page has the middle of the past readings and the counted heights", () => {
  const middle = SHARES.indexOf(50), text = (cdip, month) => `${NORMALS[cdip].height[month][middle]} ft, ${NORMALS[cdip].energy[month][middle]} kJ`;
  for (const { buoy, big_wave } of Object.values(SHORES)) {
    assert.match(page, new RegExp(`<td>${buoy.name.replace(" buoy", "")}</td><td>${NORMALS[buoy.cdip].since}</td><td>[\\d,]+</td><td>${text(buoy.cdip, JULY)}</td><td>${text(buoy.cdip, DECEMBER)}</td>`));
    assert.ok(page.includes(`over ${big_wave.feet} ft`));
  }
});
