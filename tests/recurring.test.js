const { test, assert } = require("./_lib");
const R = require("../public/recurring");

test("parseYMD + formatYMD roundtrip", () => {
  assert.equal(R.formatYMD(R.parseYMD("2026-05-21")), "2026-05-21");
  assert.equal(R.formatYMD(R.parseYMD("2024-02-29")), "2024-02-29");
});

test("isLeap", () => {
  assert.equal(R.isLeap(2024), true);
  assert.equal(R.isLeap(2025), false);
  assert.equal(R.isLeap(2100), false); // century non-leap
  assert.equal(R.isLeap(2000), true);  // 400-year leap
});

test("lastDayOfMonth", () => {
  assert.equal(R.lastDayOfMonth(2024, 2), 29);
  assert.equal(R.lastDayOfMonth(2025, 2), 28);
  assert.equal(R.lastDayOfMonth(2026, 4), 30);
  assert.equal(R.lastDayOfMonth(2026, 12), 31);
});

test("addDays wraps months and years", () => {
  assert.deepEqual(R.addDays({ y: 2026, m: 1, d: 31 }, 1), { y: 2026, m: 2, d: 1 });
  assert.deepEqual(R.addDays({ y: 2026, m: 12, d: 31 }, 1), { y: 2027, m: 1, d: 1 });
  assert.deepEqual(R.addDays({ y: 2024, m: 2, d: 28 }, 1), { y: 2024, m: 2, d: 29 });
});

test("addMonths clamps day to last day of target month", () => {
  assert.deepEqual(R.addMonths({ y: 2026, m: 1, d: 31 }, 1), { y: 2026, m: 2, d: 28 });
  assert.deepEqual(R.addMonths({ y: 2024, m: 1, d: 31 }, 1), { y: 2024, m: 2, d: 29 });
  assert.deepEqual(R.addMonths({ y: 2026, m: 3, d: 31 }, 1), { y: 2026, m: 4, d: 30 });
});

test("addYears Feb 29 -> Feb 28 in non-leap", () => {
  assert.deepEqual(R.addYears({ y: 2024, m: 2, d: 29 }, 1), { y: 2025, m: 2, d: 28 });
  assert.deepEqual(R.addYears({ y: 2024, m: 2, d: 29 }, 4), { y: 2028, m: 2, d: 29 });
});

test("cmpYMD sign", () => {
  assert.ok(R.cmpYMD({ y: 2026, m: 1, d: 1 }, { y: 2026, m: 1, d: 2 }) < 0);
  assert.ok(R.cmpYMD({ y: 2026, m: 2, d: 1 }, { y: 2026, m: 1, d: 31 }) > 0);
  assert.equal(R.cmpYMD({ y: 2026, m: 5, d: 21 }, { y: 2026, m: 5, d: 21 }), 0);
});

function ruleDaily(start, opts = {}) {
  return {
    id: "r1", type: "expense", category: "X", subcategory: "",
    amount: 1, currency: "THB", notes: "",
    cadence: { kind: "daily" },
    startDate: start,
    occurrenceCount: 0, autoConfirm: true, paused: false,
    ...opts,
  };
}
function ruleWeekly(start, weekday, opts = {}) {
  return { ...ruleDaily(start, opts), cadence: { kind: "weekly", weekday } };
}

test("daily: no occurrences when today < startDate", () => {
  const r = ruleDaily("2026-05-21");
  assert.deepEqual(R.computeOccurrences(r, "2026-05-20"), []);
});

test("daily: one occurrence on startDate", () => {
  const r = ruleDaily("2026-05-21");
  assert.deepEqual(R.computeOccurrences(r, "2026-05-21"), ["2026-05-21"]);
});

test("daily: backfill 7 days", () => {
  const r = ruleDaily("2026-05-15");
  assert.deepEqual(R.computeOccurrences(r, "2026-05-21"), [
    "2026-05-15", "2026-05-16", "2026-05-17", "2026-05-18",
    "2026-05-19", "2026-05-20", "2026-05-21",
  ]);
});

test("daily: respects lastGeneratedDate bookmark", () => {
  const r = ruleDaily("2026-05-15", { lastGeneratedDate: "2026-05-19" });
  assert.deepEqual(R.computeOccurrences(r, "2026-05-21"), ["2026-05-20", "2026-05-21"]);
});

