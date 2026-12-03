import { test } from "node:test";
import assert from "node:assert/strict";
import { annualPayment, cashFlows, demoPlan, evaluateRisk, requiredCapital, runPath, scenarioPaths } from "../app/finance.mjs";

function project(plan) {
  const years = cashFlows(plan);
  return runPath(years, plan.initialAssets, years.map(() => 1), plan.reserve);
}

test("the classroom demo holds the income shock fixed when the housing decision changes", () => {
  const buy = project(demoPlan);
  const noBuy = project({ ...demoPlan, home: { ...demoPlan.home, buy: false } });
  assert.equal(buy.firstGap.age, 38);
  assert.equal(Number(buy.firstGap.amount.toFixed(2)), 60_006.87);
  assert.equal(noBuy.firstGap, null);
  assert.equal(noBuy.finalBalance, 580_000);
  assert.equal(noBuy.rows.find(({ age }) => age === 38).incomeLoss, 120_000);
  assert.equal(noBuy.rows.find(({ age }) => age === 50).income, 0);
  assert.equal(noBuy.rows.find(({ age }) => age === 60).pension, 120_000);
});

test("a mortgage starts in the purchase year and clears after its final payment", () => {
  const years = cashFlows(demoPlan);
  const financed = years.filter(({ mortgage }) => mortgage > 0.005);
  assert.equal(annualPayment(150_000, 0, 15), 10_000);
  assert.equal(financed.length, 15);
  assert.equal(financed[0].age, 35);
  assert.equal(financed[0].downPayment, 950_000);
  assert.equal(financed.at(-1).age, 49);
  assert.ok(financed.at(-1).debt < 0.005);
});

test("terminal reserve and fixed cash flows can be reversed and verified", () => {
  const years = [{ age: 50, netExpense: 4 }, { age: 51, netExpense: 4 }];
  assert.equal(requiredCapital(years, [0.8, 1.25], 0), 9);
  assert.equal(requiredCapital(years, [1.25, 0.8], 0), 7.2);
  const factors = [0.8, 1.25];
  const threshold = requiredCapital(years, factors, 5);
  assert.equal(runPath(years, threshold, factors, 5).passes, true);
  assert.equal(runPath(years, threshold - 0.01, factors, 5).passes, false);
});

test("risk uses the same paths and a 9-of-10 starting-capital threshold", () => {
  const paths = scenarioPaths(50);
  assert.deepEqual(paths, scenarioPaths(50));
  const estimate = evaluateRisk(demoPlan, paths);
  assert.equal(estimate.outcomes.length, 10);
  assert.ok(estimate.additional > 0);
  const funded = evaluateRisk({ ...demoPlan, initialAssets: estimate.required }, paths);
  assert.ok(funded.passed >= 9);
  const before = evaluateRisk({ ...demoPlan, initialAssets: estimate.required - 0.02 }, paths);
  assert.ok(before.passed < 9);
});
