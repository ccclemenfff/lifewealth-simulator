import { annualPayment, evaluateRisk, scenarioPaths } from "./finance.mjs";
import { actualRetirement, choose, journeyView, newJourney, planFor, restoreJourney, rewind, stepTitles, stories, switchRoute } from "./journey.mjs";

const byId = (id) => document.getElementById(id);
const currency = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });
const yuan = (amount) => `¥${currency.format(amount)}`;
const wan = (amount) => amount < 10_000 ? `${compact.format(amount)} 元` : `${compact.format(amount / 10_000)} 万元`;
const storageKey = "lifewealth-journey";
const panelIds = ["journey", "ledger", "risk"];
const dialog = byId("editor");
const form = byId("editor-form");
let state = restoreJourney(readSave());
let view;
let activeDialog;
let selectedYear;
let hypothesis = null;
let saveAvailable = true;
let sceneAnimation;

function readSave() {
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    saveAvailable = false;
  }
}

function button(label, attribute, value, style = "text-action", detail = "") {
  return `<button type="button" class="${style}" data-${attribute}="${value}"><strong>${label}</strong>${detail ? `<span>${detail}</span>` : ""}</button>`;
}
const selectChoice = (value, label, detail) => button(label, "choose", value, "choice", detail);

function sceneContent() {
  const story = stories[state.story];
  const target = state.setup.retirementAge;
  const { gap, reachedEnd, assets, plan } = view;
  if (gap) {
    const latest = Math.max(0, state.step - 1);
    const actions = [button(latest === 0 ? "回到开局调整预算" : `回到 ${view.ages[latest]} 岁重选`, "rewind", latest, "primary")];
    if (latest > 1) actions.push(button("重新选择住房决定", "rewind", 1));
    return {
      label: "资金缺口", title: `手头还差 ${wan(gap.amount)}`, mood: "shadow",
      text: `${gap.age} 岁的账单超过了目前能动用的钱。可以回到已经做过的决定，试试另一种走法。`,
      actions,
    };
  }
  if (reachedEnd) {
    return {
      label: "本局完成", title: `走到了 ${plan.endAge} 岁`, mood: "late",
      text: `你在 ${plan.retirementAge} 岁退休。到规划终点，手上还剩 ${wan(assets)}。`,
      actions: [button("换一个开局", "dialog", "new", "primary"), button("重新选择住房决定", "rewind", 1)],
    };
  }

  const payment = annualPayment(plan.home.price - plan.home.down, plan.home.annualRate, plan.home.term);
  const cut = Math.min(70_000, plan.livingCosts);
  const annualBalance = plan.salary - plan.livingCosts - plan.rent;
  return [
    {
      label: story.title, title: `你想在 ${target} 岁退休。`,
      text: `${story.introduction} 按现在的收支，通常一年${annualBalance >= 0 ? "能存下" : "还差"} ${wan(Math.abs(annualBalance))}。`,
      actions: [button("走到 35 岁", "choose", "start", "primary"), button("带入自己的数字", "dialog", "setup")],
    },
    {
      label: "住房选择", title: "这套房，要买吗？",
      text: `看中的房子总价 ${wan(plan.home.price)}。签约需要支付首付，之后每年还贷。`,
      actions: [
        selectChoice("buy", "买下这套房", `首付 ${wan(plan.home.down)} · 年供约 ${wan(payment)}`),
        selectChoice("rent", "继续租住", `租金 ${wan(plan.rent)} / 年 · 保留首付款`),
      ],
    },
    {
      label: "突发变化", title: story.shockTitle, text: story.shockText, mood: "shadow",
      actions: [
        selectChoice("cut", "临时缩减开支", `这一年的日常开支减少 ${wan(cut)}`),
        selectChoice("keep", "维持原来的预算", "日常开支按原计划结算"),
      ],
    },
    {
      label: "退休前的积蓄", title: "接下来，要多存一点吗？",
      text: "未来几年还有工作收入。你可以降低每年的开支，为退休多留一笔现金。",
      actions: [
        selectChoice("save", "给退休多留一笔", "从现在到退休，每年最多少花 2 万元"),
        selectChoice("steady", "保持目前的生活预算", "未来日常开支按原计划结算"),
      ],
    },
    {
      label: "退休决定", title: "现在，到了退休的日子。",
      text: `从退休当年起，工资停止计入。${plan.pensionAge} 岁起可领取养老金。`,
      actions: [
        selectChoice("retire", `按计划在 ${target} 岁退休`, "从今年开始用资产覆盖生活开支"),
        selectChoice("delay", "晚五年退休", `工资继续入账，至 ${target + 5} 岁退休`),
      ],
    },
    {
      label: "退休后的账单", title: story.billTitle, mood: "late",
      text: `退休后过了几年，有一笔 ${wan(story.bill)} 的支出需要支付。`,
      actions: [
        selectChoice("pay", "现在一起付清", `今年支付 ${wan(story.bill)}`),
        selectChoice("split", "分两年支付", `今年 ${wan(story.bill / 2)} · 明年 ${wan(story.bill / 2 + 5_000)}`),
      ],
    },
  ][state.step];
}

