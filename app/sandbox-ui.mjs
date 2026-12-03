import {
  actionTypes, advanceSandbox, forkSandbox, goalProgress, goalTypes, newSandbox,
  openingDefaults, restoreSandbox, sandboxView, selectSandboxRoute, stressSandbox,
} from "./sandbox.mjs";

const at = (id) => document.getElementById(id);
const number = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1 });
const money = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 0 });
const short = (value) => Math.abs(value) >= 10_000 ? `${number.format(value / 10_000)} 万` : money.format(value);
const format = (value) => money.format(value);
const signed = (value) => value > 0 ? `+${short(value)}` : short(value);
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));
const titles = {
  buy: "买房", sell: "卖房", budget: "调整生活开支", work: "调整工作收入", allocation: "调整投资配置",
  retire: "退休", expense: "安排一笔支出", income: "加入一笔收入",
};
const goalNames = { cash: "资金目标", home: "购房目标", retire: "退休目标" };
const panels = ["timeline", "goals", "ledger", "risk"];
const dialog = at("editor");
const form = at("editor-form");
const key = "lifewealth-sandbox";
let state = restoreSandbox(readLocal());
let current = "timeline";
let data;
let editor;
let selectedAge;
let comparison;
let notice = "";
let canSave = true;

function readLocal() {
  try { return localStorage.getItem(key); } catch { return null; }
}

function save() {
  try { localStorage.setItem(key, JSON.stringify(state)); } catch { canSave = false; }
}

const button = (label, attribute, value, style = "text-action") =>
  `<button type="button" class="${style}" data-${attribute}="${esc(value)}">${esc(label)}</button>`;
const selectHtml = (name, label, list, selected) => `<label>${label}<select name="${name}" id="field-${name}">
  ${list.map(([id, text]) => `<option value="${esc(id)}" ${id === selected ? "selected" : ""}>${esc(text)}</option>`).join("")}</select></label>`;
const numberField = (id, label, value, min = 0, max = 100_000, step = "any") => `<label>${label}
  <input type="number" name="${id}" value="${value}" min="${min}" max="${max}" step="${step}" inputmode="${step === 1 ? "numeric" : "decimal"}" required></label>`;
const amountField = (id, label, value) => numberField(id, `${label}（万元）`, value / 10_000);
const textField = (id, label, value, placeholder = "") => `<label>${label}<input name="${id}" value="${esc(value)}" placeholder="${esc(placeholder)}" maxlength="42"></label>`;
const pairs = (...fields) => `<div class="pair">${fields.join("")}</div>`;
const rowsHtml = (rows) => `<dl class="row-list">${rows.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>`;

function describe(action) {
  const name = action.name || titles[action.type];
  const suffix = {
    buy: () => `首付 ${short(action.down)}`,
    sell: () => `成交价 ${short(action.amount)}`,
    work: () => `年收入 ${short(action.amount)}`,
    allocation: () => `股票 ${number.format(action.stock * 100)}% · 债券 ${number.format(action.bond * 100)}%`,
    budget: () => `日常 ${short(action.living)} / 年`,
    expense: () => short(action.amount),
    income: () => short(action.amount),
  }[action.type]?.();
  return suffix ? `${name} · ${suffix}${action.years > 1 ? ` / 年，持续 ${action.years} 年` : ""}` : name;
}