test("weekly: first occurrence is next matching weekday on/after startDate", () => {
  // 2026-05-21 is a Thursday (weekday 4)
  // Rule starts 2026-05-18 (Mon), weekday=4 (Thu) -> first occurrence 2026-05-21
  const r = ruleWeekly("2026-05-18", 4);
  assert.deepEqual(R.computeOccurrences(r, "2026-05-21"), ["2026-05-21"]);
});

test("weekly: every 7 days after first hit", () => {
  const r = ruleWeekly("2026-05-21", 4); // Thursdays
  assert.deepEqual(R.computeOccurrences(r, "2026-06-11"), [
    "2026-05-21", "2026-05-28", "2026-06-04", "2026-06-11",
  ]);
});

function ruleMonthly(start, dayOfMonth, opts = {}) {
  return { ...ruleDaily(start, opts), cadence: { kind: "monthly", dayOfMonth } };
}

test("monthly: day 1 across three months", () => {
  const r = ruleMonthly("2026-01-01", 1);
  assert.deepEqual(R.computeOccurrences(r, "2026-03-15"), [
    "2026-01-01", "2026-02-01", "2026-03-01",
  ]);
});

test("monthly: day 31 falls back to last day of month (Feb)", () => {
  const r = ruleMonthly("2026-01-31", 31);
  assert.deepEqual(R.computeOccurrences(r, "2026-04-30"), [
    "2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30",
  ]);
});

test("monthly: day 31 in leap-year Feb -> Feb 29", () => {
  const r = ruleMonthly("2024-01-31", 31);
  assert.deepEqual(R.computeOccurrences(r, "2024-02-29"), [
    "2024-01-31", "2024-02-29",
  ]);
});

test("monthly: startDate mid-month, dayOfMonth=1 -> snap forward to next month's 1st", () => {
  const r = ruleMonthly("2026-05-10", 1);
  assert.deepEqual(R.computeOccurrences(r, "2026-07-15"), [
    "2026-06-01", "2026-07-01",
  ]);
});

function ruleYearly(start, month, day, opts = {}) {
  return { ...ruleDaily(start, opts), cadence: { kind: "yearly", month, day } };
}

test("yearly: anniversary across three years", () => {
  const r = ruleYearly("2024-05-21", 5, 21);
  assert.deepEqual(R.computeOccurrences(r, "2026-05-21"), [
    "2024-05-21", "2025-05-21", "2026-05-21",
  ]);
});

test("yearly: Feb 29 falls back to Feb 28 in non-leap year", () => {
  const r = ruleYearly("2024-02-29", 2, 29);
  assert.deepEqual(R.computeOccurrences(r, "2025-12-31"), [
    "2024-02-29", "2025-02-28",
  ]);
});

test("yearly: Feb 29 stays Feb 29 in next leap year", () => {
  const r = ruleYearly("2024-02-29", 2, 29, { lastGeneratedDate: "2024-02-29" });
  assert.deepEqual(R.computeOccurrences(r, "2028-12-31"), [
    "2025-02-28", "2026-02-28", "2027-02-28", "2028-02-29",
  ]);
});

test("endDate caps backfill at the endDate (inclusive)", () => {
  const r = ruleDaily("2026-05-15", { endDate: "2026-05-18" });
  assert.deepEqual(R.computeOccurrences(r, "2026-05-21"), [
    "2026-05-15", "2026-05-16", "2026-05-17", "2026-05-18",
  ]);
});

test("maxOccurrences caps total", () => {
  const r = ruleDaily("2026-05-15", { maxOccurrences: 3 });
  assert.deepEqual(R.computeOccurrences(r, "2026-05-21"), [
    "2026-05-15", "2026-05-16", "2026-05-17",
  ]);
});

test("maxOccurrences respects already-counted occurrenceCount", () => {
  const r = ruleDaily("2026-05-15", { maxOccurrences: 5, occurrenceCount: 3, lastGeneratedDate: "2026-05-17" });
  assert.deepEqual(R.computeOccurrences(r, "2026-05-21"), [
    "2026-05-18", "2026-05-19",
  ]);
});

test("paused rule returns no occurrences", () => {
  const r = ruleDaily("2026-05-15", { paused: true });
  assert.deepEqual(R.computeOccurrences(r, "2026-05-21"), []);
});

