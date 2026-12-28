// The rules, the book and the desk, with no page and no model.
import assert from "node:assert/strict";
import test from "node:test";
import { airflowNeeded, checkAir } from "../js/rules.js";
import { firstBrokenEntry } from "../js/book.js";
import { Desk } from "../js/desk.js";

const air = (extra) => checkAir({ seamDegree: 2, place: "working", methane: 0, oxygen: 20, carbonDioxide: 0.1, ...extra });
const codes = (result) => result.findings.map(({ code }) => code);
async function fresh() {
  const desk = new Desk();
  await desk.ready;
  await desk.resetDemo();
  return desk;
}
const good = { place: "working", methane: 0.1, oxygen: 20.4, carbonDioxide: 0.2, by: "Test Person" };

test("the same methane reading means different things in different seams", () => {
  assert.equal(air({ seamDegree: 1, methane: 0.3 }).verdict, "withdraw people");
  assert.equal(air({ seamDegree: 2, methane: 0.3 }).verdict, "no limit broken");
  assert.equal(air({ seamDegree: 2, methane: 0.6 }).verdict, "withdraw people");
  assert.equal(air({ seamDegree: 3, methane: 0.6 }).verdict, "no limit broken");
});

test("limits hold exactly at their edges", () => {
  assert.deepEqual(codes(air({ seamDegree: 1, methane: 0.1 })), ["gas-detected"]);
  assert.deepEqual(codes(air({ seamDegree: 1, methane: 0.09 })), []);
  assert.deepEqual(codes(air({ seamDegree: 3, place: "return", methane: 0.75 })), []);
  assert.deepEqual(codes(air({ seamDegree: 3, place: "return", methane: 0.76 })), ["return-methane"]);
  assert.deepEqual(codes(air({ seamDegree: 3, methane: 1.25 })), ["gas-detected"]);
  assert.deepEqual(codes(air({ seamDegree: 3, methane: 1.26 })), ["gas-detected", "methane-anywhere"]);
  assert.deepEqual(codes(air({ oxygen: 19 })), []);
  assert.deepEqual(codes(air({ oxygen: 18.99 })), ["low-oxygen"]);
  assert.deepEqual(codes(air({ carbonDioxide: 0.5 })), []);
  assert.deepEqual(codes(air({ carbonDioxide: 0.51 })), ["high-co2"]);
  assert.deepEqual(codes(air({ wetBulb: 30.5 })), []);
  assert.deepEqual(codes(air({ wetBulb: 31 })), ["hot-and-still"]);
  assert.deepEqual(codes(air({ wetBulb: 31, velocity: 1 })), []);
  assert.deepEqual(codes(air({ wetBulb: 33.6, velocity: 3 })), ["too-hot"]);
});

test("airflow takes the larger of the two sums", () => {
  assert.equal(airflowNeeded(35, 260).needed, 650);
  assert.equal(airflowNeeded(100, 100).needed, 600);
  assert.equal(airflowNeeded(100, 100).decidedBy, "people on the largest shift");
  assert.equal(airflowNeeded(2.5, 100).ok, false);
});

test("missing or impossible figures are refused, not guessed", () => {
  assert.equal(air({ oxygen: undefined }).field, "oxygen");
  assert.equal(air({ methane: -1 }).ok, false);
  assert.equal(air({ methane: "abc" }).ok, false);
  assert.equal(air({ oxygen: 25 }).ok, false);
});

test("the demo shows all four board states", async () => {
  const desk = await fresh();
  const status = Object.fromEntries(desk.mine.districts.map((d) => [d.id, desk.districtState(d).status]));
  assert.deepEqual(status, { "1-dip": "no-breach", "3-east": "closed", "5-rise": "not-read", "bottom-seam": "hold" });
});

test("a lower reading does not reopen a closed place; an examination does", async () => {
  const desk = await fresh();
  const east = desk.district("3-east");
  await desk.recordReading({ ...good, district: "3-east", methane: 0 });
  assert.equal(desk.districtState(east).status, "closed");
  const exam = { ...good, district: "3-east", approvedDetector: true };
  assert.equal((await desk.reopenPlace({ ...exam, approvedDetector: false })).field, "approvedDetector");
  assert.equal((await desk.reopenPlace({ ...exam, methane: 0.5 })).ok, false);
  assert.equal((await desk.reopenPlace({ ...exam, place: "return" })).field, "place");
  assert.equal(desk.districtState(east).status, "closed");
  assert.equal((await desk.reopenPlace(exam)).ok, true);
  assert.equal(desk.districtState(east).status, "no-breach");
});

test("a handover carries every open item and refuses a stale board", async () => {
  const desk = await fresh();
  const people = { from: "S. Oraon", to: "R. Mahto" };
  assert.equal((await desk.signHandover({ ...people, expectedVersion: 1 })).field, "expectedVersion");
  assert.equal((await desk.signHandover({ from: "A. Kumar", to: "a. kumar", expectedVersion: 9 })).field, "to");
  const done = await desk.signHandover({ ...people, expectedVersion: desk.entries.length });
  assert.equal(done.ok, true);
  assert.equal(done.openItems.length, 4);
  assert.match(done.openItems[0], /^3 East, working place: closed/);
});

test("changing any old entry breaks the seal and stops new entries", async () => {
  const desk = await fresh();
  assert.equal(await firstBrokenEntry(desk.entries), null);
  const tampered = structuredClone(desk.entries);
  tampered[5].data.methane = 0.1;
  assert.equal(await firstBrokenEntry(tampered), 6);
  desk.entries = tampered;
  desk.broken = 6;
  assert.equal((await desk.recordReading({ ...good, district: "1-dip" })).ok, false);
});

test("two entries written at once get their own numbers", async () => {
  const desk = await fresh();
  const both = await Promise.all([1, 2].map(() => desk.recordReading({ ...good, methane: 0, district: "1-dip" })));
  assert.deepEqual(both.map(({ entry }) => entry), [10, 11]);
  assert.equal(await firstBrokenEntry(desk.entries), null);
});
