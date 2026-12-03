import { cashFlows, demoPlan, runPath } from "./finance.mjs";

export const stories = {
  city: {
    title: "在城里安顿下来",
    introduction: "你有一份全职工作，住在离地铁不远的出租屋。",
    shockTitle: "工作停了半年",
    shockText: "原本熟悉的工作节奏停了下来。这一年，工资比计划少了一半。",
    lossShare: 0.5,
    careExpense: 0,
    billTitle: "一笔计划外的医疗账单",
    bill: 60_000,
  },
  family: {
    title: "离家人近一点",
    introduction: "你有一份全职工作，也在考虑离家人近一些。",
    shockTitle: "家里临时需要照护",
    shockText: "家人需要一段时间的照护。这一年，你需要额外承担 14 万元照护开支。",
    lossShare: 0,
    careExpense: 140_000,
    billTitle: "家里还需要一笔大额支出",
    bill: 90_000,
  },
};

const defaultSetup = {
  initialAssets: demoPlan.initialAssets,
  salary: demoPlan.salary,
  livingCosts: demoPlan.livingCosts,
  retirementAge: demoPlan.retirementAge,
};

const choices = [
  ["start"],
  ["buy", "rent"],
  ["cut", "keep"],
  ["save", "steady"],
  ["retire", "delay"],
  ["pay", "split"],
];

export const stepTitles = ["开局", "住房", "突发变化", "积蓄", "退休", "退休后", "结局"];

export function newJourney(story = "city", setup = defaultSetup) {
  return { version: 1, story, setup: { ...setup }, step: 0, answers: [], alternate: null };
}

export function actualRetirement(state) {
  return state.setup.retirementAge + (state.answers[4] === "delay" ? 5 : 0);
}

export function milestones(state) {
  const target = state.setup.retirementAge;
  return [30, 35, 38, 43, target, actualRetirement(state) + 3, demoPlan.endAge];
}

export function planFor(state, revealedStep = state.step) {
  const story = stories[state.story];
  const retirement = actualRetirement(state);
  const plan = {
    ...demoPlan, ...state.setup, retirementAge: retirement,
    pensionAge: Math.max(demoPlan.pensionAge, retirement),
    home: { ...demoPlan.home, buy: state.answers[1] === "buy" },
    shock: { ...demoPlan.shock, loss: 0 },
    adjustments: [],
  };
  if (revealedStep >= 2) {
    plan.shock.loss = plan.salary * story.lossShare;
    plan.shock.savings = state.answers[2] === "cut" ? Math.min(70_000, plan.livingCosts) : 0;
    if (story.careExpense) {
      plan.adjustments.push({ age: plan.shock.age, kind: "expense", amount: story.careExpense });
    }
  }
  if (state.answers[3] === "save") {
    for (let age = 43; age < retirement; age++) {
      plan.adjustments.push({ age, kind: "saving", amount: 20_000 });
    }
  }
  if (revealedStep >= 5) {
    const age = retirement + 3;
    if (state.answers[5] === "split") {
      plan.adjustments.push({ age, kind: "expense", amount: story.bill / 2 });
      plan.adjustments.push({ age: age + 1, kind: "expense", amount: story.bill / 2 + 5_000 });
    } else {
      plan.adjustments.push({ age, kind: "expense", amount: story.bill });
    }
  }
  return plan;
}

export function journeyView(state) {
  const ages = milestones(state);
  const plan = planFor(state);
  const years = cashFlows(plan);
  const projection = runPath(years, plan.initialAssets, years.map(() => 1), plan.reserve);
  const finished = state.step === stepTitles.length - 1;
  const gap = projection.firstGap;
  const blocked = gap && (gap.age < ages[state.step] || (finished && gap.age === ages[state.step]));
  const age = blocked ? gap.age : ages[state.step];
  const reachedEnd = finished && !blocked;
  const settled = projection.rows.filter((row) => row.age < age || (row.age === age && (blocked || reachedEnd)));
  const currentRow = projection.rows.find((row) => row.age === age);
  const assets = reachedEnd ? projection.finalBalance : currentRow?.openingBalance ?? plan.initialAssets;
  return { ages, plan, age, assets, gap: blocked ? gap : null, settled, reachedEnd };
}

function checkpoint(state) {
  return { step: state.step, answers: state.answers.slice() };
}

export function choose(state, answer) {
  if (!choices[state.step]?.includes(answer) || journeyView(state).gap) return state;
  return { ...state, step: state.step + 1, answers: [...state.answers, answer] };
}

export function rewind(state, step) {
  if (!Number.isInteger(step) || step < 0 || step >= state.step) return state;
  return { ...state, step, answers: state.answers.slice(0, step), alternate: checkpoint(state) };
}

export function switchRoute(state) {
  if (!state.alternate) return state;
  return { ...state, ...state.alternate, alternate: checkpoint(state) };
}

function validCheckpoint(item) {
  return Number.isInteger(item?.step) && item.step >= 0 && item.step < stepTitles.length
    && Array.isArray(item.answers) && item.answers.length === item.step
    && item.answers.every((choice, index) => choices[index]?.includes(choice));
}

export function restoreJourney(serialized) {
  try {
    const saved = JSON.parse(serialized);
    const setup = saved?.setup;
    if (
      saved?.version === 1 && Object.hasOwn(stories, saved.story) && validCheckpoint(saved)
      && (saved.alternate === null || validCheckpoint(saved.alternate))
      && Number.isInteger(setup?.retirementAge) && setup.retirementAge >= 45 && setup.retirementAge <= 65
      && ["initialAssets", "salary", "livingCosts"].every((key) => Number.isFinite(setup[key]) && setup[key] >= 0)
    ) return saved;
  } catch {
    // A missing or invalid local save starts a new journey.
  }
  return newJourney();
}
