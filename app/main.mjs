import { cashFlows, demoPlan, evaluateRisk, requiredCapital, runPath, scenarioPaths } from "./finance.mjs";

const byId = (id) => document.getElementById(id);
const money = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });
const yuan = (amount) => money.format(amount);
const compact = (amount) => amount >= 10_000 ? `${decimal.format(amount / 10_000)} 万元` : `${decimal.format(amount)} 元`;
const editor = byId("editor");
const form = byId("editor-form");
const ledgerAge = byId("ledger-age");
const panels = ["plan", "ledger", "risk"];
let plan = structuredClone(demoPlan);
let previousPlan;
let currentPanel = "plan";
let activeEditor;
let projection;

function renderPlan() {
  const years = cashFlows(plan);
  const factors = years.map(() => 1);
  projection = runPath(years, plan.initialAssets, factors, plan.reserve);
  const { firstGap, finalBalance, passes } = projection;
  const retirementYears = years.filter(({ age }) => age >= plan.retirementAge);
  const retirementCapital = requiredCapital(retirementYears, retirementYears.map(() => 1), plan.reserve);

  byId("retirement-age").textContent = plan.retirementAge;
  byId("overview-label").textContent = firstGap
    ? `${firstGap.age} 岁首次资金缺口`
    : `${plan.endAge} 岁年末可动用资产`;
  byId("overview-amount").textContent = compact(firstGap ? firstGap.amount : finalBalance);
  byId("overview-note").textContent = firstGap
    ? `零实际收益情景 · 目标退休年龄 ${plan.retirementAge} 岁`
    : `零实际收益情景 · ${passes ? "达到" : "低于"}期末保留目标`;

  const milestones = [
    { age: plan.startAge, title: "计划起点", detail: `起始资产 ${compact(plan.initialAssets)}`, editor: "plan" },
    { age: plan.home.age, title: plan.home.buy ? "买房" : "继续租住", detail: plan.home.buy ? `首付 ${compact(plan.home.down)} · 可回到这年重选` : `年租金 ${compact(plan.rent)}`, editor: "home" },
    { age: plan.shock.age, title: "收入中断", detail: firstGap?.age === plan.shock.age ? `缺口 ${compact(firstGap.amount)} · 可调整当年支出` : `设定工资减少 ${compact(plan.shock.loss)}`, editor: "shock" },
    { age: plan.retirementAge, title: "目标退休", detail: `该情景下退休时至少需要 ${compact(retirementCapital)}`, editor: "plan" },
  ];
  if (plan.event) {
    milestones.push({
      age: plan.event.age,
      title: plan.event.kind === "expense" ? "新增一次性支出" : "新增一次性收入",
      detail: compact(plan.event.amount),
      editor: "event",
    });
  }
  byId("timeline").innerHTML = milestones
    .filter(({ age }) => age >= plan.startAge && age <= plan.endAge)
    .sort((a, b) => a.age - b.age)
    .map(({ age, title, detail, editor: target }) => `
      <div class="milestone">
        <span class="milestone-age">${age} 岁</span>
        <div class="milestone-content ${firstGap?.age === age ? "gap" : ""}">
          <button class="milestone-action" data-editor="${target}">
            <strong>${title}</strong><span>${detail}</span>
          </button>
        </div>
      </div>`).join("");
  byId("curve-start").textContent = `${plan.startAge} 岁`;
  byId("curve-end").textContent = `${firstGap?.age ?? plan.endAge} 岁`;
  drawCurve();
}

function drawCurve() {
  const canvas = byId("curve");
  const { width, height } = canvas.getBoundingClientRect();
  if (!projection || !width || !height) return;
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  const amounts = [plan.initialAssets, ...projection.rows.map(({ balance }) => balance ?? 0)];
  const maximum = Math.max(1, ...amounts);
  const edges = amounts.map((amount, index) => [
    4 + index * (width - 8) / (amounts.length - 1),
    height - 10 - amount * (height - 22) / maximum,
  ]);
  ctx.strokeStyle = "#ffffff32";
  for (const y of [height * 0.25, height * 0.55, height - 10]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(...edges[0]);
  edges.slice(1).forEach(([x, y]) => ctx.lineTo(x, y));
  ctx.strokeStyle = "#97e0bc";
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.lineTo(edges.at(-1)[0], height - 10);
  ctx.lineTo(edges[0][0], height - 10);
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, "#97e0bc59");
  gradient.addColorStop(1, "#97e0bc0b");
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(...edges.at(-1), 4, 0, 2 * Math.PI);
  ctx.fillStyle = projection.firstGap ? "#f6ae8e" : "#a6eac8";
  ctx.fill();
}

