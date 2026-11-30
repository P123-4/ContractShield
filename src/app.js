import { addDaysISO, canPerformAction, daysBetweenISO, getLifecycleStage, getNoticeDate, getRisk, isValidISODate, LIFECYCLE_STAGES, makeSeedContracts, STORAGE_KEY } from "./contract-data.js";

document.documentElement.classList.add("js");
const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
if (!prefersReducedMotion) document.documentElement.classList.add("page-entering");
const revealFailSafe = () => {
  document.documentElement.classList.remove("js", "page-entering");
};
window.addEventListener("error", revealFailSafe, { once: true });
window.addEventListener("unhandledrejection", revealFailSafe, { once: true });

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const dateNow = new Date();
const todayISO = `${dateNow.getFullYear()}-${String(dateNow.getMonth() + 1).padStart(2, "0")}-${String(dateNow.getDate()).padStart(2, "0")}`;
const formatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const moneyFormatter = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
let storageWarning = false;
let contracts = loadContracts();
let activeContractId = null;
let toastTimeout;
let deferredInstallPrompt = null;
let revealObserver = null;
let lastInstallTrigger = null;
let lastModalTrigger = null;
let lastDrawerTrigger = null;
let registerView = "table";
let sortBy = "renewalDate";
let sortDirection = "asc";
const selectedContracts = new Set();
let analysisTimeout;
const exitAnimationHandlers = new WeakMap();

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function loadContracts() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return makeSeedContracts(todayISO);
    const stored = JSON.parse(raw);
    if (Array.isArray(stored) && stored.every((item) => item && typeof item.id === "string" && Array.isArray(item.history))) return stored;
  } catch {
    storageWarning = true;
  }
  storageWarning = true;
  return makeSeedContracts(todayISO);
}

function saveContracts() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(contracts));
  } catch (error) {
    showToast("Could not save demo changes in this browser.");
    throw error;
  }
}

function formatDate(value) {
  if (!isValidISODate(value)) return "Not set";
  const [year, month, day] = value.split("-").map(Number);
  return formatter.format(new Date(Date.UTC(year, month - 1, day)));
}

function formatMoney(value) {
  return moneyFormatter.format(Number(value) || 0);
}

function countUp(element, value, formatter = String) {
  const target = Number(value) || 0;
  const alreadyAnimated = element.dataset.counted === "true";
  element.dataset.counted = "true";
  element.dataset.countTarget = String(target);
  if (alreadyAnimated || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    element.textContent = formatter(target);
    return;
  }
  const startedAt = performance.now();
  const duration = 720;
  const update = (now) => {
    if (element.dataset.countTarget !== String(target)) return;
    const progress = Math.min((now - startedAt) / duration, 1);
    const eased = 1 - (1 - progress) ** 3;
    element.textContent = formatter(Math.round(target * eased));
    if (progress < 1) requestAnimationFrame(update);
  };
  requestAnimationFrame(update);
}

function getDaysToRenewal(contract) {
  return daysBetweenISO(todayISO, contract.renewalDate);
}

function getDaysToNotice(contract) {
  const noticeDate = getNoticeDate(contract);
  return noticeDate ? daysBetweenISO(todayISO, noticeDate) : null;
}

function currentRole() {
  return $("#role-select").value.toLowerCase();
}

function hasPermission(action, contract) {
  return canPerformAction(currentRole(), action, contract);
}

function riskPill(contract) {
  const risk = getRisk(contract, todayISO);
  return `<span class="risk-pill ${risk.level}" aria-label="${escapeHTML(risk.level)} risk, score ${risk.score} out of 100"><span class="risk-dot" aria-hidden="true"></span>${escapeHTML(risk.level)}<span class="risk-score">${risk.score}</span></span>`;
}

function initials(name) {
  const parts = (name || "Unassigned").trim().split(/\s+/);
  return parts.slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
}

function syncFloatingLabels(root) {
  $$(".floating-field", root).forEach((label) => {
    const input = $("input", label);
    label.classList.toggle("has-value", Boolean(input.value));
  });
}

function render() {
  populateCategoryFilter();
  renderDashboard();
  renderRegister();
  $("#contract-nav-count").textContent = contracts.length;
  if (activeContractId) renderDetail(activeContractId);
  applyRolePermissions();
}

function renderDashboard() {
  const active = contracts.filter((item) => getLifecycleStage(item, todayISO) !== "Renewed");
  const approaching = active.filter((item) => {
    const days = getDaysToRenewal(item);
    return days !== null && days >= 0 && days <= 90;
  }).sort((a, b) => getDaysToRenewal(a) - getDaysToRenewal(b));
  const highRisk = active.filter((item) => getRisk(item, todayISO).level === "high").sort((a, b) => getRisk(b, todayISO).score - getRisk(a, todayISO).score);
  countUp($("#stat-renewals"), approaching.length);
  countUp($("#stat-high-risk"), highRisk.length);
  countUp($("#stat-arr"), active.reduce((sum, item) => sum + Number(item.annualValue || 0), 0), formatMoney);
  countUp($("#stat-unowned"), active.filter((item) => !item.owner?.trim()).length);

  $("#renewals-list").innerHTML = approaching.length ? approaching.slice(0, 4).map((item, index) => {
    const days = getDaysToRenewal(item);
    const deadline = getNoticeDate(item);
    return `<button class="renewal-row" type="button" data-open-contract="${escapeHTML(item.id)}" data-reveal="fade-up" data-reveal-delay="${index * 55}">
      <span class="vendor-logo ${vendorColor(item.vendor)}">${escapeHTML(initials(item.vendor))}</span>
      <span class="renewal-copy"><strong>${escapeHTML(item.vendor)}</strong><span>${escapeHTML(item.name)}</span></span>
      <span class="renewal-date"><strong>${escapeHTML(formatDate(item.renewalDate))}</strong><span>Notice by ${escapeHTML(formatDate(deadline))}</span></span>
      <span class="days-left ${days <= 30 ? "urgent" : ""}">${days}d</span>
    </button>`;
  }).join("") : `<div class="inline-empty"><span aria-hidden="true">✓</span><strong>All clear</strong><span>No renewals in the next 90 days.</span></div>`;

  const urgent = [];
  active.forEach((item) => {
    const noticeDays = getDaysToNotice(item);
    const renewalDays = getDaysToRenewal(item);
    if (noticeDays !== null && noticeDays <= 30 && (renewalDays ?? -1) >= 0) {
      urgent.push({ item, kind: "Notice deadline", detail: noticeDays < 0 ? `Notice window open · renewal in ${renewalDays} days` : `Notice due in ${noticeDays} days`, priority: noticeDays < 0 ? 0 : noticeDays });
    }
    if (!item.owner?.trim()) urgent.push({ item, kind: "Owner needed", detail: "No contract owner assigned", priority: 40 });
    const flagged = (item.clauses || []).filter((clause) => clause.risk === "high").length;
    if (flagged) urgent.push({ item, kind: "Clause flagged", detail: `${flagged} clause${flagged === 1 ? "" : "s"} need human review`, priority: 50 });
  });
  urgent.sort((a, b) => a.priority - b.priority);
  $("#risk-total").textContent = `${urgent.length} actions`;
  $("#urgent-list").innerHTML = urgent.length ? urgent.slice(0, 5).map(({ item, kind, detail }, index) => `
    <button class="risk-row urgent-card" type="button" data-open-contract="${escapeHTML(item.id)}" data-reveal="fade-up" data-reveal-delay="${index * 55}">
      <span class="risk-alert-icon" aria-hidden="true">${kind === "Owner needed" ? "↗" : kind === "Clause flagged" ? "§" : "!"}</span>
      <span class="risk-copy"><strong>${escapeHTML(item.vendor)} <span class="urgent-kind">${escapeHTML(kind)}</span></strong><span>${escapeHTML(detail)}</span></span>
      <span class="risk-score-large">${getRisk(item, todayISO).score}<small>/100</small></span>
    </button>`).join("") : `<div class="inline-empty"><span aria-hidden="true">✓</span><strong>No urgent actions</strong><span>Nothing is due in the next 30 days.</span></div>`;

  renderTimeline(active);
  const grouped = active.reduce((map, item) => {
    const entry = map.get(item.vendor) || { value: 0, contracts: 0, risk: 0 };
    entry.value += Number(item.annualValue || 0);
    entry.contracts += 1;
    entry.risk += getRisk(item, todayISO).score;
    map.set(item.vendor, entry);
    return map;
  }, new Map());
  const vendors = [...grouped].sort((a, b) => b[1].value - a[1].value);
  const totalExposure = vendors.reduce((sum, [, data]) => sum + data.value, 0);
  $("#vendor-list").innerHTML = vendors.length ? vendors.map(([vendor, data], index) => {
    const exposure = totalExposure ? Math.round((data.value / totalExposure) * 100) : 0;
    return `
    <button class="vendor-card glass" type="button" data-vendor-filter="${escapeHTML(vendor)}" data-reveal="scale-in" data-reveal-delay="${index * 55}">
      <span class="vendor-logo ${vendorColor(vendor)}">${escapeHTML(initials(vendor))}</span>
      <span class="vendor-card-name"><strong>${escapeHTML(vendor)}</strong><small>Fictional vendor</small></span>
      <span class="vendor-card-metrics"><span><small>Annual spend</small><strong>${escapeHTML(formatMoney(data.value))}</strong></span><span><small>Active contracts</small><strong>${data.contracts}</strong></span><span><small>Avg. risk</small><strong>${Math.round(data.risk / data.contracts)}<small>/100</small></strong></span></span>
      <span class="vendor-exposure"><span class="vendor-exposure-label"><span>Portfolio exposure</span><strong>${exposure}%</strong></span><span class="vendor-meter" role="progressbar" aria-label="${escapeHTML(vendor)} share of active portfolio value" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${exposure}" aria-valuetext="${exposure}% of active portfolio"><span class="vendor-meter-fill" data-exposure-scale="${(exposure / 100).toFixed(2)}"></span></span></span>
    </button>`;
  }).join("") : `<div class="inline-empty">No active vendor records yet.</div>`;
  $$(".vendor-meter-fill", $("#vendor-list")).forEach((fill) => {
    fill.style.setProperty("--exposure-scale", fill.dataset.exposureScale);
  });
}