function renderTimeline() {
  const { route, opening } = state;
  const { liquid, balances, latest, gap, done, last } = data;
  const settled = latest?.age ?? opening.age - 1;
  const summary = gap
    ? `<strong class="gap-label">${gap.age} 岁还差 ${format(gap.gap)}。</strong> 可以在当年增加收入或调整未结算的开支。`
    : done
      ? `已走到规划终点。可动用资产 <strong>${format(liquid)}</strong>。`
      : `年初可动用资产 <strong>${format(liquid)}</strong>${latest?.home ? ` · 房贷余额 ${short(latest.debt)}` : ""}`;
  at("life-overview").innerHTML = `
    <div class="life-now">
      <p class="route-name">${esc(route.title)}</p>
      <h1 id="current-age" tabindex="-1">${done ? opening.end : route.age} 岁</h1>
      <p class="lead">${summary}</p>
      <dl class="positions">${[
        ["现金", balances.cash], ["股票", balances.stock], ["债券", balances.bond],
      ].map(([label, value]) => `<div><dt>${label}</dt><dd>${short(value)}</dd></div>`).join("")}</dl>
      <div class="life-actions">
        ${done ? button("查看目标", "panel", "goals", "primary") : button(gap ? "重算这一年" : "推进一年", "advance", 1, "primary")}
        ${done ? button("查看结算账本", "panel", "ledger", "utility") : gap
          ? button("调整当年安排", "dialog", "decision", "utility")
          : button("最多推进五年", "advance", 5, "utility")}
      </div>
    </div>
    <figure class="overview-art"><img src="./assets/wukang-road.webp" alt=""></figure>`;

  const event = last?.surprise;
  const settledNote = latest && `${settled} 岁已结算，投资损益 ${signed(latest.investedGain)}。`;
  const lastEvent = event && `${last.age} 岁 · ${event.name}（${signed(event.change)}）`;
  at("year-feedback").textContent = notice || lastEvent || settledNote || "";
  const upcoming = route.actions.filter(({ age, years }) => age + (years ?? 1) > route.age).toSorted((a, b) => a.age - b.age);
  at("schedule").innerHTML = upcoming.length ? `
    <ul class="line-list">${upcoming.map((action) => `<li><span class="line-year">${action.age} 岁</span>
      <span class="line-name">${esc(describe(action))}</span>${action.age >= route.age ? button("编辑", "edit-action", action.id) : '<span class="line-year">进行中</span>'}</li>`).join("")}</ul>`
    : `<div class="empty">${done ? "从账本打开任意一个年份，可以另开路线。" : "你可以先推进，也可以安排将来的决定。"}
      ${done ? "" : `<div class="shortcuts">${button("安排买房", "quick", "buy", "utility")}
        ${button("调整投资", "quick", "allocation", "utility")}</div>`}</div>`;
  document.querySelector('[data-dialog="decision"]').hidden = done;
  at("storage-caption").textContent = canSave ? "自动保存在本机" : "浏览器存档不可用";
  at("routes").innerHTML = state.branches.length ? `
    <ul class="line-list">${state.branches.toReversed().map((other) =>
      `<li class="route-line"><span class="line-name">${esc(other.title)}<small>走到 ${Math.min(other.age, opening.end)} 岁</small></span>
       ${button("继续这条", "route", other.id)}</li>`).join("")}</ul>`
    : `<p class="empty">${settled >= opening.age ? "在账本选一个已经走过的年份，可以从那一年另开一条路线。" : "推进后就能从走过的年份开出分支。"} </p>`;
}

function renderGoals() {
  const goals = state.route.goals;
  at("goal-list").innerHTML = goals.map((goal) => {
    const progress = goalProgress(goal, data.rows, state.opening.assets);
    const isCash = goal.kind === "cash";
    const title = goal.name || goalNames[goal.kind];
    const label = isCash ? `${short(progress.value)} / ${short(goal.amount)}`
      : progress.reached ? "已达到" : progress.due ? "到期时未达到" : "还在路上";
    const ratio = isCash ? Math.min(1, progress.value / goal.amount) : Number(progress.reached);
    return `<article class="paper goal-card"><p class="goal-date">${goal.age} 岁年底 · ${goalNames[goal.kind]}</p>
      <h2>${esc(title)}</h2><p class="goal-value">${label}</p>
      <progress max="1" value="${ratio}" aria-label="${esc(title)}进度"></progress>
      ${button("编辑目标", "edit-goal", goal.id)}</article>`;
  }).join("");
  if (!goals.length) at("goal-list").innerHTML = '<p class="empty">添加一个资金、住房或退休目标。</p>';
}

