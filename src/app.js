import { addDaysISO, daysBetweenISO, getNoticeDate, getRisk, isValidISODate, makeSeedContracts, STORAGE_KEY } from "./contract-data.js";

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

function getDaysToRenewal(contract) {
  return daysBetweenISO(todayISO, contract.renewalDate);
}

function riskPill(contract) {
  const risk = getRisk(contract, todayISO);
  return `<span class="risk-pill ${risk.level}"><span aria-hidden="true">●</span> ${risk.level} <span class="risk-score">${risk.score}</span></span>`;
}

function initials(name) {
  const parts = (name || "Unassigned").trim().split(/\s+/);
  return parts.slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
}

function render() {
  renderDashboard();
  renderRegister();
  $("#contract-nav-count").textContent = contracts.length;
  if (activeContractId) renderDetail(activeContractId);
  observeScrollElements();
}

function renderDashboard() {
  const active = contracts.filter((item) => item.status === "Active");
  const approaching = active.filter((item) => {
    const days = getDaysToRenewal(item);
    return days !== null && days >= 0 && days <= 90;
  }).sort((a, b) => getDaysToRenewal(a) - getDaysToRenewal(b));
  const highRisk = active.filter((item) => getRisk(item, todayISO).level === "high").sort((a, b) => getRisk(b, todayISO).score - getRisk(a, todayISO).score);

  $("#today-label").textContent = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(dateNow).toUpperCase();
  $("#stat-contracts").textContent = active.length;
  $("#stat-contracts-foot").textContent = `${new Set(active.map((item) => item.vendor)).size} fictional vendors`;
  $("#stat-renewals").textContent = approaching.length;
  $("#stat-risk").textContent = highRisk.length;
  $("#stat-value").textContent = formatMoney(active.reduce((sum, item) => sum + Number(item.annualValue || 0), 0));
  $("#risk-total").textContent = `${highRisk.length} contracts`;

  $("#renewals-list").innerHTML = approaching.length ? approaching.slice(0, 4).map((item) => {
    const days = getDaysToRenewal(item);
    const deadline = getNoticeDate(item);
    return `<button class="renewal-row" type="button" data-open-contract="${escapeHTML(item.id)}">
      <span class="vendor-logo ${vendorColor(item.vendor)}">${escapeHTML(initials(item.vendor))}</span>
      <span class="renewal-copy"><strong>${escapeHTML(item.vendor)}</strong><span>${escapeHTML(item.name)}</span></span>
      <span class="renewal-date"><strong>${escapeHTML(formatDate(item.renewalDate))}</strong><span>Notice by ${escapeHTML(formatDate(deadline))}</span></span>
      <span class="days-left ${days <= 30 ? "urgent" : ""}">${days}d</span>
    </button>`;
  }).join("") : `<div class="inline-empty"><span aria-hidden="true">✓</span><strong>All clear</strong><span>No renewals in the next 90 days.</span></div>`;

  $("#risk-list").innerHTML = highRisk.length ? highRisk.slice(0, 4).map((item) => {
    const risk = getRisk(item, todayISO);
    return `<button class="risk-row" type="button" data-open-contract="${escapeHTML(item.id)}">
      <span class="risk-alert-icon" aria-hidden="true">!</span>
      <span class="risk-copy"><strong>${escapeHTML(item.vendor)}</strong><span>${escapeHTML(risk.factors[0])}</span></span>
      <span class="risk-score-large">${risk.score}<small>/100</small></span>
    </button>`;
  }).join("") : `<div class="inline-empty"><span aria-hidden="true">✓</span><strong>No high-risk contracts</strong><span>Risk signals are clear right now.</span></div>`;

  const grouped = active.reduce((map, item) => {
    map.set(item.vendor, (map.get(item.vendor) || 0) + Number(item.annualValue || 0));
    return map;
  }, new Map());
  const vendors = [...grouped].sort((a, b) => b[1] - a[1]);
  const maxValue = Math.max(...vendors.map(([, value]) => value), 1);
  $("#vendor-list").innerHTML = vendors.length ? vendors.slice(0, 5).map(([vendor, value]) => {
    const barWidth = Math.round(value / maxValue * 10) * 10;
    return `
    <div class="vendor-row">
      <span class="vendor-logo ${vendorColor(vendor)}">${escapeHTML(initials(vendor))}</span>
      <span class="vendor-name">${escapeHTML(vendor)}</span>
      <span class="vendor-meter" aria-label="${Math.round(value / maxValue * 100)} percent of top vendor exposure"><span class="width-${barWidth}"></span></span>
      <strong class="vendor-value">${escapeHTML(formatMoney(value))}</strong>
    </div>`;
  }).join("") : `<div class="inline-empty">No active vendor records yet.</div>`;
}