function renderTimeline(active) {
  const timeline = $("#renewal-timeline");
  const visible = active.filter((item) => {
    const noticeDays = getDaysToNotice(item);
    const renewalDays = getDaysToRenewal(item);
    return noticeDays !== null && renewalDays !== null && renewalDays >= 0 && renewalDays <= 180;
  }).sort((a, b) => getDaysToRenewal(a) - getDaysToRenewal(b));
  timeline.innerHTML = visible.length ? visible.map((item, index) => {
    const noticeDays = getDaysToNotice(item);
    const renewalDays = getDaysToRenewal(item);
    const urgency = noticeDays <= 30 ? "urgent" : noticeDays <= 60 ? "soon" : "safe";
    return `<button class="timeline-row" type="button" data-open-contract="${escapeHTML(item.id)}" data-reveal="fade-up" data-reveal-delay="${index * 60}" aria-label="${escapeHTML(item.vendor)}: notice ${escapeHTML(formatDate(getNoticeDate(item)))}, renew ${escapeHTML(formatDate(item.renewalDate))}">
      <span class="timeline-vendor"><span class="vendor-logo small ${vendorColor(item.vendor)}">${escapeHTML(initials(item.vendor))}</span><span><strong>${escapeHTML(item.vendor)}</strong><small>${escapeHTML(item.name)}</small></span></span>
      <span class="timeline-track" data-urgency="${urgency}"><span class="timeline-window pos-${positionBucket(Math.max(0, noticeDays) / 180 * 100)} width-${Math.max(5, positionBucket((renewalDays - Math.max(0, noticeDays)) / 180 * 100))}"></span><span class="timeline-notice pos-${positionBucket(Math.max(0, noticeDays) / 180 * 100)}" title="Notice deadline"></span><span class="timeline-renewal pos-${positionBucket(renewalDays / 180 * 100)}" title="Renewal date"></span></span>
      <span class="timeline-date">${renewalDays}d</span>
    </button>`;
  }).join("") : `<div class="inline-empty">No contracts renew in the next 180 days.</div>`;
}

function vendorColor(vendor) {
  const colors = ["lavender", "mint", "peach", "sky", "rose"];
  return colors[[...vendor].reduce((sum, char) => sum + char.charCodeAt(0), 0) % colors.length];
}

function applyRolePermissions(contextContract) {
  const permissions = $$("[data-permission]");
  permissions.forEach((element) => {
    const contractId = element.dataset.saveContract
      || element.dataset.resolveAlert
      || element.dataset.markReviewed
      || element.dataset.stageSelect;
    const contract = contractId ? contracts.find((item) => item.id === contractId) : contextContract || activeContractId && contracts.find((item) => item.id === activeContractId);
    const allowed = hasPermission(element.dataset.permission, contract);
    element.disabled = !allowed;
    if (!allowed) element.title = "This demo role cannot perform this action.";
    else element.removeAttribute("title");
  });
  $("#role-description").textContent = `${$("#role-select").value} preview · ${currentRole() === "viewer" ? "read-only" : currentRole() === "administrator" ? "all demo actions" : "limited demo actions"}`;
}

function changeLifecycleStage(id, stage) {
  const contract = contracts.find((item) => item.id === id);
  if (!contract || !LIFECYCLE_STAGES.includes(stage)) return;
  if (!hasPermission("lifecycle", contract)) return showToast("Your demo role cannot change this contract stage.");
  if (getLifecycleStage(contract, todayISO) === stage) return;
  contract.lifecycleStage = stage;
  contract.status = stage === "Renewed" ? "Renewed" : "Active";
  contract.reviewStatus = stage === "In Review" ? "Needs review" : contract.reviewStatus === "Needs review" ? "Reviewed" : contract.reviewStatus;
  addHistory(contract, "Lifecycle stage updated", `Contract moved to ${stage}.`);
  saveContracts();
  render();
  showToast(`Contract moved to ${stage}.`);
}