function renderJourney() {
  const scene = sceneContent();
  const wrapper = byId("scene");
  wrapper.innerHTML = `
    <figure class="scene-art" data-mood="${scene.mood ?? "day"}">
      <img src="./assets/wukang-road.webp" alt="">
      <p class="age-mark"><strong>${view.age}</strong><span>岁</span></p>
    </figure>
    <div class="scene-copy">
      <p class="scene-label">${scene.label}</p>
      <h1 id="scene-title" tabindex="-1">${scene.title}</h1>
      <p class="scene-text">${scene.text}</p>
      <div class="scene-actions">${scene.actions.join("")}</div>
    </div>`;
  byId("glance").innerHTML = `
    <p>${view.reachedEnd ? "终点可动用资产" : "当年年初可动用资产"}</p><div class="balance">${wan(view.assets)}</div>
    <dl><div><dt>退休${state.answers[4] ? "年龄" : "目标"}</dt><dd>${actualRetirement(state)} 岁</dd></div>
    <div><dt>住房</dt><dd>${view.plan.home.buy && view.age > 35 ? "自住" : "租住"}</dd></div></dl>`;
  byId("save-state").textContent = saveAvailable ? "本机存档" : "本机存档不可用";
  renderTimeline();
}

const answerText = {
  start: "走到住房决定", buy: "买房", rent: "继续租住", cut: "临时缩减开支", keep: "维持原预算",
  save: "提高储蓄", steady: "保持预算", retire: "按计划退休", delay: "退休推迟五年",
  pay: "付清账单", split: "分两年支付",
};

function renderTimeline() {
  const nodes = view.ages.map((age, index) => {
    if (index > state.step || age > view.age) return "";
    const active = age === view.age && (index === state.step || view.gap);
    const answer = answerText[state.answers[index]];
    const title = answer && index > 0 ? answer : stepTitles[index];
    const label = index > 0 && index < state.step
      ? button(title, "rewind", index, "text-action", "在这里重选")
      : title;
    return `<li class="stop${active ? " current" : ""}"${active ? ' aria-current="step"' : ""}><span class="stop-marker" aria-hidden="true"></span>
      <span class="stop-age">${age} 岁</span><span class="stop-label">${label}</span></li>`;
  });
  byId("timeline-list").innerHTML = nodes.join("");
  const alternate = state.alternate;
  byId("alternate").innerHTML = alternate ? `
    <div class="alternate"><p>已保存另一条走过的路线。</p>${button("切换到另一条路线", "route", "alternate")}
      ${button("比较两条路线", "go", "risk")}</div>` : "";
}

function dataRows(lines) {
  return `<dl class="row-list">${lines.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>`;
}