function renderLedger() {
  const { rows, liquid } = data;
  if (!rows.length) {
    at("ledger-content").innerHTML = `<h2>起始资产 ${format(liquid)}</h2><p class="muted">推进一年后可以回看收支与投资损益。</p>`;
    return;
  }
  const row = rows.find(({ age }) => age === selectedAge) ?? rows.at(-1);
  const values = [
    ["年初可动用资产", format(row.starting)], ["工资", format(row.wages)],
    ["养老金", format(row.pension)], ["日常开支", format(row.living)],
    ["租金或房屋维护", format(row.housingCost)], ["房贷还款", format(row.installment)],
    ["买卖房屋现金流", format(row.housingTransaction)], ["手动添加的额外收支", format(row.extra)],
  ];
  if (row.surprise) values.push([row.surprise.name, format(row.surprise.change)]);
  if (row.liquid === undefined) values.push(["当年资金缺口", format(row.gap)]);
  else values.push(["投资损益", format(row.investedGain)], ["年末可动用资产", format(row.liquid)], ["房贷余额", format(row.debt)], ["年末净资产", format(row.netWorth)]);
  at("ledger-content").innerHTML = `
    <div class="ledger-buttons">${selectHtml("ledgerAge", "查看年龄", rows.map(({ age }) => [age, `${age} 岁`]), row.age)}
    ${row.age < state.route.age ? button("从这一年开分支", "fork", row.age, "utility") : ""}</div>`
    + rowsHtml(values)
    + (row.changes.length ? `<p class="muted">当年安排 · ${row.changes.map((action) => esc(describe(action))).join("；")}</p>` : "")
    + (row.skipped.length ? '<p class="muted">有住房决定因当时的持有状态而未执行。</p>' : "");
}

function renderRisk() {
  const result = stressSandbox(state);
  const branch = state.branches.find((candidate) => candidate.id === comparison) ?? state.branches.at(-1);
  const tested = branch ? stressSandbox(state, branch) : null;
  const summary = (route, values) => `<article class="paper"><h2>${esc(route.title)}</h2>
    <p class="risk-count">${values.passed} / ${values.trials}</p><p class="risk-summary">条假设情景撑过规划期</p>
    ${rowsHtml([["撑过至少九成情景所需起始本金", format(values.required)], ["距该门槛还差", format(Math.max(0, values.required - state.opening.assets))]])}
    <p class="muted">${values.earliest === null ? "这批情景均可结算到终点。" : `最早在 ${values.earliest} 岁出现缺口。`}</p></article>`;
  at("risk-content").innerHTML = (tested ? selectHtml("compare", "对照这条路线", state.branches.map(({ id, title }) => [id, title]), branch.id) : "")
    + `<div class="risk-layout tab-future">${summary(state.route, result)}${tested ? summary(branch, tested) : ""}</div>
      <p class="muted tab-future">从同一开局复跑。每轮对照共享人民币实际收益与外部事件假设，通过数描述这批情景。</p>`;
}

function show(panel, scroll = true) {
  if (!panels.includes(panel)) return;
  current = panel;
  panels.forEach((id) => { at(id).hidden = id !== panel; });
  document.querySelectorAll(".app-nav button").forEach((tab) => {
    if (tab.dataset.panel === panel) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  });
  if (panel === "timeline") renderTimeline();
  if (panel === "goals") renderGoals();
  if (panel === "ledger") renderLedger();
  if (panel === "risk") renderRisk();
  if (scroll) window.scrollTo(0, 0);
}

function update(next, panel = current, message = "") {
  state = next;
  notice = message;
  save();
  data = sandboxView(state);
  show(panel, panel !== current);
}