function renderLedger(keepSelection = true) {
  const years = projection.rows;
  const selected = keepSelection ? Number(ledgerAge.value) : projection.firstGap?.age;
  const row = years.find(({ age }) => age === selected) ?? years.at(-1);
  ledgerAge.replaceChildren(...years.map(({ age }) => new Option(`${age} 岁`, age, false, age === row.age)));
  const lines = [
    ["年初可动用资产", row.openingBalance],
    ["工作收入", row.income - row.incomeLoss],
    ["养老金及其他收入", row.pension + row.extraIncome],
    ["日常开支", row.livingCosts],
    ["租金或住房维护", row.housingCosts],
    ["首付和还贷", row.downPayment + row.mortgage],
    ["额外支出", row.extraExpense],
  ];
  if (row.gap !== undefined) {
    lines.push(["当前缺口", row.gap]);
  } else {
    lines.push(["年末可动用资产", row.balance], ["年末房贷余额", row.debt], ["年末净资产", row.netWorth]);
  }
  byId("ledger-values").innerHTML = lines.map(([label, amount]) => `<div><dt>${label}</dt><dd>${yuan(amount)}</dd></div>`).join("");
  byId("ledger-stop").textContent = projection.firstGap
    ? `账本记录至 ${projection.firstGap.age} 岁首次发生资金缺口。调整计划后可继续核算。`
    : `账本已推演到 ${plan.endAge} 岁年末。`;
}

function renderRisk() {
  const length = plan.endAge - plan.startAge + 1;
  const paths = scenarioPaths(length);
  const current = evaluateRisk(plan, paths);
  const comparable = previousPlan?.startAge === plan.startAge && previousPlan?.endAge === plan.endAge;
  const previous = comparable ? evaluateRisk(previousPlan, paths) : null;
  byId("risk-result").innerHTML = `
    <div class="risk-grid">
      <article class="surface">
        <p class="risk-head"><strong>${current.passed} / ${paths.length}</strong><span>条情景达到目标</span></p>
        <dl class="risk-summary">
          <div><dt>覆盖至少九成的起始本金</dt><dd>${yuan(current.required)}</dd></div>
          <div><dt>距该门槛还差</dt><dd>${yuan(current.additional)}</dd></div>
        </dl>
        ${previous ? `<p class="note previous">上次方案通过 ${previous.passed} 条，当前通过 ${current.passed} 条。采用同一批行情。</p>` : ""}
      </article>
      <article class="surface">
        <h2>情景明细</h2>
        <ul class="scenario-list">
          ${current.outcomes.map((outcome) => `
            <li><span>${outcome.label}</span><span>${outcome.passes ? "通过" : outcome.firstGap
              ? `${outcome.firstGap.age} 岁出现缺口` : "低于期末保留额"}</span></li>`).join("")}
        </ul>
        <details><summary>查看测试口径</summary><p class="note">情景使用预设的人民币实际收益假设。达到目标要求每年覆盖支出，并满足期末保留额。通过比例描述本组情景。</p></details>
      </article>
    </div>`;
}