function renderRegister() {
  syncRiskFilterChips();
  const query = ($("#contract-search")?.value || "").trim().toLowerCase();
  const riskFilter = $("#risk-filter")?.value || "all";
  const categoryFilter = $("#category-filter")?.value || "all";
  const results = contracts.filter((item) => {
    const searchable = [item.vendor, item.name, item.owner, item.category, ...(item.clauses || []).map((clause) => `${clause.name} ${clause.evidence}`)].join(" ").toLowerCase();
    return (!query || searchable.includes(query))
      && (riskFilter === "all" || getRisk(item, todayISO).level === riskFilter)
      && (categoryFilter === "all" || item.category === categoryFilter);
  }).sort((a, b) => {
    const values = {
      vendor: [a.vendor, b.vendor],
      owner: [a.owner || "", b.owner || ""],
      renewalDate: [a.renewalDate, b.renewalDate],
      notice: [getNoticeDate(a) || "", getNoticeDate(b) || ""],
      annualValue: [Number(a.annualValue) || 0, Number(b.annualValue) || 0],
      risk: [getRisk(a, todayISO).score, getRisk(b, todayISO).score],
      stage: [getLifecycleStage(a, todayISO), getLifecycleStage(b, todayISO)],
    }[sortBy] || [a.renewalDate, b.renewalDate];
    const comparison = typeof values[0] === "number" ? values[0] - values[1] : String(values[0]).localeCompare(String(values[1]));
    return comparison * (sortDirection === "asc" ? 1 : -1);
  });

  $("#results-count").textContent = `${results.length} ${results.length === 1 ? "contract" : "contracts"}`;
  $("#contracts-table").innerHTML = results.map((item, index) => {
    const notice = getNoticeDate(item);
    const noticeDays = getDaysToNotice(item);
    const stage = getLifecycleStage(item, todayISO);
    const ownerMarkup = item.owner
      ? `<span class="owner-avatar" title="${escapeHTML(item.owner)}" aria-label="Owner: ${escapeHTML(item.owner)}">${escapeHTML(initials(item.owner))}</span>`
      : `<span class="owner-missing">Unassigned</span>`;
    return `<tr class="contract-row" data-reveal="slide-right" data-reveal-delay="${Math.min(index * 70, 420)}">
      <td data-label="Select"><label class="checkbox-hit-area"><input class="row-select" type="checkbox" data-select-contract="${escapeHTML(item.id)}" aria-label="Select ${escapeHTML(item.vendor)} contract"${selectedContracts.has(item.id) ? " checked" : ""}></label></td>
      <td class="contract-cell" data-label="Vendor / contract"><button class="contract-name-button" type="button" data-open-contract="${escapeHTML(item.id)}"><span class="vendor-logo small ${vendorColor(item.vendor)}">${escapeHTML(initials(item.vendor))}</span><span class="contract-cell-copy"><strong>${escapeHTML(item.vendor)}</strong><span>${escapeHTML(item.name)}</span></span></button></td>
      <td data-label="Owner"><span class="owner-cell">${ownerMarkup}</span></td>
      <td data-label="Renewal"><span class="date-cell">${escapeHTML(formatDate(item.renewalDate))}</span></td>
      <td class="notice-cell" data-label="Notice by"><span class="${noticeDays !== null && noticeDays <= 30 ? "date-urgent" : ""}">${escapeHTML(formatDate(notice))}</span>${deadlineProgress(item)}</td>
      <td class="value-cell" data-label="Annual value">${escapeHTML(formatMoney(item.annualValue))}</td>
      <td data-label="Risk">${riskPill(item)}</td>
      <td class="secondary-cell stage-cell" data-label="Lifecycle"><span class="stage-pill ${stageClass(stage)}">${escapeHTML(stage)}</span></td>
      <td class="secondary-cell action-cell" data-label="Actions"><button class="row-more" type="button" data-open-contract="${escapeHTML(item.id)}" aria-label="View ${escapeHTML(item.vendor)} contract">···</button></td>
    </tr>`;
  }).join("");
  $("#empty-results").classList.toggle("hidden", results.length > 0);
  $(".table-wrap").classList.toggle("hidden", results.length === 0 || registerView !== "table");
  $("#kanban-board").classList.toggle("hidden", registerView !== "kanban" || results.length === 0);
  $("#select-all").checked = results.length > 0 && results.every((item) => selectedContracts.has(item.id));
  renderKanban(results);
  renderBulkActions();
  applyRolePermissions();
  observeScrollElements();
}

function stageClass(stage) {
  return stage.toLowerCase().replaceAll(" ", "-");
}

function scoreBucket(score) {
  return Math.min(100, Math.max(0, Math.round(score / 5) * 5));
}

function positionBucket(position) {
  return Math.min(100, Math.max(0, Math.round(position / 5) * 5));
}

function deadlineProgress(contract) {
  const days = getDaysToNotice(contract);
  if (days === null) return "";
  const progress = positionBucket(Math.max(0, Math.min(90, days)) / 90 * 100);
  const urgency = days <= 30 ? "urgent" : days <= 60 ? "soon" : "safe";
  const remaining = days < 0 ? `${Math.abs(days)} days past deadline` : `${days} days remaining`;
  return `<span class="deadline-progress" data-urgency="${urgency}" role="progressbar" aria-label="Time remaining until notice deadline" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}" aria-valuetext="${remaining}"><span class="deadline-progress-fill width-${progress}"></span></span>`;
}

function syncRiskFilterChips(value = $("#risk-filter").value) {
  const group = $("#risk-filter-chips");
  group.dataset.active = value;
  $$(".filter-chip", group).forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.riskFilter === value));
  });
}

function renderKanban(results) {
  $("#kanban-board").innerHTML = LIFECYCLE_STAGES.map((stage) => {
    const cards = results.filter((item) => getLifecycleStage(item, todayISO) === stage);
    return `<section class="kanban-column" data-drop-stage="${escapeHTML(stage)}" aria-label="${escapeHTML(stage)} contracts">
      <header><span class="stage-pill ${stageClass(stage)}">${escapeHTML(stage)}</span><span>${cards.length}</span></header>
      <div class="kanban-cards">${cards.map((item) => {
        const risk = getRisk(item, todayISO);
        return `<article class="kanban-card glass" draggable="true" data-drag-contract="${escapeHTML(item.id)}" data-reveal="scale-in">
          <button class="kanban-open" type="button" data-open-contract="${escapeHTML(item.id)}"><span class="kanban-card-top"><strong>${escapeHTML(item.vendor)}</strong>${riskPill(item)}</span><span class="kanban-contract-name">${escapeHTML(item.name)}</span><span class="kanban-card-meta">${escapeHTML(formatDate(item.renewalDate))} · ${escapeHTML(item.owner || "Unassigned")}</span><span class="kanban-risk"><span class="risk-gauge-mini ${risk.level} score-${scoreBucket(risk.score)}"></span> Risk ${risk.score}/100</span></button>
          <label class="sr-only" for="stage-${escapeHTML(item.id)}">Move ${escapeHTML(item.vendor)} to lifecycle stage</label><select class="stage-select" id="stage-${escapeHTML(item.id)}" data-stage-select="${escapeHTML(item.id)}" data-permission="lifecycle" aria-label="Move ${escapeHTML(item.vendor)} to lifecycle stage">${LIFECYCLE_STAGES.map((option) => `<option${option === stage ? " selected" : ""}>${escapeHTML(option)}</option>`).join("")}</select>
        </article>`;
      }).join("") || `<p class="kanban-empty">No contracts in this stage.</p>`}</div>
    </section>`;
  }).join("");
}

function renderBulkActions() {
  const count = selectedContracts.size;
  $("#bulk-actions").classList.toggle("hidden", count === 0);
  $("#selected-count").textContent = `${count} selected`;
}

function populateCategoryFilter() {
  const select = $("#category-filter");
  const current = select.value || "all";
  const categories = [...new Set(contracts.map((item) => item.category).filter(Boolean))].sort();
  select.innerHTML = `<option value="all">All categories</option>${categories.map((category) => `<option value="${escapeHTML(category)}">${escapeHTML(category)}</option>`).join("")}`;
  select.value = categories.includes(current) ? current : "all";
}

