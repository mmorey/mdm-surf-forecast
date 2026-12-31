import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LIGHT_WIND_MPH, windColor } from "../js/breeze.js";

const NORTHWEST = 315;

test("the color of a wind follows its side at the beach", () => {
  const color = direction => windColor({ speed: 15, direction }, NORTHWEST);
  assert.deepEqual([315, 0, 270].map(color), ["onshore", "onshore", "onshore"]);
  assert.deepEqual([45, 225].map(color), ["air", "air"]);
  assert.deepEqual([90, 135, 180].map(color), ["offshore", "offshore", "offshore"]);
});

test("a light wind and a wind without a direction keep the neutral color", () => {
  assert.equal(windColor({ speed: LIGHT_WIND_MPH - 0.6, direction: 135 }, NORTHWEST), "air");
  assert.equal(windColor({ speed: LIGHT_WIND_MPH - 0.4, direction: 135 }, NORTHWEST), "offshore");
  assert.equal(windColor({ speed: 15, direction: null }, NORTHWEST), "air");
});

test("the method page gives the limit for a light wind", () => {
  assert.ok(readFileSync(new URL("../method.html", import.meta.url), "utf8").includes(`any wind under ${LIGHT_WIND_MPH} mph`));
});