function openEditor(kind, item = null, preset = "") {
  const { route, opening } = state;
  editor = { kind, item, preset };
  at("editor-error").textContent = "";
  at("editor-remove").hidden = !item;
  const fields = at("editor-fields");
  const note = at("editor-note");
  const action = at("editor-action");
  if (kind === "opening") {
    at("editor-title").textContent = "开局设定";
    note.textContent = "使用这组条件开一局。当前开局下的路线会被替换。";
    action.textContent = "用这些设定开局";
    fields.innerHTML = pairs(numberField("age", "起始年龄", opening.age, 18, 80, 1), numberField("end", "规划终点", opening.end, 19, 110, 1))
      + pairs(amountField("assets", "起始可动用资产", opening.assets), amountField("salary", "税后年收入", opening.salary))
      + pairs(amountField("living", "日常年开支", opening.living), amountField("rent", "年租金", opening.rent))
      + pairs(numberField("pensionAge", "开始领取养老金年龄", opening.pensionAge, 18, 110, 1), amountField("pension", "年养老金", opening.pension));
  } else if (kind === "decision") {
    const type = item?.type ?? (preset || "budget");
    at("editor-title").textContent = item ? "编辑决定" : "安排决定";
    note.textContent = "可以安排在今年或未来。走到这一年时，决定才会写进账本。";
    action.textContent = "保存决定";
    const age = item?.age ?? (preset === "buy" ? Math.max(route.age, Math.min(35, opening.end)) : route.age);
    fields.innerHTML = pairs(numberField("age", "执行年龄", age, route.age, opening.end, 1), selectHtml("kind", "决定类型", actionTypes.map((id) => [id, titles[id]]), type))
      + '<div id="detail-fields"></div>';
    decisionFields(type, item);
  } else {
    const type = item?.kind ?? "cash";
    at("editor-title").textContent = item ? "编辑目标" : "添加目标";
    note.textContent = "目标在截止年份结算。可以同时跟踪多项。";
    action.textContent = "保存目标";
    fields.innerHTML = textField("name", "目标名称", item?.name, "例如 留一笔学费")
      + pairs(numberField("age", "截止年龄", item?.age ?? Math.min(opening.end, route.age + 5), opening.age, opening.end, 1),
        selectHtml("kind", "目标类型", goalTypes.map((id) => [id, goalNames[id]]), type))
      + '<div id="detail-fields"></div>';
    goalFields(type, item);
  }
  dialog.showModal();
}

function decisionFields(type, item) {
  const previous = item?.type === type ? item : null;
  const { opening } = state;
  const fields = {
    buy: () => pairs(amountField("price", "房屋总价", previous?.price ?? 2_500_000), amountField("down", "首付", previous?.down ?? 950_000))
      + pairs(numberField("term", "还款年数", previous?.term ?? 15, 1, 50, 1), numberField("rate", "年利率（%）", (previous?.rate ?? 0.0275) * 100, 0, 30))
      + amountField("maintenance", "年度维护", previous?.maintenance ?? 10_000),
    sell: () => amountField("amount", "预计成交价", previous?.amount ?? 2_500_000),
    budget: () => pairs(amountField("living", "日常年开支", previous?.living ?? opening.living), amountField("rent", "年租金", previous?.rent ?? opening.rent)),
    work: () => textField("name", "备注", previous?.name, "例如 转岗或暂停工作") + amountField("amount", "新税后年收入", previous?.amount ?? opening.salary),
    allocation: () => '<div class="preset-row">'
      + [["稳健", "15,45"], ["均衡", "45,35"], ["偏股票", "75,20"]].map(([label, value]) => button(label, "weights", value, "utility")).join("")
      + '</div>' + pairs(numberField("stock", "股票比例（%）", Math.round((previous?.stock ?? opening.stock) * 100), 0, 100, 1),
        numberField("bond", "债券比例（%）", Math.round((previous?.bond ?? opening.bond) * 100), 0, 100, 1))
      + '<p class="muted">其余比例留作现金。</p>',
    retire: () => '<p class="muted">当年停止领工资，达到预设年龄后领取养老金。</p>',
    expense: () => textField("name", "这笔支出的用途", previous?.name, "例如 进修")
      + pairs(amountField("amount", "每年支出", previous?.amount ?? 100_000), numberField("years", "持续年数", previous?.years ?? 1, 1, 30, 1)),
    income: () => textField("name", "这笔收入的来源", previous?.name, "例如 额外项目")
      + pairs(amountField("amount", "每年收入", previous?.amount ?? 100_000), numberField("years", "持续年数", previous?.years ?? 1, 1, 30, 1)),
  };
  at("detail-fields").innerHTML = fields[type]();
}

function goalFields(type, item) {
  at("detail-fields").innerHTML = type === "cash" ? numberField("amount", "需要的资金（万元）", (item?.amount ?? 800_000) / 10_000, 0.01) : "";
}

const nextId = (items) => Math.max(0, ...items.map(({ id }) => id)) + 1;
const upsert = (items, next) => items.some(({ id }) => id === next.id)
  ? items.map((item) => item.id === next.id ? next : item) : [...items, next];
