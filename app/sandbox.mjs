import { annualPayment, requiredCapital } from "./finance.mjs";

export const openingDefaults = {
  age: 30, end: 79, assets: 500_000, salary: 240_000, living: 100_000,
  rent: 40_000, pensionAge: 60, pension: 120_000, stock: 0.4, bond: 0.3,
};

export const actionTypes = ["buy", "sell", "budget", "work", "allocation", "retire", "expense", "income"];
export const goalTypes = ["cash", "home", "retire"];
const seedDefault = 1842;

export function newSandbox(opening = openingDefaults, seed = seedDefault) {
  return {
    version: 1, opening: { ...opening }, seed, serial: 1,
    route: {
      id: 1, title: "我的路线", age: opening.age, revealed: opening.age - 1, actions: [],
      goals: [
        { id: 1, kind: "cash", name: "攒一笔备用金", age: Math.min(opening.age + 5, opening.end), amount: 800_000 },
        { id: 2, kind: "retire", name: "按自己的节奏退休", age: Math.min(Math.max(50, opening.age + 7), opening.end) },
      ],
    },
    branches: [],
  };
}

function roll(seed, age, stream) {
  let value = seed ^ Math.imul(age + 7, 0x9e3779b9) ^ Math.imul(stream + 31, 0x85ebca6b);
  value = Math.imul(value ^ value >>> 16, 0x45d9f3b);
  value = Math.imul(value ^ value >>> 16, 0x45d9f3b);
  return ((value ^ value >>> 16) >>> 0) / 4_294_967_296;
}

export function marketYear(seed, age) {
  const cycle = roll(seed, Math.floor(age / 4), 0) - 0.5;
  const change = roll(seed, age, 1) - 0.5;
  return {
    cash: 0,
    stock: 0.06 + 0.19 * cycle + 0.24 * change - (roll(seed, age, 2) < 0.07 ? 0.22 : 0),
    bond: 0.02 + 0.06 * cycle + 0.09 * (roll(seed, age, 3) - 0.5),
  };
}

function lifeEvent(seed, age, openingAge, earnings) {
  const value = roll(seed, age, 4);
  if (seed === seedDefault && age === openingAge + 3) {
    return { name: "家里临时需要一笔钱", change: -45_000 };
  }
  if (seed === seedDefault && age === 38) {
    return earnings > 0 ? { name: "工作停了半年", change: -earnings / 2 } : null;
  }
  if (age <= openingAge + 1 || value >= 0.15) return null;
  if (value < 0.035) return { name: "医疗开支", change: -30_000 };
  if (value < 0.07) return { name: "一笔家庭照护支出", change: -55_000 };
  if (value < 0.10) return { name: "收到一笔额外收入", change: 28_000 };
  return earnings > 0
    ? { name: "少了几个月的工资", change: -earnings * 0.25 }
    : { name: "住房与生活开支增加", change: -20_000 };
}

function amounts(total, stock, bond) {
  return { cash: total * (1 - stock - bond), stock: total * stock, bond: total * bond };
}

function total(positions) {
  return positions.cash + positions.stock + positions.bond;
}

export function simulate(opening, route, seed, through = opening.end, allYears = false) {
  let { salary, living, rent, stock, bond } = opening;
  let balances = amounts(opening.assets, stock, bond);
  let home = null;
  let retired = false;
  const rows = [];
  for (let age = opening.age; age <= Math.min(through, opening.end); age++) {
    const changes = route.actions.filter((action) => age >= action.age && age < action.age + (action.years ?? 1));
    const starting = total(balances);
    let extra = 0;
    let housingTransaction = 0;
    const skipped = [];
    for (const action of changes) {
      switch (action.type) {
        case "work":
          salary = action.amount;
          retired = false;
          break;
        case "retire":
          retired = true;
          break;
        case "budget":
          living = action.living;
          rent = action.rent;
          break;
        case "allocation":
          stock = action.stock;
          bond = action.bond;
          break;
        case "buy":
          if (home) {
            skipped.push(action.id);
          } else {
            const debt = action.price - action.down;
            home = {
              price: action.price, debt, maintenance: action.maintenance, rate: action.rate,
              payment: annualPayment(debt, action.rate, action.term),
            };
            housingTransaction -= action.down;
          }
          break;
        case "sell":
          if (!home) {
            skipped.push(action.id);
          } else {
            housingTransaction += action.amount - home.debt;
            home = null;
          }
          break;
        case "expense":
          extra -= action.amount;
          break;
        case "income":
          extra += action.amount;
          break;
      }
    }

    const wages = retired ? 0 : salary;
    const pension = retired && age >= opening.pensionAge ? opening.pension : 0;
    const housingCost = home ? home.maintenance : rent;
    const grossDebt = home ? home.debt * (1 + home.rate) : 0;
    const installment = home ? Math.min(home.payment, grossDebt) : 0;
    const surprise = lifeEvent(seed, age, opening.age, wages);
    const cashFlow = wages + pension - living - housingCost - installment
      + housingTransaction + extra + (surprise?.change ?? 0);
    const available = starting + cashFlow;
    const market = marketYear(seed, age);
    const row = {
      age, starting, wages, pension, living, housingCost, installment, housingTransaction,
      extra, surprise, changes, skipped, cashFlow, retired, gap: Math.max(0, -available),
      netExpense: -cashFlow, factor: 1 + stock * market.stock + bond * market.bond,
    };
    if (available < -0.005 && !allYears) {
      rows.push(row);
      break;
    }

    const weighted = amounts(Math.max(0, available), stock, bond);
    balances = {
      cash: weighted.cash * (1 + market.cash),
      stock: weighted.stock * (1 + market.stock),
      bond: weighted.bond * (1 + market.bond),
    };
    if (home) home.debt = grossDebt - installment;
    const liquid = total(balances);
    rows.push({
      ...row, liquid, balances, market, investedGain: liquid - available,
      home: home?.price ?? 0, debt: home?.debt ?? 0,
      netWorth: liquid + (home?.price ?? 0) - (home?.debt ?? 0),
    });
  }
  return rows;
}

