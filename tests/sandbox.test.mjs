import { test } from "node:test";
import assert from "node:assert/strict";
import {
  advanceSandbox, forkSandbox, goalProgress, newSandbox, restoreSandbox,
  sandboxView, selectSandboxRoute, simulate, stressSandbox,
} from "../app/sandbox.mjs";

test("the same opening produces the same outside events on both routes after a rewind", () => {
  let state = newSandbox();
  state = advanceSandbox(state, 5);
  assert.equal(state.route.age, 34);
  assert.equal(sandboxView(state).last.surprise.name, "家里临时需要一笔钱");
  const fork = forkSandbox(state, 31);
  assert.equal(fork.route.age, 31);
  assert.equal(fork.branches[0].age, 34);
  const variant = { ...fork.route, actions: [{ id: 1, type: "expense", age: 31, amount: 10_000, years: 3 }] };
  const original = simulate(fork.opening, fork.branches[0], fork.seed, 33);
  const changed = simulate(fork.opening, variant, fork.seed, 33);
  assert.deepEqual(changed.at(-1).surprise, original.at(-1).surprise);
  assert.deepEqual(changed.map(({ extra }) => extra), [0, -10_000, -10_000, -10_000]);
  assert.ok(changed.at(-1).liquid < original.at(-1).liquid);
  assert.equal(selectSandboxRoute(fork, fork.branches[0].id).route.age, 34);
  assert.deepEqual(restoreSandbox(JSON.stringify(fork)), fork);
});

test("investment weights change returns and asset balances without changing the market", () => {
  const state = newSandbox();
  const cash = { actions: [{ id: 1, type: "allocation", age: 30, stock: 0, bond: 0 }] };
  const stocks = { actions: [{ id: 1, type: "allocation", age: 30, stock: 1, bond: 0 }] };
  const [cashYear] = simulate(state.opening, cash, state.seed, 30);
  const [stockYear] = simulate(state.opening, stocks, state.seed, 30);
  assert.equal(cashYear.balances.stock, 0);
  assert.equal(cashYear.investedGain, 0);
  assert.equal(stockYear.balances.cash, 0);
  assert.deepEqual(cashYear.market, stockYear.market);
  assert.notEqual(cashYear.liquid, stockYear.liquid);
});

test("retirement, home purchase and multiple goals depend on the actions actually executed", () => {
  const state = newSandbox();
  const route = { ...state.route, actions: [
    { id: 1, type: "buy", age: 35, price: 400_000, down: 180_000, rate: 0, maintenance: 6_000, term: 10 },
    { id: 2, type: "retire", age: 64 },
  ] };
  const rows = simulate(state.opening, route, state.seed, 66);
  assert.equal(rows.find(({ age }) => age === 35).installment, 22_000);
  assert.equal(rows.find(({ age }) => age === 64).wages, 0);
  assert.equal(rows.find(({ age }) => age === 64).pension, 120_000);
  assert.ok(goalProgress({ kind: "home", age: 36 }, rows).reached);
  assert.ok(goalProgress({ kind: "retire", age: 65 }, rows).reached);
});

test("the capital threshold funds at least 90% of the same stress scenarios", () => {
  const state = newSandbox();
  const route = { ...state.route, actions: [{ id: 1, type: "expense", age: 30, amount: 900_000, years: 1 }] };
  const base = stressSandbox(state, route, 24);
  assert.equal(base.earliest, 30);
  assert.ok(base.required > state.opening.assets);
  const funded = stressSandbox({ ...state, opening: { ...state.opening, assets: base.required } }, route, 24);
  assert.ok(funded.passed / funded.trials >= 0.9);
});
