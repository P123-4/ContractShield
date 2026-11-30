export const STORAGE_KEY = "contractshield-demo-v1";
export const LIFECYCLE_STAGES = ["In Review", "Active", "In Notice Window", "Renewed"];

export function isValidISODate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function addDaysISO(value, days) {
  if (!isValidISODate(value) || !Number.isInteger(days)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function daysBetweenISO(from, to) {
  if (!isValidISODate(from) || !isValidISODate(to)) return null;
  const [fromYear, fromMonth, fromDay] = from.split("-").map(Number);
  const [toYear, toMonth, toDay] = to.split("-").map(Number);
  const start = Date.UTC(fromYear, fromMonth - 1, fromDay);
  const end = Date.UTC(toYear, toMonth - 1, toDay);
  return Math.round((end - start) / 86_400_000);
}

export function getNoticeDate(contract) {
  if (!isValidISODate(contract.renewalDate) || !Number.isInteger(contract.noticeDays) || contract.noticeDays < 0 || contract.noticeDays > 1095) return null;
  return addDaysISO(contract.renewalDate, -contract.noticeDays);
}

export function getLifecycleStage(contract, today = new Date().toISOString().slice(0, 10)) {
  if (contract.status === "Renewed") return "Renewed";
  if (contract.reviewStatus !== "Reviewed") return "In Review";
  if (LIFECYCLE_STAGES.includes(contract.lifecycleStage) && contract.lifecycleStage !== "In Review") return contract.lifecycleStage;
  const renewalDays = daysBetweenISO(today, contract.renewalDate);
  const noticeDate = getNoticeDate(contract);
  const noticeDays = noticeDate ? daysBetweenISO(today, noticeDate) : null;
  if (renewalDays !== null && renewalDays >= 0 && noticeDays !== null && noticeDays <= 0) return "In Notice Window";
  return "Active";
}

export function canPerformAction(role, action, contract, actorName = "Jordan Davis") {
  const normalizedRole = String(role || "").toLowerCase();
  if (normalizedRole === "administrator") return true;
  if (normalizedRole === "contract owner") {
    const ownsContract = contract?.owner?.trim().toLowerCase() === actorName.toLowerCase();
    return ownsContract && ["edit", "resolve", "lifecycle"].includes(action);
  }
  if (normalizedRole === "reviewer") return ["review", "resolve"].includes(action);
  return false;
}

export function getRisk(contract, today = new Date().toISOString().slice(0, 10)) {
  const factors = [];
  let score = 0;
  if (!contract.owner?.trim()) {
    score += 25;
    factors.push("No contract owner assigned");
  }

  const noticeDate = getNoticeDate(contract);
  const daysToNotice = noticeDate && isValidISODate(today) ? daysBetweenISO(today, noticeDate) : null;
  if (daysToNotice !== null && daysToNotice <= 0) {
    score += 35;
    factors.push(daysToNotice < 0 ? "Notice deadline has passed" : "Notice deadline is today");
  } else if (daysToNotice !== null && daysToNotice <= 30) {
    score += 30;
    factors.push("Notice deadline is within 30 days");
  } else if (daysToNotice !== null && daysToNotice <= 60) {
    score += 15;
    factors.push("Notice deadline is within 60 days");
  }

  const unfavorableCount = (contract.clauses || []).filter((clause) => clause.risk === "high").length;
  if (unfavorableCount > 0) {
    score += Math.min(unfavorableCount * 20, 30);
    factors.push(`${unfavorableCount} clause${unfavorableCount === 1 ? "" : "s"} flagged for review`);
  }
  if (Number(contract.annualValue) >= 100_000) {
    score += 15;
    factors.push("Annual value is $100k or more");
  }

  score = Math.min(score, 100);
  return {
    score,
    level: score >= 60 ? "high" : score >= 30 ? "medium" : "low",
    factors: factors.length ? factors : ["No elevated risk signals"],
  };
}

export function makeSeedContracts(today = new Date().toISOString().slice(0, 10)) {
  const contract = (fields) => ({
    id: fields.id,
    vendor: fields.vendor,
    name: fields.name,
    owner: fields.owner,
    annualValue: fields.annualValue,
    renewalDate: addDaysISO(today, fields.renewalIn),
    noticeDays: fields.noticeDays,
    category: fields.category,
    status: "Active",
    documentName: fields.documentName,
    clauses: fields.clauses || [],
    confidence: fields.confidence ?? 0.96,
    reviewStatus: fields.reviewStatus || "Reviewed",
    alerts: [{ id: `${fields.id}-renewal`, type: "Renewal review", resolved: false }],
    history: [{
      date: addDaysISO(today, -12),
      actor: fields.owner || "Jordan Davis",
      action: fields.reviewStatus === "Needs review" ? "Contract record created" : "Contract record reviewed",
      detail: fields.reviewStatus === "Needs review" ? "Seed metadata pending human review." : "Key metadata and renewal terms confirmed.",
    }],
  });

  return [
    contract({
      id: "c-1042", vendor: "Northstar Analytics", name: "Enterprise data platform", owner: "Maya Chen",
      annualValue: 148000, renewalIn: 47, noticeDays: 60, category: "Data & analytics",
      documentName: "northstar-enterprise-agreement.pdf",
      clauses: [{ name: "Auto-renewal", risk: "high", confidence: 0.97, evidence: "This Agreement will automatically renew for successive one (1) year terms unless either party gives written notice of non-renewal at least sixty (60) days before the end of the then-current term." }],
    }),
    contract({
      id: "c-1038", vendor: "Harborlight Security", name: "Managed detection & response", owner: "Elliot Park",
      annualValue: 86000, renewalIn: 24, noticeDays: 30, category: "Security",
      documentName: "harborlight-mdr-order-form.docx",
      clauses: [{ name: "Data retention", risk: "high", confidence: 0.89, evidence: "Provider may retain service data for up to 180 days following termination for service continuity and analytics." }],
    }),
    contract({
      id: "c-1029", vendor: "Juniper Works", name: "Product design services", owner: "Avery Patel",
      annualValue: 42000, renewalIn: 71, noticeDays: 45, category: "Professional services",
      reviewStatus: "Needs review",
      documentName: "juniper-design-services.pdf",
      clauses: [{ name: "Termination", risk: "low", confidence: 0.94, evidence: "Either party may terminate for convenience on thirty (30) days' written notice." }],
    }),
    contract({
      id: "c-1016", vendor: "Cloudline Systems", name: "Cloud infrastructure agreement", owner: "",
      annualValue: 224000, renewalIn: 138, noticeDays: 90, category: "Cloud & infrastructure",
      documentName: "cloudline-master-services.pdf",
      clauses: [{ name: "Liability cap", risk: "high", confidence: 0.82, evidence: "Except for excluded claims, each party's aggregate liability shall not exceed fees paid in the three months preceding the event giving rise to liability." }],
    }),
    contract({
      id: "c-1008", vendor: "Mosaic Payroll", name: "Payroll services subscription", owner: "Jordan Davis",
      annualValue: 31800, renewalIn: 205, noticeDays: 30, category: "Human resources",
      documentName: "mosaic-payroll-subscription.pdf",
      clauses: [{ name: "Renewal", risk: "low", confidence: 0.99, evidence: "Renewal may be declined at least thirty (30) days before the renewal date." }],
    }),
    contract({
      id: "c-0994", vendor: "Redwood Legal", name: "Legal research workspace", owner: "Nina Flores",
      annualValue: 126000, renewalIn: 12, noticeDays: 60, category: "Legal & compliance",
      documentName: "redwood-legal-order.pdf",
      clauses: [{ name: "Auto-renewal", risk: "high", confidence: 0.91, evidence: "The subscription automatically renews for an additional twelve-month period unless cancelled no less than sixty days before renewal." }],
    }),
  ];
}
