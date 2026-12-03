import { test } from "node:test";
import assert from "node:assert/strict";
import { choose, journeyView, newJourney, planFor, restoreJourney, rewind, switchRoute } from "../app/journey.mjs";

function play(state, ...answers) {
  return answers.reduce(choose, state);
}

test("the opening reveals just the years the player has reached", () => {
  const opening = newJourney();
  assert.equal(journeyView(opening).age, 30);
  assert.equal(journeyView(opening).settled.length, 0);
  assert.equal(planFor(opening).shock.loss, 0);
  const housing = play(opening, "start");
  assert.equal(journeyView(housing).age, 35);
  assert.equal(journeyView(housing).settled.at(-1).age, 34);
  assert.equal(planFor(housing).shock.loss, 0);
  const shock = play(housing, "buy");
  assert.equal(journeyView(shock).age, 38);
  assert.equal(planFor(shock).shock.loss, 120_000);
});

test("a shortfall halts progress, and rewinding keeps the external event and original route", () => {
  const stopped = play(newJourney(), "start", "buy", "keep");
  assert.equal(journeyView(stopped).gap.age, 38);
  assert.ok(Math.abs(journeyView(stopped).gap.amount - 60_006.87) < 0.01);
  assert.equal(choose(stopped, "save"), stopped);
  const replay = play(rewind(stopped, 1), "rent", "keep");
  assert.equal(planFor(replay).shock.loss, 120_000);
  assert.equal(journeyView(replay).gap, null);
  assert.equal(journeyView(replay).age, 43);
  assert.equal(journeyView(switchRoute(replay)).gap.age, 38);
});

test("a bought-home route can reach the ending by changing later decisions", () => {
  const choices = ["start", "buy", "cut", "save", "delay", "split"];
  const finished = play(newJourney(), ...choices);
  const result = journeyView(finished);
  assert.equal(result.gap, null);
  assert.equal(result.reachedEnd, true);
  assert.equal(result.plan.retirementAge, 55);
  assert.equal(result.settled.at(-1).age, 79);
});

test("a split bill changes the next year's cost and a saved game restores both routes", () => {
  const stopped = play(newJourney("family"), "start", "buy", "keep");
  const alternate = play(rewind(stopped, 1), "rent", "cut", "save", "retire", "split");
  assert.ok(planFor(alternate).adjustments.some(({ age, amount }) => age === 38 && amount === 140_000));
  const installments = planFor(alternate).adjustments.filter(({ age }) => age >= 53);
  assert.deepEqual(installments.map(({ age, amount }) => [age, amount]), [[53, 45_000], [54, 50_000]]);
  assert.deepEqual(restoreJourney(JSON.stringify(alternate)), alternate);
  assert.deepEqual(restoreJourney('{"version":1,"story":"city","step":3}'), newJourney());
});
