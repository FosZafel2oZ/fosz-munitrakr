/* MuniTrakr recurring rules — pure functions. Browser global + Node require. */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory();
  } else {
    Object.assign(root, factory());
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  // ---- Date helpers (string-based YYYY-MM-DD, no `new Date(string)`) ----
  function parseYMD(s) {
    const [y, m, d] = s.split("-").map(Number);
    return { y, m, d };
  }
  function formatYMD({ y, m, d }) {
    const mm = String(m).padStart(2, "0");
    const dd = String(d).padStart(2, "0");
    return `${y}-${mm}-${dd}`;
  }
  function isLeap(y) {
    return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  }
  function lastDayOfMonth(y, m) {
    return [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  }
  function addDays(ymd, n) {
    // Use local-date arithmetic via Date but only with integer Y/M/D inputs.
    const d = new Date(ymd.y, ymd.m - 1, ymd.d);
    d.setDate(d.getDate() + n);
    return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() };
  }
  function addMonths(ymd, n) {
    const totalMonths = (ymd.y * 12 + (ymd.m - 1)) + n;
    const y = Math.floor(totalMonths / 12);
    const m = (totalMonths % 12) + 1;
    const d = Math.min(ymd.d, lastDayOfMonth(y, m));
    return { y, m, d };
  }
  function addYears(ymd, n) {
    const y = ymd.y + n;
    const d = Math.min(ymd.d, lastDayOfMonth(y, ymd.m));
    return { y, m: ymd.m, d };
  }
  function cmpYMD(a, b) {
    if (a.y !== b.y) return a.y - b.y;
    if (a.m !== b.m) return a.m - b.m;
    return a.d - b.d;
  }

  function computeOccurrences(rule, todayStr) {
    if (rule.paused || !rule.cadence) return [];
    const today = parseYMD(todayStr);
    const endCap = rule.endDate ? parseYMD(rule.endDate) : null;
    const remaining = rule.maxOccurrences != null
      ? Math.max(0, rule.maxOccurrences - (rule.occurrenceCount || 0))
      : Infinity;
    if (remaining === 0) return [];

    // Start cursor = day after lastGeneratedDate, else startDate.
    let cursor = rule.lastGeneratedDate
      ? addDays(parseYMD(rule.lastGeneratedDate), 1)
      : parseYMD(rule.startDate);

    // Cadence-specific "snap-up to next valid date >= cursor".
    cursor = snapToCadence(cursor, rule.cadence);

    const out = [];
    while (cmpYMD(cursor, today) <= 0 && (!endCap || cmpYMD(cursor, endCap) <= 0)) {
      out.push(formatYMD(cursor));
      if (out.length >= remaining) break;
      cursor = stepCadence(cursor, rule.cadence);
    }
    return out;
  }

  function snapToCadence(ymd, cadence) {
    if (cadence.kind === "daily") return ymd;
    if (cadence.kind === "weekly") {
      // Find first date >= ymd with .getDay() === cadence.weekday
      const dt = new Date(ymd.y, ymd.m - 1, ymd.d);
      const diff = (cadence.weekday - dt.getDay() + 7) % 7;
      return addDays(ymd, diff);
    }
    if (cadence.kind === "monthly") {
      // Try this month first; if cadence day < ymd.d, jump to next month.
      const target = monthlyDateInMonth(ymd.y, ymd.m, cadence.dayOfMonth);
      if (cmpYMD(target, ymd) >= 0) return target;
      const nxt = addMonths({ y: ymd.y, m: ymd.m, d: 1 }, 1);
      return monthlyDateInMonth(nxt.y, nxt.m, cadence.dayOfMonth);
    }
    if (cadence.kind === "yearly") {
      const target = yearlyDateInYear(ymd.y, cadence.month, cadence.day);
      if (cmpYMD(target, ymd) >= 0) return target;
      return yearlyDateInYear(ymd.y + 1, cadence.month, cadence.day);
    }
    return ymd;
  }

  function stepCadence(ymd, cadence) {
    if (cadence.kind === "daily") return addDays(ymd, 1);
    if (cadence.kind === "weekly") return addDays(ymd, 7);
    if (cadence.kind === "monthly") {
      const nxt = addMonths({ y: ymd.y, m: ymd.m, d: 1 }, 1);
      return monthlyDateInMonth(nxt.y, nxt.m, cadence.dayOfMonth);
    }
    if (cadence.kind === "yearly") {
      return yearlyDateInYear(ymd.y + 1, cadence.month, cadence.day);
    }
    return ymd;
  }

  function monthlyDateInMonth(y, m, dayOfMonth) {
    return { y, m, d: Math.min(dayOfMonth, lastDayOfMonth(y, m)) };
  }

  function yearlyDateInYear(y, month, day) {
    return { y, m: month, d: Math.min(day, lastDayOfMonth(y, month)) };
  }

  function applyEndChecks(rule) {
    if (rule.endDate && rule.lastGeneratedDate &&
        cmpYMD(parseYMD(rule.lastGeneratedDate), parseYMD(rule.endDate)) >= 0) {
      rule.paused = true;
    }
    if (rule.maxOccurrences != null && (rule.occurrenceCount || 0) >= rule.maxOccurrences) {
      rule.paused = true;
    }
  }

  function buildRecordFromRule(rule, dateStr) {
    // createdAt/updatedAt must be numeric (Date.now ms) to match the rest of
    // the app — the records list sort uses `b.createdAt - a.createdAt` as a
    // same-day tiebreaker, which silently NaN's out if one side is a string.
    const now = Date.now();
    const id = "rec_" + now.toString(36) + "_" + Math.random().toString(36).slice(2, 8);
    return {
      id,
      type: rule.type,
      category: rule.category,
      subcategory: rule.subcategory || "",
      date: dateStr,
      amount: Number(rule.amount) || 0,
      currency: rule.currency,
      notes: rule.notes || "",
      ruleId: rule.id,
      createdAt: now,
      updatedAt: now,
    };
  }

  // ---- Re-checks after an await (processRecurring / banner Confirm) ----
  // The rule as it was when drafts were built from it. Any change to the
  // stored rule meanwhile (an edit, a pause, a rename, a bookmark that moved)
  // makes the snapshot differ.
  function ruleSnapshot(rule) {
    return JSON.stringify(rule);
  }
  // A processRecurring draft may still be committed: its rule (re-found by id
  // in the freshly loaded store) exists, isn't paused, and hasn't changed at
  // all since the draft was built. Otherwise the draft is dropped; the next
  // run regenerates whatever is still due from the rule as it is now.
  function draftStillValid(freshRule, snapshot) {
    return draftDropReason(freshRule, snapshot) === null;
  }
  // Why such a draft is dropped: null (it isn't), "gone" (rule deleted),
  // "paused", or "changed" (edited, renamed, or its bookmark moved). Only
  // "changed" can leave records still due from the rule as it is now, so
  // processRecurring queues one fresh run for that case.
  function draftDropReason(freshRule, snapshot) {
    if (!freshRule) return "gone";
    if (freshRule.paused) return "paused";
    return ruleSnapshot(freshRule) === snapshot ? null : "changed";
  }
  // Position of the banner entry for (ruleId, dueDate) in the queue, -1 when
  // it has left the queue (confirmed, skipped, or a re-run no longer finds it
  // due).
  function pendingIndex(queue, ruleId, dueDate) {
    if (!Array.isArray(queue)) return -1;
    return queue.findIndex((x) => x && x.ruleId === ruleId && x.dueDate === dueDate);
  }
  // A banner entry may still be confirmed or skipped: its rule (re-found by
  // id) exists and the entry — same rule, same date — is still in the queue,
  // so nobody else has confirmed or skipped that occurrence meanwhile.
  // Queue membership, not the bookmark, decides: rows of one rule can be
  // confirmed out of order, so a later date may already be the bookmark.
  // A paused rule does NOT make a queued row stale: confirming the row due
  // on an end date first pauses the rule (applyEndChecks), and the earlier
  // rows must stay confirmable (a later re-run removes a paused rule's rows).
  function pendingStillDue(rule, entry, queue) {
    return !!rule && !!entry &&
      pendingIndex(queue, entry.ruleId, entry.dueDate) !== -1;
  }
  // Count one occurrence (`dateStr`) as generated or skipped. The bookmark
  // never moves backwards: confirming an earlier row after a later one must
  // not make the next run generate the later date again.
  function advanceRule(rule, dateStr) {
    if (!rule.lastGeneratedDate || dateStr > rule.lastGeneratedDate) rule.lastGeneratedDate = dateStr;
    rule.occurrenceCount = (rule.occurrenceCount || 0) + 1;
    applyEndChecks(rule);
  }
  // The fields a rule hands to its records. A record built before an await
  // still matches its rule when a fresh build of the same date would carry
  // the same values (an edit or a category rename meanwhile makes it stale).
  const RULE_RECORD_FIELDS = ["type", "category", "subcategory", "amount", "currency", "notes", "ruleId"];
  function recordMatchesRule(rec, rule) {
    if (!rec || !rule) return false;
    const fresh = buildRecordFromRule(rule, rec.date);
    return RULE_RECORD_FIELDS.every((k) => rec[k] === fresh[k]);
  }

  function unpauseRule(rule, todayStr) {
    rule.paused = false;
    if (rule.lastGeneratedDate) {
      rule.lastGeneratedDate = todayStr;
    } else {
      rule.startDate = todayStr;
    }
    rule.updatedAt = new Date().toISOString();
  }

  return {
    parseYMD, formatYMD, isLeap, lastDayOfMonth,
    addDays, addMonths, addYears, cmpYMD,
    computeOccurrences, applyEndChecks, buildRecordFromRule,
    unpauseRule,
    ruleSnapshot, draftStillValid, draftDropReason, pendingIndex, pendingStillDue,
    advanceRule, recordMatchesRule,
  };
});