function vendorColor(vendor) {
  const colors = ["lavender", "mint", "peach", "sky", "rose"];
  return colors[[...vendor].reduce((sum, char) => sum + char.charCodeAt(0), 0) % colors.length];
}

function renderRegister() {
  const query = ($("#contract-search")?.value || "").trim().toLowerCase();
  const riskFilter = $("#risk-filter")?.value || "all";
  const results = contracts.filter((item) => {
    const searchable = [item.vendor, item.name, item.owner, item.category, ...(item.clauses || []).map((clause) => `${clause.name} ${clause.evidence}`)].join(" ").toLowerCase();
    return (!query || searchable.includes(query)) && (riskFilter === "all" || getRisk(item, todayISO).level === riskFilter);
  }).sort((a, b) => {
    const aDate = getDaysToRenewal(a) ?? Number.MAX_SAFE_INTEGER;
    const bDate = getDaysToRenewal(b) ?? Number.MAX_SAFE_INTEGER;
    return aDate - bDate;
  });

  $("#results-count").textContent = `${results.length} ${results.length === 1 ? "contract" : "contracts"}`;
  $("#contracts-table").innerHTML = results.map((item) => {
    const notice = getNoticeDate(item);
    const ownerMarkup = item.owner
      ? `<span class="owner-avatar">${escapeHTML(initials(item.owner))}</span>${escapeHTML(item.owner)}`
      : `<span class="owner-missing">Unassigned</span>`;
    return `<tr>
      <td><button class="contract-name-button" type="button" data-open-contract="${escapeHTML(item.id)}"><span class="vendor-logo small ${vendorColor(item.vendor)}">${escapeHTML(initials(item.vendor))}</span><span class="contract-cell-copy"><strong>${escapeHTML(item.vendor)}</strong><span>${escapeHTML(item.name)}</span></span></button></td>
      <td><span class="owner-cell">${ownerMarkup}</span></td>
      <td>${escapeHTML(formatDate(item.renewalDate))}</td>
      <td><span class="${daysBetweenISO(todayISO, notice) <= 30 ? "date-urgent" : ""}">${escapeHTML(formatDate(notice))}</span></td>
      <td class="value-cell">${escapeHTML(formatMoney(item.annualValue))}</td>
      <td>${riskPill(item)}</td>
      <td><button class="row-more" type="button" data-open-contract="${escapeHTML(item.id)}" aria-label="View ${escapeHTML(item.vendor)} contract">···</button></td>
    </tr>`;
  }).join("");
  $("#empty-results").classList.toggle("hidden", results.length > 0);
  $(".table-wrap").classList.toggle("hidden", results.length === 0);
}