function renderLedger() {
  const { settled } = view;
  if (!settled.length) {
    byId("ledger-content").innerHTML = `<h2>起始资产 ${wan(state.setup.initialAssets)}</h2>
      <p class="muted">走到下一个决定后，就能回看这几年的收入和开支。</p>`;
    return;
  }
  const row = settled.find(({ age }) => age === selectedYear) ?? settled.at(-1);
  const lines = [
    ["年初可动用资产", yuan(row.openingBalance)],
    ["工资", yuan(row.income - row.incomeLoss)],
    ["养老金和其他收入", yuan(row.pension + row.extraIncome)],
    ["日常开支", yuan(row.livingCosts)],
    ["租金或住房维护", yuan(row.housingCosts)],
    ["首付和还贷", yuan(row.downPayment + row.mortgage)],
    ["额外支出", yuan(row.extraExpense)],
  ];
  if (row.gap !== undefined) lines.push(["当年资金缺口", yuan(row.gap)]);
  else lines.push(["年末可动用资产", yuan(row.balance)], ["年末房贷余额", yuan(row.debt)], ["年末净资产", yuan(row.netWorth)]);
  byId("ledger-content").innerHTML = `<label class="year-pick">查看年龄<select id="ledger-age">
    ${settled.map(({ age }) => `<option value="${age}" ${row.age === age ? "selected" : ""}>${age} 岁</option>`).join("")}
    </select></label>${dataRows(lines)}<p class="muted">账本按零实际收益路径结算。其他行情可在风险测试查看。</p>`;
}

function renderRisk() {
  const lastRevealed = Math.max(state.step, state.alternate?.step ?? 0);
  const plan = planFor(state, lastRevealed);
  const paths = scenarioPaths(plan.endAge - plan.startAge + 1);
  const current = evaluateRisk(plan, paths);
  const result = hypothesis ? evaluateRisk({ ...plan, event: hypothesis }, paths) : current;
  const alternate = state.alternate ? evaluateRisk(planFor({ ...state, ...state.alternate }, lastRevealed), paths) : null;
  const countRow = `${result.passed} / ${paths.length}`;
  byId("risk-content").innerHTML = `
    <div class="risk-layout">
      <article class="paper">
        <h2>${hypothesis ? `加入 ${hypothesis.age} 岁的一笔开支后` : "当前路线"}</h2>
        <p class="risk-count">${countRow}</p><p class="risk-summary">条假设情景撑到规划终点</p>
        ${dataRows([["覆盖至少九成所需的起始资产", yuan(result.required)], ["距该门槛还差", yuan(result.additional)]])}
        ${hypothesis
          ? `<p class="muted comparison">加一笔 ${wan(hypothesis.amount)} 支出前，${current.passed} 条路径通过。</p>${button("清除这笔假设支出", "clear-hypothesis", "1")}`
          : button("试一笔意外支出", "dialog", "hypothesis")}
        ${alternate ? `<p class="muted comparison">同一批行情下，当前路线通过 ${current.passed} 条，存档路线通过 ${alternate.passed} 条。</p>` : ""}
      </article>
      <article class="paper">
        <h2>10 条人民币假设情景</h2>
        <ul class="scenario-list">${result.outcomes.map((item) => `<li><span>${item.label}</span><span>${item.passes ? "通过" : item.firstGap ? `${item.firstGap.age} 岁出现缺口` : "低于期末目标"}</span></li>`).join("")}</ul>
        <p class="muted">测试以已揭晓事件为前提，尚未决定的年份延续当前安排。通过比例只描述本组情景。</p>
      </article>
    </div>`;
}