const error = (message) => { at("editor-error").textContent = message; };

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const fields = new FormData(form);
  const get = (name) => fields.get(name);
  const int = (name) => Number(get(name));
  const amount = (name) => Math.round(int(name) * 1_000_000) / 100;
  const { route, opening } = state;
  if (editor.kind === "opening") {
    if (int("age") >= int("end")) return error("规划终点应晚于起始年龄。");
    dialog.close();
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    update(newSandbox({
      ...openingDefaults, age: int("age"), end: int("end"), assets: amount("assets"),
      salary: amount("salary"), living: amount("living"), rent: amount("rent"),
      pension: amount("pension"), pensionAge: int("pensionAge"),
    }, seed), "timeline");
    return;
  }
  if (editor.kind === "goal") {
    const kind = get("kind");
    const goal = { id: editor.item?.id ?? nextId(route.goals), kind, name: get("name").trim(), age: int("age") };
    if (kind === "cash") goal.amount = amount("amount");
    dialog.close();
    update({ ...state, route: { ...route, goals: upsert(route.goals, goal) } }, "goals");
    return;
  }
  const type = get("kind");
  const written = { id: editor.item?.id ?? nextId(route.actions), age: int("age"), type };
  if (["expense", "income", "work", "sell"].includes(type)) {
    written.amount = amount("amount");
    written.name = get("name")?.trim() || "";
  }
  if (type === "expense" || type === "income") written.years = int("years");
  if (type === "buy") {
    Object.assign(written, { price: amount("price"), down: amount("down"), maintenance: amount("maintenance"), rate: int("rate") / 100, term: int("term") });
    if (written.price <= 0 || written.down > written.price) return error("房价须大于零，首付不能超过房价。");
  }
  if (type === "allocation") {
    Object.assign(written, { stock: int("stock") / 100, bond: int("bond") / 100 });
    if (int("stock") + int("bond") > 100) return error("股票与债券比例合计不能超过 100%。");
  }
  if (type === "budget") Object.assign(written, { living: amount("living"), rent: amount("rent") });
  if (written.age < route.age || written.age > opening.end) return error("请选择尚未结算的年龄。");
  dialog.close();
  update({ ...state, route: { ...route, actions: upsert(route.actions, written) } }, "timeline", `已安排 ${written.age} 岁 · ${written.name || titles[type]}。`);
});

document.addEventListener("click", (event) => {
  const clicked = event.target.closest("button");
  if (!clicked) return;
  const props = clicked.dataset;
  if (props.panel) {
    notice = "";
    show(props.panel);
  }
  if (props.advance) {
    update(advanceSandbox(state, Number(props.advance)), "timeline");
    at("current-age").focus({ preventScroll: true });
  }
  if (props.dialog) openEditor(props.dialog);
  if (props.quick) openEditor("decision", null, props.quick);
  if (props.editAction) openEditor("decision", state.route.actions.find(({ id }) => id === Number(props.editAction)));
  if (props.editGoal) openEditor("goal", state.route.goals.find(({ id }) => id === Number(props.editGoal)));
  if (props.route) {
    selectedAge = undefined;
    update(selectSandboxRoute(state, Number(props.route)), "timeline");
  }
  if (props.fork) {
    selectedAge = undefined;
    update(forkSandbox(state, Number(props.fork)), "timeline", "原路线已保存。可以在这里改一个决定再往前走。");
  }
  if (Object.hasOwn(props, "close")) dialog.close();
  if (props.weights) {
    const [stock, bond] = props.weights.split(",");
    form.elements.stock.value = stock;
    form.elements.bond.value = bond;
  }
});

document.addEventListener("change", (event) => {
  const { id, value } = event.target;
  if (id === "field-ledgerAge") {
    selectedAge = Number(value);
    renderLedger();
    at(id).focus();
  }
  if (id === "field-compare") {
    comparison = Number(value);
    renderRisk();
    at(id).focus();
  }
  if (id === "field-kind") {
    at("editor-error").textContent = "";
    if (editor.kind === "decision") decisionFields(value, editor.item);
    if (editor.kind === "goal") goalFields(value, editor.item);
  }
});

at("editor-remove").addEventListener("click", () => {
  const branch = editor.kind === "goal" ? "goals" : "actions";
  dialog.close();
  update({ ...state, route: { ...state.route, [branch]: state.route[branch].filter(({ id }) => id !== editor.item.id) } });
});

update(state);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(console.warn);