function renderDetail(id) {
  const contract = contracts.find((item) => item.id === id);
  if (!contract) return closeDrawer();
  const risk = getRisk(contract, todayISO);
  const days = getDaysToRenewal(contract);
  const stage = getLifecycleStage(contract, todayISO);
  const unresolved = (contract.alerts || []).filter((alert) => !alert.resolved).length;
  $("#detail-title").textContent = contract.vendor;
  $("#detail-content").innerHTML = `
    <div class="detail-title-block"><span class="vendor-logo ${vendorColor(contract.vendor)}">${escapeHTML(initials(contract.vendor))}</span><div><h3>${escapeHTML(contract.name)}</h3><span>${escapeHTML(contract.category)} · ${escapeHTML(stage)}</span></div></div>
    <div class="detail-risk-card ${risk.level} glass"><div class="risk-gauge ${risk.level} score-${scoreBucket(risk.score)}" role="img" aria-label="Risk score ${risk.score} out of 100"><span>${risk.score}</span><small>/100</small></div><div class="risk-summary"><span class="eyebrow">EXPLAINABLE RISK</span><strong>${escapeHTML(risk.level)} risk</strong>${riskPill(contract)}</div></div>
    <h3 class="section-title">Risk factors</h3><ul class="factor-list">${risk.factors.map((factor) => `<li><span aria-hidden="true">•</span>${escapeHTML(factor)}</li>`).join("")}</ul>
    <h3 class="section-title">Key details</h3>
    <div class="detail-grid">
      <div><span>Contract owner</span><strong>${escapeHTML(contract.owner || "Unassigned")}</strong><label class="inline-edit floating-field"><span class="field-label">Change owner</span><input data-field="owner" data-permission="edit" aria-label="Update contract owner" value="${escapeHTML(contract.owner || "")}" maxlength="100" placeholder="Assign an owner"></label></div>
      <div><span>Annual value</span><strong>${escapeHTML(formatMoney(contract.annualValue))}</strong><label class="inline-edit floating-field"><span class="field-label">Update value</span><input data-field="annualValue" data-permission="edit" aria-label="Update annual value" type="number" min="0" step="100" value="${escapeHTML(contract.annualValue)}"></label></div>
      <div><span>Renewal date</span><strong>${escapeHTML(formatDate(contract.renewalDate))}</strong><label class="inline-edit floating-field"><span class="field-label">Update renewal</span><input data-field="renewalDate" data-permission="edit" aria-label="Update renewal date" type="date" value="${escapeHTML(contract.renewalDate)}"></label></div>
      <div><span>Notice period</span><strong>${escapeHTML(contract.noticeDays)} days</strong><label class="inline-edit floating-field"><span class="field-label">Update notice days</span><input data-field="noticeDays" data-permission="edit" aria-label="Update notice period in days" type="number" min="0" max="1095" value="${escapeHTML(contract.noticeDays)}"></label></div>
      <div><span>Notice deadline</span><strong>${escapeHTML(formatDate(getNoticeDate(contract)))}</strong></div>
      <div><span>Days to renewal</span><strong>${days < 0 ? "Past due" : `${days} days`}</strong></div>
      <div><span>Lifecycle stage</span><strong><select class="detail-stage-select" data-stage-select="${escapeHTML(contract.id)}" data-permission="lifecycle" aria-label="Change lifecycle stage">${LIFECYCLE_STAGES.map((option) => `<option${option === stage ? " selected" : ""}>${escapeHTML(option)}</option>`).join("")}</select></strong></div>
    </div>
    <button class="button button-secondary save-detail" type="button" data-save-contract="${escapeHTML(contract.id)}" data-permission="edit">Save metadata</button>
    <h3 class="section-title">Document & extracted evidence</h3>
    <div class="evidence-document"><span class="document-icon" aria-hidden="true">PDF</span><span><strong>${escapeHTML(contract.documentName || "No document attached")}</strong><small>Fictional demo reference · not stored</small></span></div>
    <div class="review-status"><span class="status-dot ${contract.reviewStatus === "Reviewed" ? "green-dot" : ""}"></span><span>Review status</span><strong>${escapeHTML(contract.reviewStatus || "Needs review")}</strong></div>
    ${contract.reviewStatus !== "Reviewed" ? `<button class="button button-secondary save-detail" type="button" data-mark-reviewed="${escapeHTML(contract.id)}" data-permission="review">Confirm reviewed metadata</button>` : ""}
    <div class="confidence-note">Extraction confidence is a review aid, not proof: ${Math.round((contract.confidence || 0) * 100)}% on seed metadata. All extracted values require human verification.</div>
    ${(contract.clauses || []).length ? contract.clauses.map((clause) => `<article class="clause-card"><div class="clause-heading"><strong>${escapeHTML(clause.name)}</strong><span class="clause-risk ${clause.risk === "high" ? "clause-high" : "clause-low"}">${escapeHTML(clause.risk)} risk</span></div><blockquote>“${escapeHTML(clause.evidence)}”</blockquote><div class="evidence-meta">Evidence excerpt · confidence ${Math.round((clause.confidence || 0) * 100)}% · human review required</div></article>`).join("") : `<p class="muted-copy">No clauses recorded.</p>`}
    <h3 class="section-title">Renewal reminder <span class="section-count">${unresolved}</span></h3>
    <div class="alert-card"><span class="alert-dot ${unresolved ? "" : "resolved-dot"}"></span><div><strong>${unresolved ? "Renewal review" : "Renewal reminder resolved"}</strong><span>Renewal date ${escapeHTML(formatDate(contract.renewalDate))} · notice by ${escapeHTML(formatDate(getNoticeDate(contract)))}</span></div>${unresolved ? `<button class="resolve-button" type="button" data-resolve-alert="${escapeHTML(contract.id)}" data-permission="resolve">Resolve</button>` : `<span class="resolved-label">Done</span>`}</div>
    <h3 class="section-title">Activity history</h3>
    <ol class="history-list">${(contract.history || []).slice().reverse().map((entry) => `<li><span class="history-marker" aria-hidden="true"></span><div><strong>${escapeHTML(entry.action)}</strong><span>${escapeHTML(entry.detail)}</span><small>${escapeHTML(entry.actor)} · ${escapeHTML(formatDate(entry.date))}</small></div></li>`).join("")}</ol>
  `;
  syncFloatingLabels($("#detail-content"));
  applyRolePermissions(contract);
}

function cancelExitAnimation(element) {
  const handler = exitAnimationHandlers.get(element);
  if (handler) element.removeEventListener("animationend", handler);
  exitAnimationHandlers.delete(element);
  element.classList.remove("is-closing");
}

function closeWithAnimation(element, animationName, onClosed) {
  cancelExitAnimation(element);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    element.classList.add("hidden");
    onClosed();
    return;
  }
  element.classList.add("is-closing");
  const handler = (event) => {
    if (event.target !== element || event.animationName !== animationName) return;
    const shouldClose = element.classList.contains("is-closing");
    cancelExitAnimation(element);
    if (!shouldClose) return;
    element.classList.add("hidden");
    onClosed();
  };
  exitAnimationHandlers.set(element, handler);
  element.addEventListener("animationend", handler);
}

function shakeValidation(element) {
  if (!element) return;
  element.classList.remove("validation-shake");
  void element.offsetWidth;
  element.classList.add("validation-shake");
  element.addEventListener("animationend", (event) => {
    if (event.animationName === "validation-shake") element.classList.remove("validation-shake");
  }, { once: true });
}

function markValidationFields(inputs) {
  inputs.forEach((input) => {
    input.setAttribute("aria-invalid", "true");
    shakeValidation(input.closest(".floating-field") || input);
  });
}

function restoreFocusAfterClose(trigger) {
  const anotherDialogOpen = $$(".modal, .detail-drawer").some((dialog) => !dialog.classList.contains("hidden"));
  if (!anotherDialogOpen && trigger?.isConnected && !trigger.disabled && trigger.offsetParent !== null) trigger.focus();
}

function openDrawer(id, trigger = document.activeElement) {
  activeContractId = id;
  lastDrawerTrigger = trigger;
  cancelExitAnimation($("#detail-drawer"));
  $("#drawer-backdrop").classList.remove("hidden");
  $("#drawer-backdrop").classList.remove("is-closing");
  $("#detail-drawer").classList.remove("hidden");
  renderDetail(id);
  $("#drawer-close").focus();
}

function closeDrawer() {
  if ($("#detail-drawer").classList.contains("hidden")) return;
  activeContractId = null;
  $("#drawer-backdrop").classList.add("is-closing");
  closeWithAnimation($("#detail-drawer"), "drawer-leave", () => {
    $("#drawer-backdrop").classList.add("hidden");
    $("#drawer-backdrop").classList.remove("is-closing");
    const trigger = lastDrawerTrigger;
    lastDrawerTrigger = null;
    restoreFocusAfterClose(trigger);
  });
}

function showToast(message, variant = "info") {
  const toast = $("#toast");
  $("#toast-message").textContent = message;
  toast.dataset.variant = variant;
  toast.setAttribute("aria-live", variant === "error" ? "assertive" : "polite");
  toast.classList.remove("visible");
  void toast.offsetWidth;
  toast.classList.add("visible");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove("visible"), 2800);
}