test("unpauseRule with existing lastGeneratedDate sets bookmark to today", () => {
  const r = ruleDaily("2026-05-01", { paused: true, lastGeneratedDate: "2026-05-05" });
  R.unpauseRule(r, "2026-05-21");
  assert.equal(r.paused, false);
  assert.equal(r.lastGeneratedDate, "2026-05-21");
  // After unpause, no backfill of the pause window:
  assert.deepEqual(R.computeOccurrences(r, "2026-05-21"), []);
});

test("unpauseRule with no lastGeneratedDate sets startDate to today", () => {
  const r = ruleDaily("2026-05-01", { paused: true });
  R.unpauseRule(r, "2026-05-21");
  assert.equal(r.paused, false);
  assert.equal(r.startDate, "2026-05-21");
  assert.deepEqual(R.computeOccurrences(r, "2026-05-21"), ["2026-05-21"]);
});

test("applyEndChecks pauses rule when endDate reached", () => {
  const r = ruleDaily("2026-01-01", {
    endDate: "2026-05-21",
    lastGeneratedDate: "2026-05-21",
  });
  R.applyEndChecks(r);
  assert.equal(r.paused, true);
});

test("applyEndChecks pauses rule when maxOccurrences reached", () => {
  const r = ruleDaily("2026-01-01", { maxOccurrences: 3, occurrenceCount: 3 });
  R.applyEndChecks(r);
  assert.equal(r.paused, true);
});

test("applyEndChecks leaves rule alone when neither cap reached", () => {
  const r = ruleDaily("2026-01-01", { maxOccurrences: 5, occurrenceCount: 2 });
  R.applyEndChecks(r);
  assert.equal(r.paused, false);
});

test("buildRecordFromRule clones template + sets date and ruleId, no fx fields", () => {
  const r = ruleDaily("2026-05-15", {
    type: "expense", category: "Food", subcategory: "Coffee",
    amount: 120, currency: "THB", notes: "n",
  });
  const rec = R.buildRecordFromRule(r, "2026-05-21");
  assert.equal(rec.type, "expense");
  assert.equal(rec.category, "Food");
  assert.equal(rec.subcategory, "Coffee");
  assert.equal(rec.amount, 120);
  assert.equal(rec.currency, "THB");
  assert.equal(rec.notes, "n");
  assert.equal(rec.date, "2026-05-21");
  assert.equal(rec.ruleId, "r1");
  assert.ok(typeof rec.id === "string" && rec.id.length > 0);
  // createdAt/updatedAt are numeric ms (matches the rest of the app's record shape)
  assert.ok(typeof rec.createdAt === "number" && rec.createdAt > 0);
  assert.ok(typeof rec.updatedAt === "number" && rec.updatedAt > 0);
  // No FX fields baked in — those come from attachConversion later.
  assert.equal(rec.convertedAmount, undefined);
  assert.equal(rec.rate, undefined);
});

/* ---- Re-checks after an await (v102: recurring-run race) ---- */

test("draftStillValid: unchanged rule -> true", () => {
  const r = ruleDaily("2026-05-01", { lastGeneratedDate: "2026-05-10", occurrenceCount: 10 });
  const snap = R.ruleSnapshot(r);
  const fresh = JSON.parse(JSON.stringify(r)); // reloaded from storage
  assert.equal(R.draftStillValid(fresh, snap), true);
});

test("draftStillValid: rule gone -> false", () => {
  const snap = R.ruleSnapshot(ruleDaily("2026-05-01"));
  assert.equal(R.draftStillValid(undefined, snap), false);
  assert.equal(R.draftStillValid(null, snap), false);
});

test("draftStillValid: rule paused meanwhile -> false", () => {
  const r = ruleDaily("2026-05-01");
  const snap = R.ruleSnapshot(r);
  assert.equal(R.draftStillValid({ ...r, paused: true }, snap), false);
});

test("draftStillValid: bookmark moved meanwhile (lastGeneratedDate or occurrenceCount) -> false", () => {
  const r = ruleDaily("2026-05-01", { lastGeneratedDate: "2026-05-10", occurrenceCount: 10 });
  const snap = R.ruleSnapshot(r);
  assert.equal(R.draftStillValid({ ...r, lastGeneratedDate: "2026-05-12" }, snap), false);
  assert.equal(R.draftStillValid({ ...r, occurrenceCount: 11 }, snap), false);
});