function renderDetail(id) {
  const contract = contracts.find((item) => item.id === id);
  if (!contract) return closeDrawer();
  const risk = getRisk(contract, todayISO);
  const days = getDaysToRenewal(contract);
  const unresolved = (contract.alerts || []).filter((alert) => !alert.resolved).length;
  $("#detail-title").textContent = contract.vendor;
  $("#detail-content").innerHTML = `
    <div class="detail-title-block"><span class="vendor-logo ${vendorColor(contract.vendor)}">${escapeHTML(initials(contract.vendor))}</span><div><h3>${escapeHTML(contract.name)}</h3><span>${escapeHTML(contract.category)} · ${escapeHTML(contract.status)}</span></div></div>
    <div class="detail-risk-card ${risk.level}"><div><span class="eyebrow">RISK SCORE</span><strong>${risk.score}<small> / 100</small></strong></div>${riskPill(contract)}</div>
    <h3 class="section-title">Risk factors</h3><ul class="factor-list">${risk.factors.map((factor) => `<li><span aria-hidden="true">•</span>${escapeHTML(factor)}</li>`).join("")}</ul>
    <h3 class="section-title">Key details</h3>
    <div class="detail-grid">
      <div><span>Contract owner</span><strong>${escapeHTML(contract.owner || "Unassigned")}</strong><label class="inline-edit">Change owner<input data-field="owner" aria-label="Update contract owner" value="${escapeHTML(contract.owner || "")}" maxlength="100" placeholder="Assign an owner"></label></div>
      <div><span>Annual value</span><strong>${escapeHTML(formatMoney(contract.annualValue))}</strong><label class="inline-edit">Update value<input data-field="annualValue" aria-label="Update annual value" type="number" min="0" step="100" value="${escapeHTML(contract.annualValue)}"></label></div>
      <div><span>Renewal date</span><strong>${escapeHTML(formatDate(contract.renewalDate))}</strong><label class="inline-edit">Update renewal<input data-field="renewalDate" aria-label="Update renewal date" type="date" value="${escapeHTML(contract.renewalDate)}"></label></div>
      <div><span>Notice period</span><strong>${escapeHTML(contract.noticeDays)} days</strong><label class="inline-edit">Update notice days<input data-field="noticeDays" aria-label="Update notice period in days" type="number" min="0" max="1095" value="${escapeHTML(contract.noticeDays)}"></label></div>
      <div><span>Notice deadline</span><strong>${escapeHTML(formatDate(getNoticeDate(contract)))}</strong></div>
      <div><span>Days to renewal</span><strong>${days < 0 ? "Past due" : `${days} days`}</strong></div>
    </div>
    <button class="button button-secondary save-detail" type="button" data-save-contract="${escapeHTML(contract.id)}">Save metadata</button>
    <h3 class="section-title">Document & extracted evidence</h3>
    <div class="evidence-document"><span class="document-icon" aria-hidden="true">PDF</span><span><strong>${escapeHTML(contract.documentName || "No document attached")}</strong><small>Fictional demo reference · not stored</small></span></div>
    <div class="review-status"><span class="status-dot ${contract.reviewStatus === "Reviewed" ? "green-dot" : ""}"></span><span>Review status</span><strong>${escapeHTML(contract.reviewStatus || "Needs review")}</strong></div>
    ${contract.reviewStatus !== "Reviewed" ? `<button class="button button-secondary save-detail" type="button" data-mark-reviewed="${escapeHTML(contract.id)}">Confirm reviewed metadata</button>` : ""}
    <div class="confidence-note">Extraction confidence is a review aid, not proof: ${Math.round((contract.confidence || 0) * 100)}% on seed metadata. All extracted values require human verification.</div>
    ${(contract.clauses || []).length ? contract.clauses.map((clause) => `<article class="clause-card"><div class="clause-heading"><strong>${escapeHTML(clause.name)}</strong><span class="clause-risk ${clause.risk === "high" ? "clause-high" : "clause-low"}">${escapeHTML(clause.risk)} risk</span></div><blockquote>“${escapeHTML(clause.evidence)}”</blockquote><div class="evidence-meta">Evidence excerpt · confidence ${Math.round((clause.confidence || 0) * 100)}% · human review required</div></article>`).join("") : `<p class="muted-copy">No clauses recorded.</p>`}
    <h3 class="section-title">Renewal reminder <span class="section-count">${unresolved}</span></h3>
    <div class="alert-card"><span class="alert-dot ${unresolved ? "" : "resolved-dot"}"></span><div><strong>${unresolved ? "Renewal review" : "Renewal reminder resolved"}</strong><span>Renewal date ${escapeHTML(formatDate(contract.renewalDate))} · notice by ${escapeHTML(formatDate(getNoticeDate(contract)))}</span></div>${unresolved ? `<button class="resolve-button" type="button" data-resolve-alert="${escapeHTML(contract.id)}">Resolve</button>` : `<span class="resolved-label">Done</span>`}</div>
    <h3 class="section-title">Activity history</h3>
    <ol class="history-list">${(contract.history || []).slice().reverse().map((entry) => `<li><span class="history-marker" aria-hidden="true"></span><div><strong>${escapeHTML(entry.action)}</strong><span>${escapeHTML(entry.detail)}</span><small>${escapeHTML(entry.actor)} · ${escapeHTML(formatDate(entry.date))}</small></div></li>`).join("")}</ol>
  `;
}

