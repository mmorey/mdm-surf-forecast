import assert from "node:assert/strict";
import { test } from "node:test";
import { cached, recall, recallEntry, remember } from "../js/store.js";

const MINUTE = 6e4;

test("a value is kept until its time is over", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: 1e12 });
  let loads = 0;
  const load = async () => ({ loads: ++loads });
  const first = await cached("waves", 10 * MINUTE, load);
  t.mock.timers.tick(9 * MINUTE);
  assert.equal(await cached("waves", 10 * MINUTE, load), first);
  t.mock.timers.tick(MINUTE);
  assert.deepEqual(await cached("waves", 10 * MINUTE, load), { loads: 2 });
});

test("a value from the future is not used, because the clock changed", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: 1e12 });
  await remember("clock", "value");
  t.mock.timers.setTime(1e12 - MINUTE);
  assert.equal(await recall("clock", MINUTE), null);
});

test("an entry says when it was kept", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: 1e12 });
  await remember("entry", "value");
  t.mock.timers.tick(9 * MINUTE);
  assert.deepEqual(await recallEntry("entry", 10 * MINUTE), { at: 1e12, value: "value" });
  t.mock.timers.tick(MINUTE);
  assert.equal(await recallEntry("entry", 10 * MINUTE), null);
});

test("a load that fails is not kept", async () => {
  await assert.rejects(cached("bad", MINUTE, async () => { throw new Error("offline"); }));
  assert.equal(await cached("bad", MINUTE, async () => "good"), "good");
});