test("draftStillValid: rule edited meanwhile (amount, category rename) -> false", () => {
  const r = ruleDaily("2026-05-01");
  const snap = R.ruleSnapshot(r);
  assert.equal(R.draftStillValid({ ...r, amount: 2 }, snap), false);
  assert.equal(R.draftStillValid({ ...r, category: "Y" }, snap), false);
});

test("draftDropReason: null when the draft may be committed", () => {
  const r = ruleDaily("2026-05-01", { lastGeneratedDate: "2026-05-10", occurrenceCount: 10 });
  const snap = R.ruleSnapshot(r);
  assert.equal(R.draftDropReason(JSON.parse(JSON.stringify(r)), snap), null);
});

test("draftDropReason: gone / paused (no fresh run needed)", () => {
  const r = ruleDaily("2026-05-01");
  const snap = R.ruleSnapshot(r);
  assert.equal(R.draftDropReason(undefined, snap), "gone");
  assert.equal(R.draftDropReason(null, snap), "gone");
  assert.equal(R.draftDropReason({ ...r, paused: true }, snap), "paused");
  // Paused AND edited: still "paused" — a paused rule makes no records.
  assert.equal(R.draftDropReason({ ...r, paused: true, category: "Y" }, snap), "paused");
});

test("draftDropReason: changed for an edit, a rename or a moved bookmark", () => {
  const r = ruleDaily("2026-05-01", { lastGeneratedDate: "2026-05-10", occurrenceCount: 10 });
  const snap = R.ruleSnapshot(r);
  assert.equal(R.draftDropReason({ ...r, category: "Renamed" }, snap), "changed");
  assert.equal(R.draftDropReason({ ...r, amount: 99 }, snap), "changed");
  assert.equal(R.draftDropReason({ ...r, lastGeneratedDate: "2026-05-12" }, snap), "changed");
});

test("draftStillValid agrees with draftDropReason === null", () => {
  const r = ruleDaily("2026-05-01");
  const snap = R.ruleSnapshot(r);
  for (const fresh of [r, null, { ...r, paused: true }, { ...r, amount: 5 }]) {
    assert.equal(R.draftStillValid(fresh, snap), R.draftDropReason(fresh, snap) === null);
  }
});

test("pendingIndex: finds by rule id AND due date; -1 when gone", () => {
  const q = [
    { ruleId: "a", dueDate: "2026-05-01" },
    { ruleId: "b", dueDate: "2026-05-01" },
    { ruleId: "a", dueDate: "2026-06-01" },
  ];
  assert.equal(R.pendingIndex(q, "a", "2026-06-01"), 2);
  assert.equal(R.pendingIndex(q, "b", "2026-05-01"), 1);
  assert.equal(R.pendingIndex(q, "b", "2026-06-01"), -1);
  assert.equal(R.pendingIndex(null, "a", "2026-05-01"), -1);
});

test("pendingStillDue: rule present, active, entry still queued -> true", () => {
  const rule = ruleDaily("2026-05-01", { id: "a", autoConfirm: false });
  const e = { ruleId: "a", dueDate: "2026-05-02" };
  assert.equal(R.pendingStillDue(rule, e, [e]), true);
  // A rebuilt queue holds new objects: matched by key, not identity.
  assert.equal(R.pendingStillDue(rule, e, [{ ruleId: "a", dueDate: "2026-05-02" }]), true);
});

test("pendingStillDue: already taken (left the queue) / rule gone -> false", () => {
  const rule = ruleDaily("2026-05-01", { id: "a", autoConfirm: false });
  const e = { ruleId: "a", dueDate: "2026-05-02" };
  assert.equal(R.pendingStillDue(rule, e, []), false);
  assert.equal(R.pendingStillDue(rule, e, [{ ruleId: "a", dueDate: "2026-05-03" }]), false);
  assert.equal(R.pendingStillDue(undefined, e, [e]), false);
});

test("pendingStillDue: a paused rule's queued row is still actionable (v101 behaviour)", () => {
  const rule = ruleDaily("2026-05-01", { id: "a", autoConfirm: false, paused: true });
  const e = { ruleId: "a", dueDate: "2026-05-02" };
  assert.equal(R.pendingStillDue(rule, e, [e]), true);
});