function openDrawer(id) {
  activeContractId = id;
  $("#drawer-backdrop").classList.remove("hidden");
  $("#detail-drawer").classList.remove("hidden");
  renderDetail(id);
  $("#drawer-close").focus();
}

function closeDrawer() {
  activeContractId = null;
  $("#drawer-backdrop").classList.add("hidden");
  $("#detail-drawer").classList.add("hidden");
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove("visible"), 2800);
}

function observeScrollElements() {
  const elements = $$(".reveal-on-scroll:not(.is-visible)");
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
    }, { threshold: 0.12, rootMargin: "0px 0px -24px 0px" });
  }
  elements.forEach((element) => revealObserver.observe(element));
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
  $("#install-guide").classList.remove("hidden");
  $("#install-guide-backdrop").classList.remove("hidden");
  $("#install-guide-title").focus();
}

function closeInstallGuide() {
  if ($("#install-guide").classList.contains("hidden")) return;
  $("#install-guide").classList.add("hidden");
  $("#install-guide-backdrop").classList.add("hidden");
  const focusTarget = lastInstallTrigger?.closest("#install-guide") ? $("#install-app") : lastInstallTrigger;
  if (focusTarget?.isConnected && focusTarget.offsetParent !== null) focusTarget.focus();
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

function openModal() {
  $("#contract-modal").classList.remove("hidden");
  $("#modal-backdrop").classList.remove("hidden");
  $("#modal-title").focus();
  $("#contract-file").value = "";
  $("#file-name").textContent = "No file selected";
  $("#contract-form").reset();
}

function closeModal() {
  $("#contract-modal").classList.add("hidden");
  $("#modal-backdrop").classList.add("hidden");
}

function handleFileSelect(file) {
  if (!file) return;
  const allowedExtension = /\.(pdf|docx)$/i.test(file.name);
  if (!allowedExtension || file.size > 10 * 1024 * 1024) {
    $("#contract-file").value = "";
    $("#file-name").textContent = "No file selected";
    showToast(!allowedExtension ? "Choose a PDF or DOCX file." : "Files must be 10 MB or smaller.");
    return;
  }
  $("#file-name").textContent = `${file.name} · filename only`;
}

function saveNewContract(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const file = $("#contract-file").files[0];
  const vendor = String(form.get("vendor")).trim();
  const name = String(form.get("name")).trim();
  const renewalDate = String(form.get("renewalDate"));
  const noticeDays = Number(form.get("noticeDays"));
  const annualValue = Number(form.get("value"));

  if (contracts.some((item) => item.vendor.toLowerCase() === vendor.toLowerCase() && item.name.toLowerCase() === name.toLowerCase())) {
    showToast("A contract with this vendor and name already exists.");
    return;
  }
  if (!isValidISODate(renewalDate) || !Number.isInteger(noticeDays) || noticeDays < 0 || noticeDays > 1095 || !Number.isFinite(annualValue) || annualValue < 0) {
    showToast("Check the renewal date, notice period, and annual value.");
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
  closeModal();
  render();
  showToast("Contract added. Review the metadata before relying on it.");
  openDrawer(id);
}

function saveDetail(id) {
  const contract = contracts.find((item) => item.id === id);
  if (!contract) return;
  const owner = $('[data-field="owner"]').value.trim();
  const annualValue = Number($('[data-field="annualValue"]').value);
  const renewalDate = $('[data-field="renewalDate"]').value;
  const noticeDays = Number($('[data-field="noticeDays"]').value);
  if (!isValidISODate(renewalDate) || !Number.isFinite(annualValue) || annualValue < 0 || !Number.isInteger(noticeDays) || noticeDays < 0 || noticeDays > 1095) {
    showToast("Check the renewal date, notice period, and annual value.");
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
  showToast("Contract metadata saved.");
}

function resolveAlert(id) {
  const contract = contracts.find((item) => item.id === id);
  if (!contract) return;
  const alert = contract.alerts?.find((item) => !item.resolved);
  if (!alert) return;
  alert.resolved = true;
  alert.resolvedBy = "Jordan Davis";
  alert.resolvedAt = todayISO;
  addHistory(contract, "Renewal reminder resolved", `${alert.type} marked complete.`);
  saveContracts();
  render();
  showToast("Renewal reminder resolved and recorded.");
}

function markReviewed(id) {
  const contract = contracts.find((item) => item.id === id);
  if (!contract || contract.reviewStatus === "Reviewed") return;
  contract.reviewStatus = "Reviewed";
  addHistory(contract, "Contract metadata verified", "Reviewer confirmed the displayed metadata and evidence.");
  saveContracts();
  render();
  showToast("Review confirmation recorded.");
}

function navigate() {
  const route = location.hash.slice(1) || "overview";
  const isContracts = route === "contracts";
  $("#overview-page").classList.toggle("hidden", isContracts);
  $("#contracts-page").classList.toggle("hidden", !isContracts);
  $("#breadcrumb-current").textContent = isContracts ? "Contracts" : "Overview";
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
}

document.addEventListener("click", (event) => {
  const openButton = event.target.closest("[data-open-contract]");
  if (openButton) openDrawer(openButton.dataset.openContract);
  if (event.target.closest(".add-contract-trigger") || event.target.closest("#add-contract-open")) openModal();
  const saveButton = event.target.closest("[data-save-contract]");
  if (saveButton) saveDetail(saveButton.dataset.saveContract);
  const resolveButton = event.target.closest("[data-resolve-alert]");
  if (resolveButton) resolveAlert(resolveButton.dataset.resolveAlert);
  const reviewButton = event.target.closest("[data-mark-reviewed]");
  if (reviewButton) markReviewed(reviewButton.dataset.markReviewed);
  if (event.target.closest("#drawer-close") || event.target === $("#drawer-backdrop")) closeDrawer();
  if (event.target.closest("#modal-close") || event.target.closest("#modal-cancel") || event.target === $("#modal-backdrop")) closeModal();
  if (event.target.closest("#install-guide-close") || event.target === $("#install-guide-backdrop")) closeInstallGuide();
});

$("#install-app").addEventListener("click", (event) => triggerInstall(event.currentTarget));
$("#install-promo-button").addEventListener("click", (event) => triggerInstall(event.currentTarget));
$("#install-guide-native").addEventListener("click", (event) => triggerInstall(event.currentTarget));
$("#install-guide-close").addEventListener("click", closeInstallGuide);
$("#contract-search").addEventListener("input", renderRegister);
$("#risk-filter").addEventListener("change", renderRegister);
$("#contract-form").addEventListener("submit", saveNewContract);
$("#contract-file").addEventListener("change", (event) => handleFileSelect(event.target.files[0]));
$("#clear-search").addEventListener("click", () => {
  $("#contract-search").value = "";
  $("#risk-filter").value = "all";
  renderRegister();
});
$("#reset-demo").addEventListener("click", () => {
  localStorage.removeItem(STORAGE_KEY);
  contracts = makeSeedContracts(todayISO);
  render();
  showToast("Demo data restored.");
});
$("#role-select").addEventListener("change", (event) => {
  showToast(`${event.target.value} role preview only — no authentication is enabled.`);
});
$("#install-app").addEventListener("click", async () => {
  if (!deferredInstallPrompt) {
    const isAppleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    showToast(isAppleMobile
      ? "To install: tap Share, then Add to Home Screen."
      : "To install: open your browser menu and choose Install app or Add to Home screen.");
    return;
  }
  await deferredInstallPrompt.prompt();
  const { outcome } = await deferredInstallPrompt.userChoice;
  showToast(outcome === "accepted" ? "ContractShield was added to your device." : "Installation was dismissed.");
  deferredInstallPrompt = null;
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
  $("#install-promo-button").classList.add("hidden");
  $("#install-callout").classList.add("hidden");
  closeInstallGuide();
  showToast("ContractShield was installed.");
});
if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true) {
  $("#install-app").classList.add("hidden");
  $("#install-callout").classList.add("hidden");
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
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeModal();
    closeDrawer();
    closeInstallGuide();
  }
  const activeDialog = [$("#contract-modal"), $("#install-guide")].find((dialog) => !dialog.classList.contains("hidden"));
  if (event.key === "Tab" && activeDialog) {
    const focusable = $$("button:not(:disabled), input:not(:disabled), select:not(:disabled)", activeDialog).filter((element) => element.offsetParent !== null);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
});

document.body.classList.add("js-ready");
render();
navigate();
if (storageWarning) showToast("Saved demo data could not be read; showing the fictional seed records.");