function observeScrollElements() {
  prepareRevealTargets();
  const elements = $$("[data-reveal]:not(.is-visible), .reveal-on-scroll:not(.is-visible)");
  if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    elements.forEach((element) => element.classList.add("is-visible"));
    return;
  }
  if (!revealObserver) {
    revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.15 });
  } else {
    revealObserver.disconnect();
  }
  elements.forEach((element) => revealObserver.observe(element));
}

function prepareRevealTargets() {
  $$("[data-reveal-stagger]").forEach((container) => {
    const step = Math.max(60, Math.min(90, Number(container.dataset.revealStaggerStep) || 75));
    [...container.children].forEach((child, index) => {
      if (!child.hasAttribute("data-reveal")) child.dataset.reveal = "fade-up";
      if (!child.hasAttribute("data-reveal-delay")) child.dataset.revealDelay = String(index * step);
    });
  });
  $$("[data-reveal-delay]").forEach((element) => {
    const delay = Number.parseFloat(element.dataset.revealDelay);
    if (Number.isFinite(delay) && delay >= 0) element.style.setProperty("--reveal-delay", `${delay}ms`);
  });
}

function showInstallGuide(trigger) {
  lastInstallTrigger = trigger;
  const userAgent = navigator.userAgent;
  const isAppleMobile = /iPhone|iPad|iPod/i.test(userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(userAgent);
  const lead = $("#install-guide-lead");
  const steps = $("#install-steps");

  if (isAppleMobile) {
    lead.textContent = "In Safari, add this demo to your Home Screen:";
    steps.replaceChildren(...[
      "Tap the Share button.",
      "Choose Add to Home Screen.",
      "Tap Add. ContractShield will appear with your other apps.",
    ].map((text) => Object.assign(document.createElement("li"), { textContent: text })));
  } else if (isAndroid) {
    lead.textContent = deferredInstallPrompt
      ? "Your browser can install ContractShield now:"
      : "In Chrome on Android, install this demo from the browser menu:";
    steps.replaceChildren(...[
      deferredInstallPrompt ? "Tap Install ContractShield below." : "Tap the menu (⋮) in the top-right corner.",
      deferredInstallPrompt ? "Confirm the install prompt." : "Choose Install app or Add to Home screen.",
    ].map((text) => Object.assign(document.createElement("li"), { textContent: text })));
  } else {
    lead.textContent = deferredInstallPrompt
      ? "Your browser can install ContractShield now:"
      : "In Chrome or Edge, install this demo from the address bar or browser menu:";
    steps.replaceChildren(...[
      deferredInstallPrompt ? "Tap Install ContractShield below." : "Choose the install icon in the address bar, or open the browser menu.",
      deferredInstallPrompt ? "Confirm the install prompt." : "Select Install app.",
    ].map((text) => Object.assign(document.createElement("li"), { textContent: text })));
  }

  $("#install-guide-native").classList.toggle("hidden", !deferredInstallPrompt);
  cancelExitAnimation($("#install-guide"));
  $("#install-guide-backdrop").classList.remove("hidden", "is-closing");
  $("#install-guide").classList.remove("hidden");
  $("#install-guide-title").focus();
}

function closeInstallGuide() {
  if ($("#install-guide").classList.contains("hidden")) return;
  $("#install-guide-backdrop").classList.add("is-closing");
  closeWithAnimation($("#install-guide"), "modal-leave", () => {
    $("#install-guide-backdrop").classList.add("hidden");
    $("#install-guide-backdrop").classList.remove("is-closing");
    const focusTarget = lastInstallTrigger?.closest("#install-guide") ? $("#install-app") : lastInstallTrigger;
    if (focusTarget?.isConnected && focusTarget.offsetParent !== null) focusTarget.focus();
  });
}

async function triggerInstall(trigger) {
  if (!deferredInstallPrompt) {
    showInstallGuide(trigger);
    return;
  }
  const installPrompt = deferredInstallPrompt;
  deferredInstallPrompt = null;
  $("#install-guide-native").classList.add("hidden");
  await installPrompt.prompt();
  const { outcome } = await installPrompt.userChoice;
  if (outcome === "accepted") closeInstallGuide();
  showToast(outcome === "accepted" ? "ContractShield was added to your device." : "Installation was dismissed.");
}

function addHistory(contract, action, detail) {
  contract.history ||= [];
  contract.history.push({ date: todayISO, actor: "Jordan Davis", action, detail });
}

function openModal(trigger = document.activeElement) {
  if (!hasPermission("create")) return showToast("Only the Administrator demo role can add contracts.");
  lastModalTrigger = trigger;
  cancelExitAnimation($("#contract-modal"));
  $("#modal-backdrop").classList.remove("hidden", "is-closing");
  $("#contract-modal").classList.remove("hidden");
  $("#modal-title").focus();
  clearTimeout(analysisTimeout);
  $("#contract-file").value = "";
  $("#file-name").textContent = "No file selected";
  $("#analysis-status").classList.add("hidden");
  $("#contract-form").reset();
  syncFloatingLabels($("#contract-form"));
}

function closeModal(onClosed = () => {}) {
  if ($("#contract-modal").classList.contains("hidden")) return;
  clearTimeout(analysisTimeout);
  $("#modal-backdrop").classList.add("is-closing");
  closeWithAnimation($("#contract-modal"), "modal-leave", () => {
    $("#modal-backdrop").classList.add("hidden");
    $("#modal-backdrop").classList.remove("is-closing");
    const trigger = lastModalTrigger;
    lastModalTrigger = null;
    onClosed(trigger);
    restoreFocusAfterClose(trigger);
  });
}

function handleFileSelect(file) {
  if (!file) return;
  const allowedExtension = /\.(pdf|docx)$/i.test(file.name);
  if (!allowedExtension || file.size > 10 * 1024 * 1024) {
    clearTimeout(analysisTimeout);
    $("#contract-file").value = "";
    $("#file-name").textContent = "No file selected";
    $("#analysis-status").classList.add("hidden");
    showToast(!allowedExtension ? "Choose a PDF or DOCX file." : "Files must be 10 MB or smaller.");
    return;
  }
  $("#file-name").textContent = `${file.name} · filename only`;
  const status = $("#analysis-status");
  status.classList.remove("hidden", "analysis-complete");
  status.innerHTML = `<span class="analysis-spinner" aria-hidden="true"></span><span><strong>Analyzing contract…</strong><small>Demo simulation · no file contents are read or uploaded</small><span class="analysis-skeleton" aria-hidden="true"><span class="skeleton-line"></span><span class="skeleton-line short"></span></span></span>`;
  clearTimeout(analysisTimeout);
  analysisTimeout = setTimeout(() => {
    status.classList.add("analysis-complete");
    status.innerHTML = `<span class="analysis-check" aria-hidden="true">✓</span><span><strong>Review suggestions are ready</strong><small>Simulated: renewal term, notice period, and auto-renewal clause · verify every field before saving</small></span>`;
  }, 1100);
}

function saveNewContract(event) {
  event.preventDefault();
  if (!hasPermission("create")) return showToast("Only the Administrator demo role can add contracts.");
  const form = new FormData(event.currentTarget);
  const file = $("#contract-file").files[0];
  const vendor = String(form.get("vendor")).trim();
  const name = String(form.get("name")).trim();
  const renewalDate = String(form.get("renewalDate"));
  const noticeDays = Number(form.get("noticeDays"));
  const annualValue = Number(form.get("value"));
  const vendorInput = $('input[name="vendor"]');
  const nameInput = $('input[name="name"]');
  const valueInput = $('input[name="value"]');
  const renewalInput = $('input[name="renewalDate"]');
  const noticeInput = $('input[name="noticeDays"]');

  if (contracts.some((item) => item.vendor.toLowerCase() === vendor.toLowerCase() && item.name.toLowerCase() === name.toLowerCase())) {
    markValidationFields([vendorInput, nameInput]);
    showToast("A contract with this vendor and name already exists.", "error");
    return;
  }
  if (!isValidISODate(renewalDate) || !Number.isInteger(noticeDays) || noticeDays < 0 || noticeDays > 1095 || !Number.isFinite(annualValue) || annualValue < 0) {
    const invalidInputs = [];
    if (!isValidISODate(renewalDate)) invalidInputs.push(renewalInput);
    if (!Number.isInteger(noticeDays) || noticeDays < 0 || noticeDays > 1095) invalidInputs.push(noticeInput);
    if (!Number.isFinite(annualValue) || annualValue < 0) invalidInputs.push(valueInput);
    markValidationFields(invalidInputs);
    showToast("Check the renewal date, notice period, and annual value.", "error");
    return;
  }

  const id = `c-${crypto.randomUUID()}`;
  const contract = {
    id, vendor, name, owner: String(form.get("owner")).trim(), annualValue,
    renewalDate, noticeDays, category: "Uncategorized", status: "Active",
    documentName: file?.name || "", clauses: [], confidence: 0,
    reviewStatus: "Needs review",
    alerts: [{ id: `${id}-renewal`, type: "Renewal review", resolved: false }],
    history: [{ date: todayISO, actor: "Jordan Davis", action: "Contract record created", detail: "Metadata added; human review required." }],
  };
  contracts.unshift(contract);
  saveContracts();
  render();
  showToast("Contract added. Review the metadata before relying on it.", "success");
  closeModal((trigger) => openDrawer(id, trigger));
}

function saveDetail(id) {
  const contract = contracts.find((item) => item.id === id);
  if (!contract) return;
  if (!hasPermission("edit", contract)) return showToast("Your demo role cannot edit this contract.");
  const owner = $('[data-field="owner"]').value.trim();
  const annualValue = Number($('[data-field="annualValue"]').value);
  const renewalDate = $('[data-field="renewalDate"]').value;
  const noticeDays = Number($('[data-field="noticeDays"]').value);
  if (!isValidISODate(renewalDate) || !Number.isFinite(annualValue) || annualValue < 0 || !Number.isInteger(noticeDays) || noticeDays < 0 || noticeDays > 1095) {
    const invalidInputs = [];
    if (!isValidISODate(renewalDate)) invalidInputs.push($('[data-field="renewalDate"]'));
    if (!Number.isFinite(annualValue) || annualValue < 0) invalidInputs.push($('[data-field="annualValue"]'));
    if (!Number.isInteger(noticeDays) || noticeDays < 0 || noticeDays > 1095) invalidInputs.push($('[data-field="noticeDays"]'));
    markValidationFields(invalidInputs);
    showToast("Check the renewal date, notice period, and annual value.", "error");
    return;
  }
  const changed = contract.owner !== owner || Number(contract.annualValue) !== annualValue || contract.renewalDate !== renewalDate || contract.noticeDays !== noticeDays;
  if (!changed) return showToast("No metadata changes to save.");
  contract.owner = owner;
  contract.annualValue = annualValue;
  contract.renewalDate = renewalDate;
  contract.noticeDays = noticeDays;
  if (contract.reviewStatus === "Reviewed") contract.reviewStatus = "Needs review";
  addHistory(contract, "Contract metadata updated", "Owner, value, renewal, or notice terms changed; human review required.");
  saveContracts();
  render();
  showToast("Contract metadata saved.", "success");
}

function resolveAlert(id) {
  const contract = contracts.find((item) => item.id === id);
  if (!contract) return;
  if (!hasPermission("resolve", contract)) return showToast("Your demo role cannot resolve this reminder.");
  const alert = contract.alerts?.find((item) => !item.resolved);
  if (!alert) return;
  alert.resolved = true;
  alert.resolvedBy = "Jordan Davis";
  alert.resolvedAt = todayISO;
  addHistory(contract, "Renewal reminder resolved", `${alert.type} marked complete.`);
  saveContracts();
  render();
  showToast("Renewal reminder resolved and recorded.", "success");
}

function markReviewed(id) {
  const contract = contracts.find((item) => item.id === id);
  if (!contract || contract.reviewStatus === "Reviewed") return;
  if (!hasPermission("review", contract)) return showToast("Your demo role cannot confirm this review.");
  contract.reviewStatus = "Reviewed";
  addHistory(contract, "Contract metadata verified", "Reviewer confirmed the displayed metadata and evidence.");
  saveContracts();
  render();
  showToast("Review confirmation recorded.", "success");
}

function navigate() {
  const route = location.hash.slice(1) || "overview";
  const isContracts = route === "contracts";
  $("#overview-page").classList.toggle("hidden", isContracts);
  $("#contracts-page").classList.toggle("hidden", !isContracts);
  const breadcrumb = $("#breadcrumb-current");
  if (breadcrumb) breadcrumb.textContent = isContracts ? "Contracts" : route === "vendors" ? "Vendors" : "Overview";
  $$(".nav-link").forEach((link) => {
    const active = link.getAttribute("href") === `#${route}` || (route === "vendors" && link.getAttribute("href") === "#vendors");
    link.classList.toggle("active", active);
    active ? link.setAttribute("aria-current", "page") : link.removeAttribute("aria-current");
  });
  if (route === "vendors") {
    $("#overview-page").classList.remove("hidden");
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    $("#vendors").scrollIntoView({ behavior, block: "start" });
  } else {
    window.scrollTo(0, 0);
  }
  observeScrollElements();
}

function initializeTheme() {
  const systemTheme = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  let storedTheme = null;
  try {
    storedTheme = localStorage.getItem("contractshield-theme");
  } catch {
    showToast("Theme preference will not persist in this browser.");
  }
  const theme = storedTheme === "light" || storedTheme === "dark" ? storedTheme : systemTheme;
  document.documentElement.dataset.theme = theme;
  $("#theme-toggle").textContent = theme === "light" ? "◐" : "☼";
  $("#theme-toggle").setAttribute("aria-label", `Switch to ${theme === "light" ? "dark" : "light"} theme`);
  $("#theme-toggle").title = `Switch to ${theme === "light" ? "dark" : "light"} theme`;
  document.querySelector('meta[name="theme-color"]').content = theme === "light" ? "#f3f6fc" : "#080f1c";
}

function setProfileMenuOpen(open, returnFocus = false) {
  const trigger = $("#profile-trigger");
  const menu = $("#profile-menu");
  trigger.setAttribute("aria-expanded", String(open));
  menu.setAttribute("aria-hidden", String(!open));
  menu.classList.toggle("is-open", open);
  if (returnFocus) trigger.focus();
}

$(".profile-menu-wrap").addEventListener("focusout", (event) => {
  if (!event.currentTarget.contains(event.relatedTarget)) setProfileMenuOpen(false);
});

document.addEventListener("click", (event) => {
  const profileTrigger = event.target.closest("#profile-trigger");
  if (profileTrigger) {
    setProfileMenuOpen(profileTrigger.getAttribute("aria-expanded") !== "true");
    return;
  }
  if (!event.target.closest(".profile-menu-wrap")) setProfileMenuOpen(false);
  if (event.target.closest("#reset-demo")) setProfileMenuOpen(false, true);

  const riskChip = event.target.closest("[data-risk-filter]");
  if (riskChip) {
    $("#risk-filter").value = riskChip.dataset.riskFilter;
    $("#risk-filter").dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }

  const openButton = event.target.closest("[data-open-contract]");
  if (openButton) openDrawer(openButton.dataset.openContract, openButton);
  const modalTrigger = event.target.closest(".add-contract-trigger, #add-contract-open, [data-open-upload]");
  if (modalTrigger) openModal(modalTrigger);
  const saveButton = event.target.closest("[data-save-contract]");
  if (saveButton) saveDetail(saveButton.dataset.saveContract);
  const resolveButton = event.target.closest("[data-resolve-alert]");
  if (resolveButton) resolveAlert(resolveButton.dataset.resolveAlert);
  const reviewButton = event.target.closest("[data-mark-reviewed]");
  if (reviewButton) markReviewed(reviewButton.dataset.markReviewed);
  const vendorButton = event.target.closest("[data-vendor-filter]");
  if (vendorButton) {
    $("#contract-search").value = vendorButton.dataset.vendorFilter;
    location.hash = "contracts";
    renderRegister();
  }
  const sortButton = event.target.closest("[data-sort]");
  if (sortButton) {
    sortDirection = sortBy === sortButton.dataset.sort && sortDirection === "asc" ? "desc" : "asc";
    sortBy = sortButton.dataset.sort;
    renderRegister();
  }
  const viewButton = event.target.closest("[data-view]");
  if (viewButton) {
    registerView = viewButton.dataset.view;
    $$(".view-button").forEach((button) => {
      const active = button.dataset.view === registerView;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    renderRegister();
  }
  const bulkButton = event.target.closest("[data-bulk-action]");
  if (bulkButton) {
    const selected = contracts.filter((item) => selectedContracts.has(item.id));
    const eligible = selected.filter((item) => hasPermission(bulkButton.dataset.bulkAction === "review" ? "review" : "lifecycle", item));
    if (!eligible.length) return showToast("No selected contracts are eligible for this action in the current role.");
    if (bulkButton.dataset.bulkAction === "review") {
      eligible.filter((item) => item.reviewStatus !== "Reviewed").forEach((item) => {
        item.reviewStatus = "Reviewed";
        addHistory(item, "Contract metadata verified", "Reviewer confirmed the displayed metadata and evidence.");
      });
    } else {
      eligible.forEach((item) => {
        item.lifecycleStage = "Active";
        item.status = "Active";
        if (item.reviewStatus === "Needs review") item.reviewStatus = "Reviewed";
        addHistory(item, "Lifecycle stage updated", "Contract moved to Active.");
      });
    }
    saveContracts();
    selectedContracts.clear();
    render();
    showToast("Bulk action applied to eligible contracts.");
  }
  if (event.target.closest("#clear-selection")) {
    selectedContracts.clear();
    renderRegister();
  }
  if (event.target.closest("#drawer-close") || event.target === $("#drawer-backdrop")) closeDrawer();
  if (event.target.closest("#modal-close") || event.target.closest("#modal-cancel") || event.target === $("#modal-backdrop")) closeModal();
  if (event.target.closest("#install-guide-close") || event.target === $("#install-guide-backdrop")) closeInstallGuide();
});

$("#install-app").addEventListener("click", (event) => triggerInstall(event.currentTarget));
$("#install-guide-native").addEventListener("click", (event) => triggerInstall(event.currentTarget));
$("#install-guide-close").addEventListener("click", closeInstallGuide);
$("#contract-search").addEventListener("input", renderRegister);
const updateFloatingField = (event) => {
  const field = event.target.closest(".floating-field");
  if (field) field.classList.toggle("has-value", Boolean(event.target.value));
  event.target.removeAttribute("aria-invalid");
};
$("#contract-form").addEventListener("input", updateFloatingField);
$("#detail-content").addEventListener("input", updateFloatingField);
$("#contract-form").addEventListener("invalid", (event) => {
  shakeValidation(event.target.closest(".floating-field"));
}, true);
$("#global-search-form").addEventListener("submit", (event) => {
  event.preventDefault();
  $("#contract-search").value = $("#global-search").value.trim();
  location.hash = "contracts";
  navigate();
  renderRegister();
  $("#contract-search").focus();
});
$("#risk-filter").addEventListener("change", (event) => {
  syncRiskFilterChips(event.currentTarget.value);
  renderRegister();
});
$("#category-filter").addEventListener("change", renderRegister);
$("#contract-form").addEventListener("submit", saveNewContract);
$("#contract-file").addEventListener("change", (event) => handleFileSelect(event.target.files[0]));
$("#contracts-table").addEventListener("change", (event) => {
  if (!event.target.matches("[data-select-contract]")) return;
  if (event.target.checked) selectedContracts.add(event.target.dataset.selectContract);
  else selectedContracts.delete(event.target.dataset.selectContract);
  renderBulkActions();
  const visible = $$("#contracts-table [data-select-contract]");
  $("#select-all").checked = visible.length > 0 && visible.every((checkbox) => checkbox.checked);
});
$("#select-all").addEventListener("change", (event) => {
  $$("#contracts-table [data-select-contract]").forEach((checkbox) => {
    if (event.target.checked) selectedContracts.add(checkbox.dataset.selectContract);
    else selectedContracts.delete(checkbox.dataset.selectContract);
  });
  renderRegister();
});
$("#kanban-board").addEventListener("change", (event) => {
  if (event.target.matches("[data-stage-select]")) changeLifecycleStage(event.target.dataset.stageSelect, event.target.value);
});
$("#detail-content").addEventListener("change", (event) => {
  if (event.target.matches("[data-stage-select]")) changeLifecycleStage(event.target.dataset.stageSelect, event.target.value);
});
$("#kanban-board").addEventListener("dragstart", (event) => {
  const card = event.target.closest("[data-drag-contract]");
  if (!card || !hasPermission("lifecycle", contracts.find((item) => item.id === card.dataset.dragContract))) {
    event.preventDefault();
    return;
  }
  event.dataTransfer.setData("text/plain", card.dataset.dragContract);
});
$("#kanban-board").addEventListener("dragover", (event) => {
  if (event.target.closest("[data-drop-stage]")) event.preventDefault();
});
$("#kanban-board").addEventListener("drop", (event) => {
  const column = event.target.closest("[data-drop-stage]");
  if (!column) return;
  event.preventDefault();
  changeLifecycleStage(event.dataTransfer.getData("text/plain"), column.dataset.dropStage);
});
$("#clear-search").addEventListener("click", () => {
  $("#contract-search").value = "";
  $("#risk-filter").value = "all";
  syncRiskFilterChips("all");
  $("#category-filter").value = "all";
  renderRegister();
});
$("#reset-demo").addEventListener("click", () => {
  if (!hasPermission("reset")) return showToast("Only the Administrator demo role can reset demo data.");
  localStorage.removeItem(STORAGE_KEY);
  contracts = makeSeedContracts(todayISO);
  selectedContracts.clear();
  render();
  showToast("Demo data restored.", "success");
});
$("#role-select").addEventListener("change", (event) => {
  applyRolePermissions(activeContractId && contracts.find((item) => item.id === activeContractId));
  setProfileMenuOpen(false, true);
  showToast(`${event.target.value} role preview updated. This is not authentication.`);
});
$("#theme-toggle").addEventListener("click", () => {
  const light = document.documentElement.dataset.theme !== "light";
  document.documentElement.dataset.theme = light ? "light" : "dark";
  $("#theme-toggle").textContent = light ? "◐" : "☼";
  $("#theme-toggle").setAttribute("aria-label", `Switch to ${light ? "dark" : "light"} theme`);
  $("#theme-toggle").title = `Switch to ${light ? "dark" : "light"} theme`;
  document.querySelector('meta[name="theme-color"]').content = light ? "#f3f6fc" : "#080f1c";
  try { localStorage.setItem("contractshield-theme", light ? "light" : "dark"); } catch { showToast("Theme changed for this session; browser storage is unavailable."); }
});
$("#contract-file").addEventListener("dragover", (event) => event.preventDefault());
$(".upload-zone").addEventListener("dragover", (event) => {
  event.preventDefault();
  $(".upload-zone").classList.add("drag-over");
});
$(".upload-zone").addEventListener("keydown", (event) => {
  if (event.target !== event.currentTarget || !["Enter", " "].includes(event.key)) return;
  event.preventDefault();
  $("#contract-file").click();
});
$(".upload-zone").addEventListener("dragleave", (event) => {
  if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.classList.remove("drag-over");
});
$(".upload-zone").addEventListener("drop", (event) => {
  event.preventDefault();
  event.currentTarget.classList.remove("drag-over");
  const [file] = event.dataTransfer.files;
  if (!file) return;
  const transfer = new DataTransfer();
  transfer.items.add(file);
  $("#contract-file").files = transfer.files;
  handleFileSelect(file);
});
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  if (!$("#install-guide").classList.contains("hidden")) {
    $("#install-guide-native").classList.remove("hidden");
    $("#install-guide-lead").textContent = "Your browser can install ContractShield now:";
  }
});
window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  $("#install-app").classList.add("hidden");
  closeInstallGuide();
  showToast("ContractShield was installed.");
});
if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true) {
  $("#install-app").classList.add("hidden");
}
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch((error) => {
      console.error("Offline app setup failed:", error);
      showToast("Offline support could not start in this browser.");
    });
  });
}
window.addEventListener("hashchange", navigate);
const topbar = $(".topbar");
const supportsScrollParallax = window.matchMedia("(hover: hover) and (pointer: fine)").matches && !prefersReducedMotion;
let scrollEffectsFrame = 0;
const updateScrollEffects = () => {
  if (scrollEffectsFrame) return;
  scrollEffectsFrame = requestAnimationFrame(() => {
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const scrollRange = document.documentElement.scrollHeight - window.innerHeight;
    const progress = scrollRange > 0 ? Math.min(1, Math.max(0, scrollTop / scrollRange)) : 0;
    $("#scroll-progress-fill").style.transform = `scaleX(${progress})`;
    if (supportsScrollParallax) {
      document.body.style.setProperty("--scroll-drift-y", `${(-Math.min(scrollTop, 480) * 0.035).toFixed(2)}px`);
      document.body.style.setProperty("--scroll-drift-reverse", `${(Math.min(scrollTop, 480) * 0.025).toFixed(2)}px`);
    }
    topbar.classList.toggle("is-scrolled", scrollTop > 10);
    const backToTop = $("#back-to-top");
    const visible = scrollTop > 600;
    backToTop.classList.toggle("is-visible", visible);
    backToTop.disabled = !visible;
    backToTop.setAttribute("aria-hidden", String(!visible));
    scrollEffectsFrame = 0;
  });
};
window.addEventListener("scroll", updateScrollEffects, { passive: true });
window.addEventListener("resize", updateScrollEffects, { passive: true });
$("#back-to-top").addEventListener("click", () => {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) window.scrollTo(0, 0);
  else window.scrollTo({ top: 0, behavior: "smooth" });
});
updateScrollEffects();
if (!prefersReducedMotion) window.setTimeout(() => document.documentElement.classList.remove("page-entering"), 850);