test("end-dated rule, out of order: confirm the end-date row first, the earlier rows stay confirmable", () => {
  const rule = {
    id: "m", type: "expense", category: "Rent", subcategory: "", amount: 100, currency: "THB", notes: "",
    cadence: { kind: "monthly", dayOfMonth: 1 }, startDate: "2026-09-01", endDate: "2026-11-01",
    occurrenceCount: 0, autoConfirm: false, paused: false,
  };
  const due = R.computeOccurrences(rule, "2026-12-21");
  assert.deepEqual(due, ["2026-09-01", "2026-10-01", "2026-11-01"]);
  const queue = due.map((d) => ({ ruleId: "m", dueDate: d }));
  // Confirm the end-date row first: the end check pauses the rule.
  R.advanceRule(rule, "2026-11-01");
  queue.splice(R.pendingIndex(queue, "m", "2026-11-01"), 1);
  assert.equal(rule.paused, true);
  // The earlier rows are still due and confirmable...
  for (const d of ["2026-09-01", "2026-10-01"]) {
    const e = { ruleId: "m", dueDate: d };
    assert.equal(R.pendingStillDue(rule, e, queue), true, d + " should stay confirmable");
    R.advanceRule(rule, d);
    queue.splice(R.pendingIndex(queue, "m", d), 1);
  }
  // ...each counted, the bookmark never went back, nothing regenerates.
  assert.equal(rule.occurrenceCount, 3);
  assert.equal(rule.lastGeneratedDate, "2026-11-01");
  assert.deepEqual(R.computeOccurrences(rule, "2026-12-21"), []);
});

test("pendingStillDue: an earlier row after a later one was confirmed is still due", () => {
  const rule = ruleDaily("2026-05-01", { id: "a", autoConfirm: false, lastGeneratedDate: "2026-05-03" });
  const e = { ruleId: "a", dueDate: "2026-05-02" };
  assert.equal(R.pendingStillDue(rule, e, [e]), true);
});

test("advanceRule: moves the bookmark forward and counts", () => {
  const r = ruleDaily("2026-05-01", { lastGeneratedDate: "2026-05-01", occurrenceCount: 1 });
  R.advanceRule(r, "2026-05-02");
  assert.equal(r.lastGeneratedDate, "2026-05-02");
  assert.equal(r.occurrenceCount, 2);
  const fresh = ruleDaily("2026-05-01"); // never generated
  R.advanceRule(fresh, "2026-05-01");
  assert.equal(fresh.lastGeneratedDate, "2026-05-01");
  assert.equal(fresh.occurrenceCount, 1);
});

test("advanceRule: an earlier date never moves the bookmark back (out-of-order confirms)", () => {
  const r = ruleDaily("2026-05-01", { lastGeneratedDate: "2026-05-03", occurrenceCount: 3 });
  R.advanceRule(r, "2026-05-02");
  assert.equal(r.lastGeneratedDate, "2026-05-03");
  assert.equal(r.occurrenceCount, 4);
  // ...so the next run starts after 05-03, not again at 05-03.
  assert.deepEqual(R.computeOccurrences(r, "2026-05-04"), ["2026-05-04"]);
});

test("advanceRule: applies the end checks", () => {
  const r = ruleDaily("2026-05-01", { maxOccurrences: 2, occurrenceCount: 1 });
  R.advanceRule(r, "2026-05-02");
  assert.equal(r.paused, true);
  const d = ruleDaily("2026-05-01", { endDate: "2026-05-05" });
  R.advanceRule(d, "2026-05-05");
  assert.equal(d.paused, true);
});

test("recordMatchesRule: same fields -> true; edited amount / renamed category / other rule -> false", () => {
  const rule = ruleDaily("2026-05-01", { category: "Food", subcategory: "Coffee", amount: 120, notes: "n" });
  const rec = R.buildRecordFromRule(rule, "2026-05-02");
  rec.convertedAmount = 4; rec.rate = 0.03; // FX fields don't matter
  assert.equal(R.recordMatchesRule(rec, rule), true);
  assert.equal(R.recordMatchesRule(rec, { ...rule, amount: 150 }), false);
  assert.equal(R.recordMatchesRule(rec, { ...rule, category: "Meals" }), false);
  assert.equal(R.recordMatchesRule(rec, { ...rule, id: "r2" }), false);
  assert.equal(R.recordMatchesRule(rec, null), false);
});