export function sandboxView(state) {
  const { opening, route, seed } = state;
  const rows = simulate(opening, route, seed, route.revealed)
    .filter((row) => row.age < route.age || row.liquid === undefined);
  const last = rows.at(-1);
  const gap = last && last.liquid === undefined ? last : null;
  const latest = gap ? rows.at(-2) : last;
  const balances = latest?.balances ?? amounts(opening.assets, opening.stock, opening.bond);
  return { rows, last, gap, latest, balances, liquid: total(balances), done: route.age > opening.end };
}

export function advanceSandbox(state, years) {
  const { route, opening } = state;
  if (route.age > opening.end) return state;
  const rows = simulate(opening, route, state.seed, route.age + years - 1);
  const next = rows.find((row) => row.age >= route.age && (
    row.surprise || row.liquid === undefined || row.changes.some((action) => action.age === row.age)
  )) ?? rows.at(-1);
  if (!next || next.age < route.age) return state;
  return {
    ...state,
    route: { ...route, age: next.age + (next.liquid === undefined ? 0 : 1), revealed: next.age },
  };
}

export function forkSandbox(state, age) {
  const { opening, route } = state;
  if (!Number.isInteger(age) || age < opening.age || age >= route.age) return state;
  const serial = state.serial + 1;
  return {
    ...state, serial, branches: [...state.branches, route],
    route: { ...route, id: serial, title: `${age} 岁的分支 ${serial - 1}`, age, revealed: age - 1 },
  };
}

export function selectSandboxRoute(state, id) {
  const selection = state.branches.find((route) => route.id === id);
  if (!selection) return state;
  return { ...state, route: selection, branches: [...state.branches.filter((route) => route.id !== id), state.route] };
}

export function goalProgress(goal, rows, openingAssets = 0) {
  const row = rows.filter((item) => item.age <= goal.age && item.liquid !== undefined).at(-1);
  const value = goal.kind === "cash" ? row?.liquid ?? openingAssets
    : goal.kind === "home" ? Number(Boolean(row?.home)) : Number(Boolean(row?.retired));
  return { value, reached: value >= (goal.kind === "cash" ? goal.amount : 1), due: Boolean(rows.at(-1)?.age >= goal.age) };
}

export function stressSandbox(state, route = state.route, trials = 64) {
  let passed = 0;
  const gaps = [];
  const capital = [];
  for (let index = 0; index < trials; index++) {
    const seed = Math.imul(state.seed + 71 * (index + 1), 0x45d9f3b);
    const rows = simulate(state.opening, route, seed, state.opening.end, true);
    const firstGap = rows.find(({ gap }) => gap > 0.005);
    if (firstGap) gaps.push(firstGap.age);
    else passed += 1;
    capital.push(requiredCapital(rows, rows.map(({ factor }) => factor), 0));
  }
  capital.sort((a, b) => a - b);
  return {
    passed, trials, earliest: gaps.length ? Math.min(...gaps) : null,
    required: capital[Math.ceil(trials * 0.9) - 1],
  };
}

export function restoreSandbox(raw) {
  try {
    const state = JSON.parse(raw);
    const { opening, route, branches } = state;
    if (
      state.version !== 1 || !opening || !Array.isArray(branches)
      || Object.keys(openingDefaults).some((key) => !Number.isFinite(opening[key]))
      || opening.age < 18 || opening.end > 110 || opening.age >= opening.end
      || !Number.isInteger(state.seed) || !Number.isInteger(state.serial)
      || [route, ...branches].some((item) =>
        !item || !Number.isInteger(item.id) || typeof item.title !== "string"
        || !Number.isInteger(item.age) || item.age < opening.age || item.age > opening.end + 1
        || !Number.isInteger(item.revealed) || !Array.isArray(item.actions) || !Array.isArray(item.goals)
        || item.actions.some((action) => !actionTypes.includes(action.type))
        || item.goals.some((goal) => !goalTypes.includes(goal.kind))
      )
    ) return newSandbox();
    return state;
  } catch {
    return newSandbox();
  }
}