let spotlightFrame = null;
let magneticFrame = null;
let spotlightPointer = null;
let magneticPointer = null;
const magneticCTA = $(".hero-actions .button-primary");
const supportsMagneticMotion = window.matchMedia("(hover: hover) and (pointer: fine)").matches && !prefersReducedMotion;
if (supportsMagneticMotion) {
  magneticCTA.addEventListener("pointermove", (event) => {
    magneticPointer = { x: event.clientX, y: event.clientY };
    if (magneticFrame) return;
    magneticFrame = requestAnimationFrame(() => {
      const bounds = magneticCTA.getBoundingClientRect();
      const x = Math.max(-5, Math.min(5, ((magneticPointer.x - bounds.left) / bounds.width - 0.5) * 10));
      const y = Math.max(-5, Math.min(5, ((magneticPointer.y - bounds.top) / bounds.height - 0.5) * 10));
      magneticCTA.style.setProperty("--magnetic-x", `${x.toFixed(2)}px`);
      magneticCTA.style.setProperty("--magnetic-y", `${y.toFixed(2)}px`);
      magneticFrame = null;
    });
  }, { passive: true });
  magneticCTA.addEventListener("pointerleave", () => {
    if (magneticFrame) cancelAnimationFrame(magneticFrame);
    magneticFrame = null;
    magneticPointer = null;
    magneticCTA.style.setProperty("--magnetic-x", "0px");
    magneticCTA.style.setProperty("--magnetic-y", "0px");
  });
  document.addEventListener("pointermove", (event) => {
    const card = event.target.closest(".stat-card");
    if (!card) return;
    spotlightPointer = { card, x: event.clientX, y: event.clientY };
    if (spotlightFrame) return;
    spotlightFrame = requestAnimationFrame(() => {
      const { card: activeCard, x: pointerX, y: pointerY } = spotlightPointer;
      const bounds = activeCard.getBoundingClientRect();
      if (bounds.width && bounds.height) {
        const x = `${((pointerX - bounds.left) / bounds.width) * 100}%`;
        const y = `${((pointerY - bounds.top) / bounds.height) * 100}%`;
        const tiltX = ((pointerY - bounds.top) / bounds.height - 0.5) * -8;
        const tiltY = ((pointerX - bounds.left) / bounds.width - 0.5) * 8;
        activeCard.style.setProperty("--mx", x);
        activeCard.style.setProperty("--my", y);
        activeCard.style.setProperty("--tilt-x", `${tiltX.toFixed(2)}deg`);
        activeCard.style.setProperty("--tilt-y", `${tiltY.toFixed(2)}deg`);
      }
      spotlightFrame = null;
    });
  });
  $$(".stat-card").forEach((card) => card.addEventListener("pointerleave", () => {
    if (spotlightPointer?.card === card) {
      if (spotlightFrame) cancelAnimationFrame(spotlightFrame);
      spotlightFrame = null;
      spotlightPointer = null;
    }
    card.style.setProperty("--tilt-x", "0deg");
    card.style.setProperty("--tilt-y", "0deg");
  }));
}
document.addEventListener("pointerdown", (event) => {
  const button = event.target.closest(".button");
  if (!button || button.disabled || event.button !== 0 || prefersReducedMotion) return;
  const bounds = button.getBoundingClientRect();
  const size = Math.ceil(Math.hypot(bounds.width, bounds.height) * 1.6);
  button.querySelectorAll(".button-ripple").forEach((ripple) => ripple.remove());
  const ripple = document.createElement("span");
  ripple.className = "button-ripple";
  ripple.style.setProperty("--ripple-size", `${size}px`);
  ripple.style.setProperty("--ripple-x", `${event.clientX - bounds.left - size / 2}px`);
  ripple.style.setProperty("--ripple-y", `${event.clientY - bounds.top - size / 2}px`);
  ripple.addEventListener("animationend", () => ripple.remove(), { once: true });
  button.append(ripple);
}, { passive: true });

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    const activeDialog = [$("#install-guide"), $("#contract-modal"), $("#detail-drawer")]
      .find((dialog) => !dialog.classList.contains("hidden"));
    const profileMenuOpen = $("#profile-trigger").getAttribute("aria-expanded") === "true";
    if (activeDialog === $("#install-guide")) closeInstallGuide();
    else if (activeDialog === $("#contract-modal")) closeModal();
    else if (activeDialog === $("#detail-drawer")) closeDrawer();
    else if (profileMenuOpen) setProfileMenuOpen(false, true);
    if (activeDialog || profileMenuOpen) event.preventDefault();
    return;
  }
  if (event.key === "Tab") {
    const activeDialog = [$("#install-guide"), $("#contract-modal"), $("#detail-drawer")]
      .find((dialog) => !dialog.classList.contains("hidden"));
    if (!activeDialog) return;
    const focusable = $$("a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])", activeDialog)
      .filter((element) => element.getClientRects().length > 0 && !element.closest("[aria-hidden='true']"));
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!focusable.length) {
      event.preventDefault();
      activeDialog.focus();
    } else if (event.shiftKey && (!activeDialog.contains(document.activeElement) || document.activeElement === first)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (!activeDialog.contains(document.activeElement) || document.activeElement === last)) {
      event.preventDefault();
      first.focus();
    }
  }
});

initializeTheme();
render();
navigate();
if (storageWarning) showToast("Saved demo data could not be read; showing the fictional seed records.");
