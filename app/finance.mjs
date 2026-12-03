const cents = 0.005;

export const demoPlan = {
  startAge: 30,
  retirementAge: 50,
  endAge: 79,
  initialAssets: 500_000,
  salary: 240_000,
  pensionAge: 60,
  pension: 120_000,
  livingCosts: 100_000,
  rent: 40_000,
  maintenance: 10_000,
  reserve: 0,
  home: { buy: true, age: 35, price: 2_500_000, down: 950_000, annualRate: 0.0275, term: 15 },
  shock: { age: 38, loss: 120_000, savings: 0 },
  event: null,
};

export function annualPayment(principal, rate, term) {
  return rate === 0 ? principal / term : principal * rate / (1 - (1 + rate) ** -term);
}

export function cashFlows(plan) {
  const { home, shock, event, adjustments = [] } = plan;
  const payment = annualPayment(home.price - home.down, home.annualRate, home.term);
  let debt = 0;
  return Array.from({ length: plan.endAge - plan.startAge + 1 }, (_, offset) => {
    const age = plan.startAge + offset;
    const buysToday = home.buy && age === home.age;
    const ownsHome = home.buy && age >= home.age;
    if (buysToday) debt = home.price - home.down;
    const amountOwed = debt * (1 + home.annualRate);
    const mortgage = Math.min(amountOwed, payment);
    debt = amountOwed - mortgage;

    const income = age < plan.retirementAge ? plan.salary : 0;
    const incomeLoss = age === shock.age ? Math.min(income, shock.loss) : 0;
    const pension = age >= plan.pensionAge ? plan.pension : 0;
    const events = adjustments.filter((adjustment) => adjustment.age === age);
    if (event?.age === age) events.push(event);
    const eventTotal = (kind) => events.reduce((total, entry) => total + (entry.kind === kind ? entry.amount : 0), 0);
    const livingCosts = Math.max(0, plan.livingCosts - (age === shock.age ? shock.savings : 0) - eventTotal("saving"));
    const housingCosts = ownsHome ? plan.maintenance : plan.rent;
    const downPayment = buysToday ? home.down : 0;
    const extraExpense = eventTotal("expense");
    const extraIncome = eventTotal("income");
    return {
      age, income, incomeLoss, pension, extraIncome, livingCosts, housingCosts,
      downPayment, mortgage, extraExpense, debt,
      homeValue: ownsHome ? home.price : 0,
      netExpense: livingCosts + housingCosts + downPayment + mortgage + extraExpense
        - income + incomeLoss - pension - extraIncome,
    };
  });
}

export function runPath(years, initialAssets, factors, reserve) {
  let balance = initialAssets;
  const rows = [];
  let firstGap = null;
  for (const [index, year] of years.entries()) {
    const available = balance - year.netExpense;
    if (available < -cents) {
      firstGap = { age: year.age, amount: -available };
      rows.push({ ...year, openingBalance: balance, gap: firstGap.amount });
      break;
    }
    const openingBalance = balance;
    balance = Math.max(0, available) * factors[index];
    rows.push({ ...year, openingBalance, balance, netWorth: balance + year.homeValue - year.debt });
  }
  return {
    rows, firstGap,
    finalBalance: firstGap ? null : balance,
    passes: !firstGap && balance >= reserve - cents,
  };
}

export function requiredCapital(years, factors, reserve) {
  let required = reserve;
  for (let index = years.length - 1; index >= 0; index--) {
    required = Math.max(0, years[index].netExpense + required / factors[index]);
  }
  return required;
}

export function evaluateRisk(plan, paths) {
  const years = cashFlows(plan);
  const outcomes = paths.map(({ label, factors }) => ({
    label,
    ...runPath(years, plan.initialAssets, factors, plan.reserve),
    required: requiredCapital(years, factors, plan.reserve),
  }));
  const thresholds = outcomes.map(({ required }) => required).sort((a, b) => a - b);
  const required = thresholds[Math.ceil(0.9 * thresholds.length) - 1];
  return {
    outcomes,
    passed: outcomes.filter(({ passes }) => passes).length,
    required,
    additional: Math.max(0, required - plan.initialAssets),
  };
}

const assumptions = [
  { label: "零实际收益", cycle: [0] },
  { label: "温和增长", cycle: [0.02] },
  { label: "持续增长", cycle: [0.04] },
  { label: "持续微跌", cycle: [-0.01] },
  { label: "持续下跌", cycle: [-0.02] },
  { label: "开局下跌后复苏", prefix: [-0.12, -0.08, -0.05], cycle: [0.03] },
  { label: "长期低增长", cycle: [0.005] },
  { label: "涨跌交替", cycle: [0.09, -0.08] },
  { label: "三年回落循环", cycle: [0.05, 0.05, -0.10] },
  { label: "第 20 年下跌", prefix: [...Array(19).fill(0.02), -0.22, -0.08], cycle: [0.02] },
];

export function scenarioPaths(length) {
  return assumptions.map(({ label, prefix = [], cycle }) => ({
    label,
    factors: Array.from({ length }, (_, index) => 1 + (
      index < prefix.length ? prefix[index] : cycle[(index - prefix.length) % cycle.length]
    )),
  }));
}