function navigate(target) {
  if (!panels.includes(target)) return;
  currentPanel = target;
  for (const panel of panels) byId(panel).hidden = panel !== target;
  for (const button of document.querySelectorAll(".app-nav button")) {
    if (button.dataset.go === target) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  if (target === "ledger") renderLedger();
  if (target === "risk") renderRisk();
  if (target === "plan") drawCurve();
  window.scrollTo(0, 0);
}

function numeric(name, label, value, { min = 0, max = 100_000, integer = false } = {}) {
  return `<label>${label}<input name="${name}" type="number" inputmode="${integer ? "numeric" : "decimal"}"
    step="${integer ? 1 : "any"}" min="${min}" max="${max}" value="${value}" required></label>`;
}

const ageField = (name, label, value) => numeric(name, label, value, { min: 18, max: 110, integer: true });
const amountField = (name, label, value) => numeric(name, `${label}（万元）`, value / 10_000);

function choice(name, label, options, selected) {
  return `<label class="wide">${label}<select name="${name}">
    ${options.map(([value, text]) => `<option value="${value}" ${value === selected ? "selected" : ""}>${text}</option>`).join("")}
  </select></label>`;
}

function openEditor(target) {
  activeEditor = target;
  const { home, shock, event } = plan;
  const fields = {
    plan: () => [
      ageField("startAge", "起始年龄", plan.startAge), ageField("retirementAge", "目标退休年龄", plan.retirementAge),
      ageField("endAge", "规划终点年龄", plan.endAge), amountField("initialAssets", "起始资产", plan.initialAssets),
      amountField("salary", "工作年收入", plan.salary), amountField("livingCosts", "年日常开支", plan.livingCosts),
      ageField("pensionAge", "养老金开始年龄", plan.pensionAge), amountField("pension", "年养老金", plan.pension),
      amountField("rent", "年租金", plan.rent), amountField("reserve", "期末最低保留", plan.reserve),
    ],
    home: () => [
      choice("mode", "住房决定", [["buy", "买房"], ["rent", "继续租住"]], home.buy ? "buy" : "rent"),
      ageField("age", "决定年龄", home.age), amountField("price", "房价", home.price),
      amountField("down", "首付", home.down), amountField("maintenance", "年维护", plan.maintenance),
      numeric("rate", "年利率（%）", Number((home.annualRate * 100).toFixed(6)), { max: 100 }),
      numeric("term", "还款年数", home.term, { min: 1, max: 50, integer: true }),
    ],
    shock: () => [
      ageField("age", "发生年龄", shock.age), amountField("loss", "当年工资减少", shock.loss),
      amountField("savings", "当年临时削减日常开支", shock.savings),
    ],
    event: () => [
      choice("kind", "跟踪变化", [["expense", "一次性增加支出"], ["income", "一次性增加收入"]], event?.kind ?? "expense"),
      ageField("age", "发生年龄", event?.age ?? Math.min(plan.endAge, plan.retirementAge + 2)),
      amountField("amount", "变化金额", event?.amount ?? 100_000),
    ],
  };
  const titles = { plan: "编辑退休计划", home: "重选住房决定", shock: "调整收入中断", event: "试一个变化" };
  const notes = {
    plan: "工资计算到退休前一年。养老金按设置的年龄开始计入。",
    home: "改变住房决定后，自该年龄重算。收入中断和其他已经设置的事件照常发生。",
    shock: "在当年账单结算前，保留已发生的收入变化，也可以设置临时削减的日常开支。",
    event: "把一笔额外收支放到指定年龄，再比较同一批情景中的结果。",
  };
  byId("editor-title").textContent = titles[target];
  byId("editor-note").textContent = notes[target];
  byId("editor-fields").innerHTML = fields[target]().join("");
  byId("editor-error").textContent = "";
  byId("remove-event").hidden = target !== "event" || !event;
  editor.showModal();
}

function updatePlan(next) {
  if (JSON.stringify(plan) !== JSON.stringify(next)) {
    previousPlan = plan;
    plan = next;
  }
  editor.close();
  renderPlan();
  if (currentPanel === "risk") renderRisk();
  if (currentPanel === "ledger") renderLedger(false);
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const fields = new FormData(form);
  const number = (key) => Number(fields.get(key));
  const amount = (key) => Math.round(number(key) * 1_000_000) / 100;
  const next = structuredClone(plan);
  if (activeEditor === "plan") {
    for (const key of ["startAge", "retirementAge", "endAge", "pensionAge"]) next[key] = number(key);
    for (const key of ["initialAssets", "salary", "livingCosts", "pension", "rent", "reserve"]) next[key] = amount(key);
  } else if (activeEditor === "home") {
    next.home = {
      buy: fields.get("mode") === "buy", age: number("age"), price: amount("price"), down: amount("down"),
      annualRate: number("rate") / 100, term: number("term"),
    };
    next.maintenance = amount("maintenance");
  } else if (activeEditor === "shock") {
    next.shock = { age: number("age"), loss: amount("loss"), savings: amount("savings") };
  } else {
    next.event = { age: number("age"), amount: amount("amount"), kind: fields.get("kind") };
  }
  const inPlan = (age) => age >= next.startAge && age <= next.endAge;
  let error;
  if (!(next.startAge < next.retirementAge && next.retirementAge <= next.endAge)) {
    error = "退休年龄应晚于起始年龄，并在规划区间内。";
  } else if (next.home.buy && (!inPlan(next.home.age) || next.home.down > next.home.price)) {
    error = "购房年龄须在规划区间内，首付金额不能超过房价。";
  } else if (next.shock.savings > next.livingCosts) {
    error = "临时节省金额不能超过当年日常开支。";
  } else if (activeEditor === "shock" && !inPlan(next.shock.age)) {
    error = "收入中断年龄须在规划区间内。";
  } else if (activeEditor === "event" && !inPlan(next.event.age)) {
    error = "额外收支年龄须在规划区间内。";
  }
  if (error) byId("editor-error").textContent = error;
  else updatePlan(next);
});

document.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (button?.dataset.go) navigate(button.dataset.go);
  if (button?.dataset.editor) openEditor(button.dataset.editor);
});
byId("cancel-edit").addEventListener("click", () => editor.close());
byId("remove-event").addEventListener("click", () => updatePlan({ ...plan, event: null }));
ledgerAge.addEventListener("change", () => renderLedger());
new ResizeObserver(drawCurve).observe(byId("curve"));
renderPlan();
renderLedger(false);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch((error) => console.warn("Offline cache unavailable", error));
}
