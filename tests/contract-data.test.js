import test from "node:test";
import assert from "node:assert/strict";
import { addDaysISO, canPerformAction, daysBetweenISO, getLifecycleStage, getNoticeDate, getRisk, isValidISODate, makeSeedContracts } from "../src/contract-data.js";

test("date helpers validate dates and handle UTC month, year, and leap-day boundaries", () => {
  assert.equal(isValidISODate("2028-02-29"), true);
  assert.equal(isValidISODate("2027-02-29"), false);
  assert.equal(isValidISODate("2028-2-09"), false);
  assert.equal(addDaysISO("2028-02-28", 1), "2028-02-29");
  assert.equal(addDaysISO("2028-12-31", 1), "2029-01-01");
  assert.equal(addDaysISO("2028-01-01", -1), "2027-12-31");
  assert.equal(daysBetweenISO("2028-02-28", "2028-03-01"), 2);
  assert.equal(daysBetweenISO("invalid", "2028-03-01"), null);
});

test("notice deadline uses renewal date minus a validated notice period", () => {
  assert.equal(getNoticeDate({ renewalDate: "2028-03-01", noticeDays: 30 }), "2028-01-31");
  assert.equal(getNoticeDate({ renewalDate: "2028-03-01", noticeDays: 0 }), "2028-03-01");
  assert.equal(getNoticeDate({ renewalDate: "2028-02-30", noticeDays: 30 }), null);
  assert.equal(getNoticeDate({ renewalDate: "2028-03-01", noticeDays: -1 }), null);
});

test("risk score explains missing owners, deadline urgency, clauses, and value", () => {
  const contract = {
    owner: "",
    renewalDate: "2028-03-05",
    noticeDays: 30,
    annualValue: 150_000,
    clauses: [{ risk: "high" }, { risk: "high" }, { risk: "low" }],
  };
  const risk = getRisk(contract, "2028-01-01");
  assert.equal(risk.score, 85);
  assert.equal(risk.level, "high");
  assert.deepEqual(risk.factors, [
    "No contract owner assigned",
    "Notice deadline is within 60 days",
    "2 clauses flagged for review",
    "Annual value is $100k or more",
  ]);
});

test("risk is capped at 100 and expired notice windows score as urgent", () => {
  const risk = getRisk({
    owner: "",
    renewalDate: "2027-12-01",
    noticeDays: 90,
    annualValue: 1_000_000,
    clauses: Array.from({ length: 5 }, () => ({ risk: "high" })),
  }, "2027-09-03");
  assert.equal(risk.score, 100);
  assert.equal(risk.level, "high");
  assert.ok(risk.factors.includes("Notice deadline has passed"));
});

test("seed contracts are fictional, reproducible relative to today, and contain a notice deadline", () => {
  const first = makeSeedContracts("2028-01-01");
  const second = makeSeedContracts("2028-01-01");
  assert.deepEqual(first, second);
  assert.equal(first.length, 6);
  assert.equal(first[0].renewalDate, "2028-02-17");
  assert.equal(getNoticeDate(first[0]), "2027-12-19");
});

test("lifecycle stages prioritize explicit renewal and review states before inferred notice windows", () => {
  const contract = { status: "Active", reviewStatus: "Reviewed", renewalDate: "2028-03-01", noticeDays: 30 };
  assert.equal(getLifecycleStage(contract, "2028-01-31"), "In Notice Window");
  assert.equal(getLifecycleStage(contract, "2028-01-01"), "Active");
  assert.equal(getLifecycleStage({ ...contract, reviewStatus: "Needs review" }, "2028-01-31"), "In Review");
  assert.equal(getLifecycleStage({ ...contract, status: "Renewed", reviewStatus: "Needs review" }, "2028-01-31"), "Renewed");
  assert.equal(getLifecycleStage({ ...contract, lifecycleStage: "In Notice Window" }, "2028-01-01"), "In Notice Window");
  assert.equal(getLifecycleStage({ ...contract, lifecycleStage: "Active", reviewStatus: "Needs review" }, "2028-01-31"), "In Review");
});

test("demo roles restrict write actions by responsibility", () => {
  const owned = { owner: "Jordan Davis" };
  const other = { owner: "Maya Chen" };
  assert.equal(canPerformAction("Administrator", "create"), true);
  assert.equal(canPerformAction("Contract owner", "edit", owned), true);
  assert.equal(canPerformAction("Contract owner", "edit", other), false);
  assert.equal(canPerformAction("Contract owner", "review", owned), false);
  assert.equal(canPerformAction("Reviewer", "review", other), true);
  assert.equal(canPerformAction("Reviewer", "edit", other), false);
  assert.equal(canPerformAction("Viewer", "resolve", owned), false);
});