function navigate(target) {
  if (!panelIds.includes(target)) return;
  for (const id of panelIds) byId(id).hidden = id !== target;
  for (const tab of document.querySelectorAll(".app-nav button")) {
    if (tab.dataset.go === target) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  if (target === "ledger") renderLedger();
  if (target === "risk") renderRisk();
  window.scrollTo(0, 0);
}

function advance(next, message, motion = false) {
  if (state === next) return;
  state = next;
  selectedYear = undefined;
  save();
  view = journeyView(state);
  renderJourney();
  navigate("journey");
  byId("status").textContent = message;
  byId("scene-title").focus({ preventScroll: true });
  if (motion && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    sceneAnimation?.cancel();
    sceneAnimation = document.querySelector(".scene-copy").animate(
      [{ opacity: .67, transform: "translateY(5px)" }, { opacity: 1, transform: "translateY(0)" }],
      { duration: 210, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
    );
  }
}

const numberField = (name, label, value, min, max, step = "any") =>
  `<label>${label}<input name="${name}" type="number" value="${value}" min="${min}" max="${max}" step="${step}" inputmode="${step === 1 ? "numeric" : "decimal"}" required></label>`;

function openDialog(type) {
  activeDialog = type;
  const setup = state.setup;
  const screens = {
    setup: {
      title: "带入自己的数字", note: "用这些数字开局。先走第一段，其他决定到了那一年再做。", action: "保存开局",
      fields: [
        numberField("initialAssets", "起始可动用资产（万元）", setup.initialAssets / 10_000, 0, 100_000),
        numberField("salary", "全职税后年收入（万元）", setup.salary / 10_000, 0, 100_000),
        numberField("livingCosts", "日常年开支（万元）", setup.livingCosts / 10_000, 0, 100_000),
        numberField("retirementAge", "目标退休年龄", setup.retirementAge, 45, 65, 1),
      ].join(""),
    },
    new: {
      title: "新一局", note: "选择一个新开局。当前这局的进度会被替换。", action: "开始新一局",
      fields: `<label>开局<select name="story">
        ${Object.entries(stories).map(([key, story]) => `<option value="${key}" ${key === state.story ? "selected" : ""}>${story.title}</option>`).join("")}
      </select></label>`,
    },
    hypothesis: {
      title: "试一笔意外支出", note: "这笔支出只用来重测风险，本局的账本继续按旅程结算。", action: "加入风险测试",
      fields: [
        numberField("age", "发生年龄", hypothesis?.age ?? Math.min(actualRetirement(state) + 2, 79), 30, 79, 1),
        numberField("amount", "额外支出（万元）", (hypothesis?.amount ?? 100_000) / 10_000, 0.01, 100_000),
      ].join(""),
    },
  };
  const screen = screens[type];
  byId("editor-title").textContent = screen.title;
  byId("editor-note").textContent = screen.note;
  byId("editor-fields").innerHTML = screen.fields;
  byId("editor-action").textContent = screen.action;
  dialog.showModal();
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const values = new FormData(form);
  const amount = (key) => Math.round(Number(values.get(key)) * 1_000_000) / 100;
  dialog.close();
  if (activeDialog === "hypothesis") {
    hypothesis = { age: Number(values.get("age")), amount: amount("amount"), kind: "expense" };
    renderRisk();
    return;
  }
  hypothesis = null;
  if (activeDialog === "new") {
    advance(newJourney(values.get("story")), "新一局已开始。");
    return;
  }
  advance(newJourney(state.story, {
    initialAssets: amount("initialAssets"), salary: amount("salary"), livingCosts: amount("livingCosts"),
    retirementAge: Number(values.get("retirementAge")),
  }), "已更新开局的数字。");
});

document.addEventListener("click", (event) => {
  const element = event.target.closest("button");
  if (!element) return;
  const data = element.dataset;
  const pointer = event.detail > 0;
  if (data.go) navigate(data.go);
  if (data.dialog) openDialog(data.dialog);
  if (data.choose) advance(choose(state, data.choose), "", pointer);
  if (data.rewind) advance(rewind(state, Number(data.rewind)), "上一条路线已存档，可以随时切回。", pointer);
  if (data.route) advance(switchRoute(state), "已切换路线。", pointer);
  if (data.clearHypothesis) {
    hypothesis = null;
    renderRisk();
  }
});

byId("ledger-content").addEventListener("change", (event) => {
  if (event.target.id !== "ledger-age") return;
  selectedYear = Number(event.target.value);
  renderLedger();
  byId("ledger-age").focus();
});
byId("cancel-edit").addEventListener("click", () => dialog.close());
save();
view = journeyView(state);
renderJourney();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch((error) => console.warn("Offline cache unavailable", error));
}
