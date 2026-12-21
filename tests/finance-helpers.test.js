const { test, assert } = require("./_lib");
const H = require("../public/finance-helpers");

/* ============================================================ */
/* reconcileRenames                                              */
/* ============================================================ */

function settings(cats) {
  return { expense: cats.expense || [], investment: cats.investment || [] };
}

test("reconcileRenames: renames category on all matching records (by id)", () => {
  const oldS = settings({ expense: [{ id: "c1", name: "Food", subs: [] }] });
  const newS = settings({ expense: [{ id: "c1", name: "Food & Dining", subs: [] }] });
  const records = [
    { id: "r1", type: "expense", category: "Food", subcategory: "" },
    { id: "r2", type: "expense", category: "Food", subcategory: "Coffee" },
    { id: "r3", type: "investment", category: "Food", subcategory: "" }, // different type — untouched
  ];
  H.reconcileRenames(oldS, newS, records);
  assert.equal(records[0].category, "Food & Dining");
  assert.equal(records[1].category, "Food & Dining");
  assert.equal(records[2].category, "Food"); // investment row untouched
});

test("reconcileRenames: renames subcategory under the (already-renamed) category", () => {
  const oldS = settings({
    expense: [{ id: "c1", name: "Food", subs: [{ id: "s1", name: "Coffee" }] }],
  });
  const newS = settings({
    expense: [{ id: "c1", name: "Food & Dining", subs: [{ id: "s1", name: "Cafe" }] }],
  });
  const records = [
    { id: "r1", type: "expense", category: "Food", subcategory: "Coffee" },
    { id: "r2", type: "expense", category: "Food", subcategory: "Lunch" },
  ];
  H.reconcileRenames(oldS, newS, records);
  assert.equal(records[0].category, "Food & Dining");
  assert.equal(records[0].subcategory, "Cafe");
  assert.equal(records[1].category, "Food & Dining");
  assert.equal(records[1].subcategory, "Lunch"); // unmatched sub stays
});

test("reconcileRenames: no-op when names unchanged", () => {
  const oldS = settings({ expense: [{ id: "c1", name: "Food", subs: [] }] });
  const newS = settings({ expense: [{ id: "c1", name: "Food", subs: [] }] });
  const records = [{ id: "r1", type: "expense", category: "Food", subcategory: "" }];
  H.reconcileRenames(oldS, newS, records);
  assert.equal(records[0].category, "Food");
});

test("reconcileRenames: ignores new category that has no matching id in old", () => {
  const oldS = settings({ expense: [] });
  const newS = settings({ expense: [{ id: "c1", name: "Food", subs: [] }] });
  const records = [{ id: "r1", type: "expense", category: "WasFood", subcategory: "" }];
  H.reconcileRenames(oldS, newS, records);
  assert.equal(records[0].category, "WasFood"); // unchanged
});

test("reconcileRenames: returns silently when records is not an array", () => {
  const oldS = settings({ expense: [{ id: "c1", name: "A", subs: [] }] });
  const newS = settings({ expense: [{ id: "c1", name: "B", subs: [] }] });
  // Should not throw on null/undefined records.
  H.reconcileRenames(oldS, newS, null);
  H.reconcileRenames(oldS, newS, undefined);
});

test("reconcileRenames: handles both expense and investment in one pass", () => {
  const oldS = {
    expense: [{ id: "c1", name: "Food", subs: [] }],
    investment: [{ id: "i1", name: "Stocks", subs: [] }],
  };
  const newS = {
    expense: [{ id: "c1", name: "Dining", subs: [] }],
    investment: [{ id: "i1", name: "Equities", subs: [] }],
  };
  const records = [
    { type: "expense", category: "Food", subcategory: "" },
    { type: "investment", category: "Stocks", subcategory: "" },
  ];
  H.reconcileRenames(oldS, newS, records);
  assert.equal(records[0].category, "Dining");
  assert.equal(records[1].category, "Equities");
});

test("reconcileRenames: unchanged id-less categories never rename anything", () => {
  // Without the id guard both entries keyed as "undefined": new "Food" matched
  // old "Transport" and every Transport record became Food.
  const cats = () => [
    { name: "Food", subs: [] },
    { name: "Transport", subs: [] },
    { id: "", name: "Other", subs: [] },
    { id: null, name: "Bills", subs: [] },
  ];
  const oldS = settings({ expense: cats() });
  const newS = settings({ expense: cats() });
  const records = [
    { type: "expense", category: "Food", subcategory: "" },
    { type: "expense", category: "Transport", subcategory: "" },
    { type: "expense", category: "Other", subcategory: "" },
    { type: "expense", category: "Bills", subcategory: "" },
  ];
  H.reconcileRenames(oldS, newS, records);
  assert.deepEqual(records.map((r) => r.category), ["Food", "Transport", "Other", "Bills"]);
});

test("reconcileRenames: id-less categories never match even when reordered", () => {
  const oldS = settings({ expense: [{ name: "Food", subs: [] }, { name: "Transport", subs: [] }] });
  const newS = settings({ expense: [{ name: "Transport", subs: [] }, { name: "Food", subs: [] }] });
  const records = [
    { type: "expense", category: "Food", subcategory: "" },
    { type: "expense", category: "Transport", subcategory: "" },
  ];
  H.reconcileRenames(oldS, newS, records);
  assert.deepEqual(records.map((r) => r.category), ["Food", "Transport"]);
});

test("reconcileRenames: unchanged id-less subs never rename anything", () => {
  const subs = () => [{ name: "Coffee" }, { name: "Lunch" }, { id: "", name: "Snacks" }];
  const oldS = settings({ expense: [{ id: "c1", name: "Food", subs: subs() }] });
  const newS = settings({ expense: [{ id: "c1", name: "Food", subs: subs() }] });
  const records = [
    { type: "expense", category: "Food", subcategory: "Coffee" },
    { type: "expense", category: "Food", subcategory: "Lunch" },
    { type: "expense", category: "Food", subcategory: "Snacks" },
  ];
  H.reconcileRenames(oldS, newS, records);
  assert.deepEqual(records.map((r) => r.subcategory), ["Coffee", "Lunch", "Snacks"]);
});

test("reconcileRenames: mixed lists still rename the id'd categories and subs", () => {
  const oldS = settings({
    expense: [
      { id: "c1", name: "Food", subs: [{ id: "s1", name: "Coffee" }, { name: "Lunch" }, { name: "Dinner" }] },
      { name: "Transport", subs: [] },
      { name: "Other", subs: [] },
    ],
  });
  const newS = settings({
    expense: [
      { id: "c1", name: "Dining", subs: [{ id: "s1", name: "Cafe" }, { name: "Lunch" }, { name: "Dinner" }] },
      { name: "Transport", subs: [] },
      { name: "Other", subs: [] },
    ],
  });
  const records = [
    { type: "expense", category: "Food", subcategory: "Coffee" },
    { type: "expense", category: "Food", subcategory: "Lunch" },
    { type: "expense", category: "Food", subcategory: "Dinner" },
    { type: "expense", category: "Transport", subcategory: "" },
    { type: "expense", category: "Other", subcategory: "" },
  ];
  H.reconcileRenames(oldS, newS, records);
  assert.deepEqual(
    records.map((r) => r.category + "/" + r.subcategory),
    ["Dining/Cafe", "Dining/Lunch", "Dining/Dinner", "Transport/", "Other/"]
  );
});

test("reconcileRenames: rules (4th argument) follow category and sub renames, type-aware", () => {
  const oldS = {
    expense: [{ id: "c1", name: "Food", subs: [{ id: "s1", name: "Coffee" }] }],
    investment: [{ id: "i1", name: "Stocks", subs: [] }],
  };
  const newS = {
    expense: [{ id: "c1", name: "Dining", subs: [{ id: "s1", name: "Cafe" }] }],
    investment: [{ id: "i1", name: "Equities", subs: [] }],
  };
  const records = [{ type: "expense", category: "Food", subcategory: "Coffee" }];
  const rules = [
    { id: "rule_1", type: "expense", category: "Food", subcategory: "Coffee", amount: 5 },
    { id: "rule_2", type: "expense", category: "Food", subcategory: "", amount: 6 },
    { id: "rule_3", type: "investment", category: "Food", subcategory: "Coffee" }, // other type
    { id: "rule_4", type: "investment", category: "Stocks", subcategory: "" },
  ];
  H.reconcileRenames(oldS, newS, records, rules);
  assert.equal(records[0].category, "Dining");
  assert.equal(records[0].subcategory, "Cafe");
  assert.deepEqual(
    rules.map((r) => r.type + ":" + r.category + "/" + r.subcategory),
    ["expense:Dining/Cafe", "expense:Dining/", "investment:Food/Coffee", "investment:Equities/"]
  );
  assert.equal(rules[0].amount, 5); // nothing else touched
});

test("reconcileRenames: rules are renamed even when records is not an array", () => {
  const oldS = settings({ expense: [{ id: "c1", name: "A", subs: [] }] });
  const newS = settings({ expense: [{ id: "c1", name: "B", subs: [] }] });
  const rules = [{ type: "expense", category: "A", subcategory: "" }];
  H.reconcileRenames(oldS, newS, null, rules);
  assert.equal(rules[0].category, "B");
});

test("reconcileRenames: id-less categories/subs never rename rules", () => {
  const cats = () => [
    { name: "Food", subs: [{ name: "Coffee" }, { name: "Lunch" }] },
    { name: "Transport", subs: [] },
  ];
  const rules = [
    { type: "expense", category: "Transport", subcategory: "" },
    { type: "expense", category: "Food", subcategory: "Lunch" },
  ];
  H.reconcileRenames(settings({ expense: cats() }), settings({ expense: cats() }), [], rules);
  assert.deepEqual(
    rules.map((r) => r.category + "/" + r.subcategory),
    ["Transport/", "Food/Lunch"]
  );
});

/* ---- order-independent renames (v102 task 4) ---- */
const rc = (r) => r.category + "/" + r.subcategory;

test("reconcileRenames: swapping two sub names in one save keeps them apart", () => {
  const oldS = settings({ expense: [{ id: "c1", name: "Food", subs: [{ id: "s1", name: "X" }, { id: "s2", name: "Y" }] }] });
  const newS = settings({ expense: [{ id: "c1", name: "Food", subs: [{ id: "s1", name: "Y" }, { id: "s2", name: "X" }] }] });
  const records = [
    { type: "expense", category: "Food", subcategory: "X" },
    { type: "expense", category: "Food", subcategory: "Y" },
  ];
  const rules = [
    { type: "expense", category: "Food", subcategory: "X" },
    { type: "expense", category: "Food", subcategory: "Y" },
  ];
  H.reconcileRenames(oldS, newS, records, rules);
  assert.deepEqual(records.map(rc), ["Food/Y", "Food/X"]);
  assert.deepEqual(rules.map(rc), ["Food/Y", "Food/X"]);
});

test("reconcileRenames: swapping two main category names keeps them apart", () => {
  const oldS = settings({ expense: [{ id: "c1", name: "A", subs: [] }, { id: "c2", name: "B", subs: [] }] });
  const newS = settings({ expense: [{ id: "c1", name: "B", subs: [] }, { id: "c2", name: "A", subs: [] }] });
  const records = [
    { type: "expense", category: "A", subcategory: "" },
    { type: "expense", category: "B", subcategory: "" },
  ];
  const rules = [{ type: "expense", category: "B", subcategory: "" }];
  H.reconcileRenames(oldS, newS, records, rules);
  assert.deepEqual(records.map((r) => r.category), ["B", "A"]);
  assert.equal(rules[0].category, "A");
});

test("reconcileRenames: main chain A->B, B->C works in either list order", () => {
  [false, true].forEach((rev) => {
    let o = [{ id: "c1", name: "A", subs: [] }, { id: "c2", name: "B", subs: [] }];
    let n = [{ id: "c1", name: "B", subs: [] }, { id: "c2", name: "C", subs: [] }];
    if (rev) { o = o.slice().reverse(); n = n.slice().reverse(); }
    const records = [
      { type: "expense", category: "A", subcategory: "" },
      { type: "expense", category: "B", subcategory: "" },
    ];
    H.reconcileRenames(settings({ expense: o }), settings({ expense: n }), records);
    assert.deepEqual(records.map((r) => r.category), ["B", "C"]);
  });
});

test("reconcileRenames: sub chain X->Y, Y->Z works in either list order", () => {
  [false, true].forEach((rev) => {
    let o = [{ id: "s1", name: "X" }, { id: "s2", name: "Y" }];
    let n = [{ id: "s1", name: "Y" }, { id: "s2", name: "Z" }];
    if (rev) { o = o.slice().reverse(); n = n.slice().reverse(); }
    const records = [
      { type: "expense", category: "Food", subcategory: "X" },
      { type: "expense", category: "Food", subcategory: "Y" },
    ];
    H.reconcileRenames(
      settings({ expense: [{ id: "c1", name: "Food", subs: o }] }),
      settings({ expense: [{ id: "c1", name: "Food", subs: n }] }),
      records
    );
    assert.deepEqual(records.map((r) => r.subcategory), ["Y", "Z"]);
  });
});

test("reconcileRenames: matching ignores case and surrounding spaces", () => {
  const oldS = settings({ expense: [{ id: "c1", name: "Food", subs: [{ id: "s1", name: "Coffee" }] }] });
  const newS = settings({ expense: [{ id: "c1", name: "Dining", subs: [{ id: "s1", name: "Cafe" }] }] });
  const records = [
    { type: "expense", category: "food", subcategory: "COFFEE" },
    { type: "expense", category: " Food ", subcategory: " Coffee " },
  ];
  const rules = [{ type: "expense", category: "FOOD", subcategory: "coffee" }];
  H.reconcileRenames(oldS, newS, records, rules);
  assert.deepEqual(records.map(rc), ["Dining/Cafe", "Dining/Cafe"]);
  assert.equal(rc(rules[0]), "Dining/Cafe");
});

test("reconcileRenames: a main rename and a sub rename in one save both apply, swaps included", () => {
  const oldS = settings({ expense: [
    { id: "c1", name: "Food", subs: [{ id: "s1", name: "X" }, { id: "s2", name: "Y" }] },
    { id: "c2", name: "Fun", subs: [{ id: "s3", name: "X" }] },
  ] });
  const newS = settings({ expense: [
    { id: "c1", name: "Fun", subs: [{ id: "s1", name: "Y" }, { id: "s2", name: "X" }] },
    { id: "c2", name: "Food", subs: [{ id: "s3", name: "Z" }] },
  ] });
  const records = [
    { type: "expense", category: "Food", subcategory: "X" },
    { type: "expense", category: "Food", subcategory: "Y" },
    { type: "expense", category: "Fun", subcategory: "X" },
  ];
  H.reconcileRenames(oldS, newS, records);
  assert.deepEqual(records.map(rc), ["Fun/Y", "Fun/X", "Food/Z"]);
});

test("reconcileRenames: swaps in one type leave the other type untouched", () => {
  const oldS = { expense: [{ id: "c1", name: "A", subs: [] }, { id: "c2", name: "B", subs: [] }], investment: [] };
  const newS = { expense: [{ id: "c1", name: "B", subs: [] }, { id: "c2", name: "A", subs: [] }], investment: [] };
  const records = [
    { type: "investment", category: "A", subcategory: "" },
    { type: "investment", category: "B", subcategory: "" },
  ];
  H.reconcileRenames(oldS, newS, records);
  assert.deepEqual(records.map((r) => r.category), ["A", "B"]);
});


/* ============================================================ */
/* makeRateService — getRate + caching                          */
/* ============================================================ */

function mockStorage(initial) {
  let store = initial ? { ...initial } : {};
  return {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    _inspect: () => store,
  };
}
// Frankfurter-shaped response: { rates: { USD: 0.027 } }
function mockFetchOk(rate, to) {
  return async () => ({ ok: true, json: async () => ({ rates: { [to]: rate } }) });
}
function mockFetchFail() {
  return async () => ({ ok: false, json: async () => ({}) });
}
function mockFetchNetworkError() {
  return async () => { throw new Error("network down"); };
}
// currency-api-shaped response: { date, vnd: { thb: 0.00125 } }
function mockFetchCurrencyApi(from, to, rate) {
  return async () => ({
    ok: true,
    json: async () => ({ date: "2026-05-21", [from]: { [to]: rate } }),
  });
}
function fixedNow(yyyy_mm_dd) {
  const [y, m, d] = yyyy_mm_dd.split("-").map(Number);
  return () => new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}
const ECB = new Set(["THB","USD","EUR","GBP","JPY"]);
const isEcb = (c) => ECB.has(c);

test("getRate: same currency returns 1 without calling fetch", async () => {
  let calls = 0;
  const svc = H.makeRateService({
    fetch: async () => { calls++; return { ok: true, json: async () => ({}) }; },
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  assert.equal(await svc.getRate("THB", "THB", "2026-05-21"), 1);
  assert.equal(calls, 0);
});

test("getRate: ECB pair fetches the Frankfurter URL", async () => {
  let seenUrl = "";
  const svc = H.makeRateService({
    fetch: async (url) => { seenUrl = url; return { ok: true, json: async () => ({ rates: { USD: 0.027 } }) }; },
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  const r = await svc.getRate("THB", "USD", "2026-05-21");
  assert.equal(r, 0.027);
  assert.ok(seenUrl.startsWith("https://api.frankfurter.dev/"), "expected Frankfurter, got " + seenUrl);
});

test("getRate: non-ECB pair fetches currency-api with lowercase codes + @latest for today", async () => {
  let seenUrl = "";
  const svc = H.makeRateService({
    fetch: async (url) => { seenUrl = url; return { ok: true, json: async () => ({ date: "2026-05-21", vnd: { thb: 0.00125 } }) }; },
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  const r = await svc.getRate("VND", "THB", "2026-05-21");
  assert.equal(r, 0.00125);
  assert.ok(
    seenUrl === "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/vnd.json",
    "unexpected URL: " + seenUrl
  );
});

test("getRate: non-ECB pair with a PAST date uses the dated tag", async () => {
  let seenUrl = "";
  const svc = H.makeRateService({
    fetch: async (url) => { seenUrl = url; return { ok: true, json: async () => ({ date: "2026-05-01", vnd: { thb: 0.00120 } }) }; },
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  const r = await svc.getRate("VND", "THB", "2026-05-01");
  assert.equal(r, 0.0012);
  assert.ok(seenUrl.includes("currency-api@2026-05-01/"), "expected dated tag, got " + seenUrl);
});

test("getRate: currency-api falls back to the pages.dev mirror when jsDelivr fails", async () => {
  const seen = [];
  const svc = H.makeRateService({
    fetch: async (url) => {
      seen.push(url);
      if (url.includes("jsdelivr")) throw new Error("cdn down");
      return { ok: true, json: async () => ({ date: "2026-05-21", lak: { thb: 0.0015 } }) };
    },
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  const r = await svc.getRate("LAK", "THB", "2026-05-21");
  assert.equal(r, 0.0015);
  assert.equal(seen.length, 2);
  assert.ok(seen[1] === "https://latest.currency-api.pages.dev/v1/currencies/lak.json",
    "expected mirror, got " + seen[1]);
});

test("getRate: both currency-api hosts failing -> null", async () => {
  const svc = H.makeRateService({
    fetch: mockFetchNetworkError(),
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  assert.equal(await svc.getRate("VND", "THB", "2026-05-21"), null);
});

test("getRate: currency-api payload missing the target code -> null", async () => {
  const svc = H.makeRateService({
    fetch: async () => ({ ok: true, json: async () => ({ date: "2026-05-21", vnd: { usd: 0.00004 } }) }),
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  assert.equal(await svc.getRate("VND", "THB", "2026-05-21"), null);
});

test("getRate: mixed pair (one ECB, one not) uses currency-api, not Frankfurter", async () => {
  let seenUrl = "";
  const svc = H.makeRateService({
    fetch: async (url) => { seenUrl = url; return { ok: true, json: async () => ({ date: "2026-05-21", twd: { thb: 1.04 } }) }; },
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  const r = await svc.getRate("TWD", "THB", "2026-05-21"); // THB is ECB, TWD is not
  assert.equal(r, 1.04);
  assert.ok(seenUrl.includes("currency-api"), "expected currency-api, got " + seenUrl);
});

test("getRate: second call for same date+pair hits cache, not network", async () => {
  let calls = 0;
  const svc = H.makeRateService({
    fetch: async () => { calls++; return { ok: true, json: async () => ({ rates: { USD: 0.027 } }) }; },
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  await svc.getRate("THB", "USD", "2026-05-21");
  await svc.getRate("THB", "USD", "2026-05-21");
  await svc.getRate("THB", "USD", "2026-05-21");
  assert.equal(calls, 1);
});

test("getRate: cache persists into storage", async () => {
  const storage = mockStorage();
  const svc = H.makeRateService({
    fetch: mockFetchOk(0.5, "EUR"),
    storage, isEcb, now: fixedNow("2026-05-21"),
  });
  await svc.getRate("GBP", "EUR", "2026-05-21");
  const persisted = JSON.parse(storage._inspect().fin_rates);
  assert.equal(persisted["2026-05-21:GBP:EUR"], 0.5);
});

test("getRate: rehydrates cache from storage on construction", async () => {
  const storage = mockStorage({
    fin_rates: JSON.stringify({ "2026-05-21:THB:USD": 0.027 }),
  });
  let calls = 0;
  const svc = H.makeRateService({
    fetch: async () => { calls++; return { ok: true, json: async () => ({}) }; },
    storage, isEcb, now: fixedNow("2026-05-21"),
  });
  const r = await svc.getRate("THB", "USD", "2026-05-21");
  assert.equal(r, 0.027);
  assert.equal(calls, 0); // pure cache hit
});

test("getRate: future date clamps to today", async () => {
  let seenUrl = "";
  const svc = H.makeRateService({
    fetch: async (url) => { seenUrl = url; return { ok: true, json: async () => ({ rates: { USD: 0.027 } }) }; },
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  await svc.getRate("THB", "USD", "2099-01-01"); // future
  assert.ok(seenUrl.includes("/2026-05-21"), "future date should be clamped to today; got " + seenUrl);
});

test("getRate: returns null on HTTP non-200 (ECB pair)", async () => {
  const svc = H.makeRateService({
    fetch: mockFetchFail(),
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  assert.equal(await svc.getRate("THB", "USD", "2026-05-21"), null);
});

test("getRate: returns null on network error (ECB pair)", async () => {
  const svc = H.makeRateService({
    fetch: mockFetchNetworkError(),
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  assert.equal(await svc.getRate("THB", "USD", "2026-05-21"), null);
});

test("getRate: failed fetch does NOT poison cache", async () => {
  let attempt = 0;
  const svc = H.makeRateService({
    fetch: async () => {
      attempt++;
      if (attempt === 1) return { ok: false, json: async () => ({}) };
      return { ok: true, json: async () => ({ rates: { USD: 0.027 } }) };
    },
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  const first = await svc.getRate("THB", "USD", "2026-05-21");
  assert.equal(first, null);
  const second = await svc.getRate("THB", "USD", "2026-05-21");
  assert.equal(second, 0.027);
});


/* ============================================================ */
/* attachConversion                                              */
/* ============================================================ */

test("attachConversion: same-currency record gets no FX fields", async () => {
  const svc = H.makeRateService({
    fetch: mockFetchOk(0.027, "USD"),
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  const r = { amount: 100, currency: "THB", date: "2026-05-21" };
  await svc.attachConversion(r, null, "THB");
  assert.equal(r.convertedAmount, undefined);
  assert.equal(r.rate, undefined);
  assert.equal(r.rateUnavailable, undefined);
});

test("attachConversion: ECB pair fills converted fields", async () => {
  const svc = H.makeRateService({
    fetch: mockFetchOk(0.027, "USD"),
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  const r = { amount: 1000, currency: "THB", date: "2026-05-21" };
  await svc.attachConversion(r, null, "USD");
  assert.equal(r.convertedCurrency, "USD");
  assert.equal(r.convertedAmount, 27);
  assert.equal(r.rate, 0.027);
  assert.equal(r.rateDate, "2026-05-21");
  assert.equal(r.rateUnavailable, undefined);
  assert.equal(r.manualRate, undefined);
  assert.equal(r.fxMarkupPct, undefined);
});

test("attachConversion: non-ECB currency converts via currency-api", async () => {
  const svc = H.makeRateService({
    fetch: mockFetchCurrencyApi("vnd", "thb", 0.00125),
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  const r = { amount: 800000, currency: "VND", date: "2026-05-21" };
  await svc.attachConversion(r, null, "THB");
  assert.equal(r.convertedCurrency, "THB");
  assert.equal(r.convertedAmount, 1000); // 800000 * 0.00125
  assert.equal(r.rate, 0.00125);
});

test("attachConversion: rounds converted amount to 2 decimals", async () => {
  const svc = H.makeRateService({
    fetch: mockFetchOk(0.0271234, "USD"),
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  const r = { amount: 1234.56, currency: "THB", date: "2026-05-21" };
  await svc.attachConversion(r, null, "USD");
  assert.equal(r.convertedAmount, 33.49);
});

test("attachConversion: FX unreachable -> rateUnavailable", async () => {
  const svc = H.makeRateService({
    fetch: mockFetchNetworkError(),
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  const r = { amount: 1000, currency: "THB", date: "2026-05-21" };
  await svc.attachConversion(r, null, "USD");
  assert.equal(r.rateUnavailable, true);
  assert.equal(r.convertedAmount, undefined);
});

test("attachConversion: manual rate wins, skips fetch, never gets markup", async () => {
  let calls = 0;
  const svc = H.makeRateService({
    fetch: async () => { calls++; return { ok: true, json: async () => ({ rates: { USD: 999 } }) }; },
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  const r = { amount: 100, currency: "ABC", date: "2026-05-21" };
  await svc.attachConversion(r, 0.5, "USD", 2.5); // markup present but must be ignored
  assert.equal(calls, 0);
  assert.equal(r.convertedAmount, 50);
  assert.equal(r.rate, 0.5);
  assert.equal(r.convertedCurrency, "USD");
  assert.equal(r.manualRate, true);
  assert.equal(r.fxMarkupPct, undefined);
  assert.equal(r.rateUnavailable, undefined);
});

test("attachConversion: markup applied on top of fetched rate", async () => {
  const svc = H.makeRateService({
    fetch: mockFetchOk(0.027, "USD"),
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  const r = { amount: 1000, currency: "THB", date: "2026-05-21" };
  await svc.attachConversion(r, null, "USD", 2.5);
  // effective = 0.027 * 1.025 = 0.027675 -> 1000 * 0.027675 = 27.675 -> 27.68
  assert.equal(r.rate, 0.027675);
  assert.equal(r.convertedAmount, 27.68);
  assert.equal(r.fxMarkupPct, 2.5);
});

test("attachConversion: markup 0 / undefined adds no fxMarkupPct field", async () => {
  const svc = H.makeRateService({
    fetch: mockFetchOk(0.027, "USD"),
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  const a = { amount: 100, currency: "THB", date: "2026-05-21" };
  await svc.attachConversion(a, null, "USD", 0);
  assert.equal(a.fxMarkupPct, undefined);
  assert.equal(a.rate, 0.027);
  const b = { amount: 100, currency: "THB", date: "2026-05-21" };
  await svc.attachConversion(b, null, "USD");
  assert.equal(b.fxMarkupPct, undefined);
});

test("attachConversion: cache stores the BASE rate, markup applied per-attach", async () => {
  let calls = 0;
  const svc = H.makeRateService({
    fetch: async () => { calls++; return { ok: true, json: async () => ({ rates: { USD: 0.027 } }) }; },
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  const a = { amount: 1000, currency: "THB", date: "2026-05-21" };
  await svc.attachConversion(a, null, "USD", 2.5);
  const b = { amount: 1000, currency: "THB", date: "2026-05-21" };
  await svc.attachConversion(b, null, "USD", 0);
  assert.equal(calls, 1);            // one fetch, cached base reused
  assert.equal(a.rate, 0.027675);    // with markup
  assert.equal(b.rate, 0.027);       // without
});

test("attachConversion: clears any prior FX fields (incl. fxMarkupPct) before re-attaching", async () => {
  const svc = H.makeRateService({
    fetch: mockFetchOk(0.027, "USD"),
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  const r = {
    amount: 1000, currency: "THB", date: "2026-05-21",
    convertedAmount: 999, convertedCurrency: "EUR", rate: 9.99,
    rateDate: "2020-01-01", rateUnavailable: true, manualRate: true,
    fxMarkupPct: 9,
  };
  await svc.attachConversion(r, null, "USD");
  assert.equal(r.convertedAmount, 27);
  assert.equal(r.convertedCurrency, "USD");
  assert.equal(r.rate, 0.027);
  assert.equal(r.rateUnavailable, undefined);
  assert.equal(r.manualRate, undefined);
  assert.equal(r.fxMarkupPct, undefined);
});

test("attachConversion: missing date falls back to 'today' from injected clock", async () => {
  let seenUrl = "";
  const svc = H.makeRateService({
    fetch: async (url) => { seenUrl = url; return { ok: true, json: async () => ({ rates: { USD: 0.027 } }) }; },
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"),
  });
  const r = { amount: 100, currency: "THB" /* no date */ };
  await svc.attachConversion(r, null, "USD");
  assert.ok(seenUrl.includes("/2026-05-21"), "should request today; got " + seenUrl);
  assert.equal(r.rateDate, "2026-05-21");
});


/* ============================================================ */
/* FX timeout (withTimeout + makeRateService timeoutMs)          */
/* ============================================================ */

// A fetch that never answers on its own: it settles only when its signal
// aborts (rejecting like a real aborted fetch). `seen` records each call.
function hangingFetch(seen) {
  return (url, opts) => {
    const signal = opts && opts.signal;
    seen.push({ url, signal });
    return new Promise((_, reject) => {
      if (signal) signal.addEventListener("abort", () => {
        const e = new Error("aborted"); e.name = "AbortError"; reject(e);
      });
    });
  };
}

test("FX_TIMEOUT_MS is 8 seconds", () => {
  assert.equal(H.FX_TIMEOUT_MS, 8000);
});

test("FX timeout: a stalled Frankfurter request -> getRate null, attachConversion marks rateUnavailable", async () => {
  const seen = [];
  const svc = H.makeRateService({
    fetch: hangingFetch(seen), storage: mockStorage(), isEcb,
    now: fixedNow("2026-05-21"), timeoutMs: 20,
  });
  const t0 = Date.now();
  assert.equal(await svc.getRate("THB", "USD", "2026-05-21"), null);
  const r = { amount: 100, currency: "THB", date: "2026-05-21" };
  await svc.attachConversion(r, null, "USD");
  assert.equal(r.rateUnavailable, true);
  assert.equal(r.convertedAmount, undefined);
  assert.ok(Date.now() - t0 < 2000, "should give up quickly");
  assert.ok(seen[0].signal, "fetch receives a signal");
  // AbortSignal.timeout runs its own timer: give it a moment to fire.
  await new Promise((res) => setTimeout(res, 40));
  assert.equal(seen[0].signal.aborted, true, "the stalled request is aborted");
  assert.deepEqual(svc._getCache(), {}, "a timeout caches nothing");
});

test("FX timeout: currency-api primary stalls -> the mirror is tried and its rate used", async () => {
  const seen = [];
  const hang = hangingFetch(seen);
  const svc = H.makeRateService({
    fetch: (url, opts) => url.includes("jsdelivr")
      ? hang(url, opts)
      : Promise.resolve({ ok: true, json: async () => ({ lak: { thb: 0.0015 } }) }),
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"), timeoutMs: 20,
  });
  assert.equal(await svc.getRate("LAK", "THB", "2026-05-21"), 0.0015);
  assert.equal(seen.length, 1);
});

test("FX timeout: a stalled answer body (json never resolves) also times out", async () => {
  const svc = H.makeRateService({
    fetch: async () => ({ ok: true, json: () => new Promise(() => {}) }),
    storage: mockStorage(), isEcb, now: fixedNow("2026-05-21"), timeoutMs: 20,
  });
  assert.equal(await svc.getRate("THB", "USD", "2026-05-21"), null);
});

test("FX timeout: older Safari (no AbortSignal.timeout) uses an AbortController + setTimeout", async () => {
  const seen = [];
  const svc = H.makeRateService({
    fetch: hangingFetch(seen), storage: mockStorage(), isEcb,
    now: fixedNow("2026-05-21"), timeoutMs: 20,
    AbortSignal: {}, // the old Safari shape: no .timeout
  });
  assert.equal(await svc.getRate("THB", "USD", "2026-05-21"), null);
  assert.ok(seen[0].signal, "a controller's signal is passed");
  assert.equal(seen[0].signal.aborted, true, "the timer aborted the controller");
});

test("FX timeout: no AbortController at all -> the timer alone bounds the wait", async () => {
  const seen = [];
  const svc = H.makeRateService({
    fetch: hangingFetch(seen), storage: mockStorage(), isEcb,
    now: fixedNow("2026-05-21"), timeoutMs: 20,
    AbortSignal: null, AbortController: null,
  });
  assert.equal(await svc.getRate("THB", "USD", "2026-05-21"), null);
  assert.equal(seen[0].signal, undefined);
});

test("withTimeout: settles with work's value and clears its timer", async () => {
  const cleared = [];
  const env = {
    setTimeout: (fn, ms) => { assert.equal(ms, 50); return "t1"; },
    clearTimeout: (t) => cleared.push(t),
    AbortSignal: null, AbortController: null,
  };
  assert.equal(await H.withTimeout(async () => 42, 50, env), 42);
  assert.deepEqual(cleared, ["t1"]);
});

test("withTimeout: passes work's rejection on unchanged", async () => {
  const env = { setTimeout: () => 0, clearTimeout: () => {}, AbortSignal: null, AbortController: null };
  await assert.rejects(H.withTimeout(async () => { throw new Error("net down"); }, 50, env), /net down/);
});

test("withTimeout: fires -> TimeoutError, even when work ignores the signal", async () => {
  let fire;
  const env = {
    setTimeout: (fn) => { fire = fn; return 1; }, clearTimeout: () => {},
    AbortSignal: null, AbortController: null,
  };
  const p = H.withTimeout(() => new Promise(() => {}), 8000, env);
  fire();
  await assert.rejects(p, (e) => e.name === "TimeoutError");
});

test("withTimeout: prefers AbortSignal.timeout(ms) when the browser has it", async () => {
  const asked = [];
  const sig = { aborted: false };
  const env = {
    setTimeout: () => 0, clearTimeout: () => {},
    AbortSignal: { timeout: (ms) => { asked.push(ms); return sig; } },
    AbortController: function () { throw new Error("should not be used"); },
  };
  let got;
  await H.withTimeout(async (s) => { got = s; }, 8000, env);
  assert.deepEqual(asked, [8000]);
  assert.equal(got, sig);
});


/* ============================================================ */
/* amountInDefault                                               */
/* ============================================================ */

test("amountInDefault: item's own currency matches default -> Number(amount)", () => {
  assert.equal(H.amountInDefault({ amount: "100", currency: "USD" }, "USD"), 100);
});
test("amountInDefault: converted to default -> Number(convertedAmount)", () => {
  const item = { amount: 1000, currency: "THB", convertedCurrency: "USD", convertedAmount: "27" };
  assert.equal(H.amountInDefault(item, "USD"), 27);
});
test("amountInDefault: converted to a DIFFERENT (stale) currency -> null", () => {
  const item = { amount: 1000, currency: "THB", convertedCurrency: "EUR", convertedAmount: 25 };
  assert.equal(H.amountInDefault(item, "USD"), null);
});
test("amountInDefault: rateUnavailable (no convertedAmount at all) -> null", () => {
  const item = { amount: 1000, currency: "THB", rateUnavailable: true };
  assert.equal(H.amountInDefault(item, "USD"), null);
});
test("amountInDefault: convertedAmount is null even though convertedCurrency matches -> null", () => {
  const item = { amount: 1000, currency: "THB", convertedCurrency: "USD", convertedAmount: null };
  assert.equal(H.amountInDefault(item, "USD"), null);
});
test("amountInDefault: null/non-object item -> null", () => {
  assert.equal(H.amountInDefault(null, "USD"), null);
  assert.equal(H.amountInDefault(undefined, "USD"), null);
  assert.equal(H.amountInDefault("x", "USD"), null);
});


/* ============================================================ */
/* countNotCounted                                               */
/* ============================================================ */

test("countNotCounted: counts only the not-counted items", () => {
  const items = [
    { amount: 100, currency: "USD" },                                              // counted
    { amount: 1000, currency: "THB", convertedCurrency: "USD", convertedAmount: 27 }, // counted
    { amount: 1000, currency: "THB", convertedCurrency: "EUR", convertedAmount: 25 }, // not counted (stale)
    { amount: 500, currency: "THB", rateUnavailable: true },                        // not counted
  ];
  assert.equal(H.countNotCounted(items, "USD"), 2);
});
test("countNotCounted: empty array -> 0", () => {
  assert.equal(H.countNotCounted([], "USD"), 0);
});
test("countNotCounted: non-array -> 0", () => {
  assert.equal(H.countNotCounted(null, "USD"), 0);
  assert.equal(H.countNotCounted(undefined, "USD"), 0);
});


/* ============================================================ */
/* applyMarkup                                                   */
/* ============================================================ */

test("applyMarkup: pct <= 0 returns base unchanged", () => {
  assert.equal(H.applyMarkup(0.027, 0), 0.027);
  assert.equal(H.applyMarkup(0.027, -5), 0.027);
});
test("applyMarkup: pct > 0 applies markup and strips binary-float noise", () => {
  assert.equal(H.applyMarkup(0.027, 2.5), 0.027675);
});


/* ============================================================ */
/* clearConversionFields                                         */
/* ============================================================ */

test("clearConversionFields: deletes all FX fields", () => {
  const item = {
    amount: 100, currency: "THB",
    convertedAmount: 3, convertedCurrency: "USD", rate: 0.03,
    rateDate: "2026-01-01", rateUnavailable: true, manualRate: true, fxMarkupPct: 5,
  };
  H.clearConversionFields(item);
  assert.equal(item.convertedAmount, undefined);
  assert.equal(item.convertedCurrency, undefined);
  assert.equal(item.rate, undefined);
  assert.equal(item.rateDate, undefined);
  assert.equal(item.rateUnavailable, undefined);
  assert.equal(item.manualRate, undefined);
  assert.equal(item.fxMarkupPct, undefined);
  // untouched fields survive
  assert.equal(item.amount, 100);
  assert.equal(item.currency, "THB");
});
test("clearConversionFields: no-op (no throw) when fields are already absent", () => {
  const item = { amount: 1, currency: "USD" };
  H.clearConversionFields(item);
  assert.equal(item.amount, 1);
});


/* ============================================================ */
/* planReconversion                                              */
/* ============================================================ */

function fakeGetRate(map, calls) {
  return async (from, to, date) => {
    if (calls) calls.push({ from, to, date });
    const key = `${date}:${from}:${to}`;
    if (map[key] === undefined) throw new Error("no rate configured for " + key);
    return map[key];
  };
}

test("planReconversion: ignores items already counted (in-default) and only touches not-counted", async () => {
  const items = [
    { id: 1, amount: 100, currency: "USD" }, // counted -> ignored
    { id: 2, amount: 1000, currency: "THB", date: "2026-05-01" }, // not counted
  ];
  const getRate = fakeGetRate({ "2026-05-01:THB:USD": 0.03 });
  const res = await H.planReconversion(items, "USD", { getRate, today: "2026-05-21" });
  assert.equal(res.ok, true);
  assert.equal(res.updates.length, 1);
  assert.equal(res.updates[0].item, items[1]); // original reference
  assert.equal(res.updates[0].fields.convertedAmount, 30);
  assert.equal(res.updates[0].fields.convertedCurrency, "USD");
  assert.equal(res.updates[0].fields.rate, 0.03);
  assert.equal(res.updates[0].fields.rateDate, "2026-05-01");
  assert.equal(res.updates[0].fields.fxMarkupPct, undefined);
});

test("planReconversion: a rateUnavailable (failed foreign) item uses opts.markupPct", async () => {
  const items = [{ id: 1, amount: 1000, currency: "THB", date: "2026-05-01", rateUnavailable: true }];
  const getRate = fakeGetRate({ "2026-05-01:THB:USD": 0.03 });
  const res = await H.planReconversion(items, "USD", { getRate, markupPct: 2.5, today: "2026-05-21" });
  assert.equal(res.ok, true);
  // effective = 0.03 * 1.025 = 0.03075 -> 1000 * 0.03075 = 30.75
  assert.equal(res.updates[0].fields.rate, 0.03075);
  assert.equal(res.updates[0].fields.convertedAmount, 30.75);
  assert.equal(res.updates[0].fields.fxMarkupPct, 2.5);
  assert.equal(res.updates[0].fields.rateUnavailable, undefined);
});

test("planReconversion: an item that was in the old default (never converted) gets NO markup", async () => {
  const items = [{ id: 1, amount: 1000, currency: "THB", date: "2026-05-01" }];
  const getRate = fakeGetRate({ "2026-05-01:THB:USD": 0.03 });
  const res = await H.planReconversion(items, "USD", { getRate, markupPct: 2.5, today: "2026-05-21" });
  assert.equal(res.ok, true);
  assert.equal(res.updates[0].fields.rate, 0.03);
  assert.equal(res.updates[0].fields.convertedAmount, 30);
  assert.equal(res.updates[0].fields.fxMarkupPct, undefined);
});

test("reconversionMarkupPct: own pct if converted before, setting only for rateUnavailable, else 0", () => {
  assert.equal(H.reconversionMarkupPct({ convertedAmount: 5, fxMarkupPct: 4 }, 9), 4);
  assert.equal(H.reconversionMarkupPct({ convertedAmount: 5 }, 9), 0);
  assert.equal(H.reconversionMarkupPct({ rateUnavailable: true }, 9), 9);
  assert.equal(H.reconversionMarkupPct({ rateUnavailable: true }, undefined), 0);
  assert.equal(H.reconversionMarkupPct({ amount: 1, currency: "THB" }, 9), 0);
  assert.equal(H.reconversionMarkupPct(null, 9), 0);
});

test("planReconversion: previously-converted (stale) item keeps its OWN stored fxMarkupPct, ignoring opts.markupPct", async () => {
  const items = [{
    id: 1, amount: 1000, currency: "THB", date: "2026-05-01",
    convertedCurrency: "EUR", convertedAmount: 25, fxMarkupPct: 4,
  }];
  const getRate = fakeGetRate({ "2026-05-01:THB:USD": 0.03 });
  const res = await H.planReconversion(items, "USD", { getRate, markupPct: 99, today: "2026-05-21" });
  assert.equal(res.ok, true);
  // effective = 0.03 * 1.04 = 0.0312 -> 1000 * 0.0312 = 31.2
  assert.equal(res.updates[0].fields.rate, 0.0312);
  assert.equal(res.updates[0].fields.convertedAmount, 31.2);
  assert.equal(res.updates[0].fields.fxMarkupPct, 4);
});

test("planReconversion: previously-converted item with no markup on record -> pct 0, no fxMarkupPct field", async () => {
  const items = [{
    id: 1, amount: 1000, currency: "THB", date: "2026-05-01",
    convertedCurrency: "EUR", convertedAmount: 25,
  }];
  const getRate = fakeGetRate({ "2026-05-01:THB:USD": 0.03 });
  const res = await H.planReconversion(items, "USD", { getRate, markupPct: 99, today: "2026-05-21" });
  assert.equal(res.ok, true);
  assert.equal(res.updates[0].fields.rate, 0.03);
  assert.equal(res.updates[0].fields.fxMarkupPct, undefined);
});

test("planReconversion: legacy manual-rate chain converts convertedAmount via convertedCurrency->def rate", async () => {
  const items = [{
    id: 1, amount: 100, currency: "ABC", date: "2026-05-01",
    manualRate: true, convertedCurrency: "EUR", convertedAmount: 50,
  }];
  const calls = [];
  const getRate = fakeGetRate({ "2026-05-01:EUR:USD": 1.1 }, calls);
  const res = await H.planReconversion(items, "USD", { getRate, today: "2026-05-21" });
  assert.equal(res.ok, true);
  const f = res.updates[0].fields;
  assert.equal(f.convertedCurrency, "USD");
  assert.equal(f.convertedAmount, 55); // 50 * 1.1
  assert.equal(f.rate, 0.55); // 55 / 100, to 10 sig figs
  assert.equal(f.manualRate, true);
  assert.equal(f.fxMarkupPct, undefined);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].from, "EUR");
  assert.equal(calls[0].to, "USD");
});

test("planReconversion: rateDate clamps a future/missing item.date to today", async () => {
  const items = [
    { id: 1, amount: 100, currency: "THB", date: "2099-01-01" }, // future
    { id: 2, amount: 100, currency: "THB" }, // missing
  ];
  const getRate = fakeGetRate({
    "2099-01-01:THB:USD": 0.03, // service call itself uses raw item.date per spec
    "undefined:THB:USD": 0.03,
  });
  const res = await H.planReconversion(items, "USD", { getRate, today: "2026-05-21" });
  assert.equal(res.ok, true);
  assert.equal(res.updates[0].fields.rateDate, "2026-05-21");
  assert.equal(res.updates[1].fields.rateDate, "2026-05-21");
});

test("planReconversion: a null rate from getRate is a failure for that item", async () => {
  const items = [
    { id: 1, amount: 100, currency: "THB", date: "2026-05-01" },
    { id: 2, amount: 100, currency: "VND", date: "2026-05-01" },
  ];
  const getRate = async (from, to, date) => (from === "THB" ? 0.03 : null);
  const res = await H.planReconversion(items, "USD", { getRate, today: "2026-05-21" });
  assert.equal(res.ok, false);
  assert.equal(res.failed, 1);
  assert.equal(res.total, 2);
  assert.deepEqual(res.failedItems, [items[1]]);
  assert.equal(res.failedItems[0], items[1]); // original reference
});

test("planReconversion: a thrown getRate is a failure for that item", async () => {
  const items = [{ id: 1, amount: 100, currency: "THB", date: "2026-05-01" }];
  const getRate = async () => { throw new Error("network down"); };
  const res = await H.planReconversion(items, "USD", { getRate, today: "2026-05-21" });
  assert.equal(res.ok, false);
  assert.equal(res.failed, 1);
  assert.equal(res.total, 1);
});

test("planReconversion: any failure leaves the input items completely untouched", async () => {
  const items = [
    { id: 1, amount: 100, currency: "THB", date: "2026-05-01" },
    { id: 2, amount: 100, currency: "VND", date: "2026-05-01" },
  ];
  const snapshot = JSON.parse(JSON.stringify(items));
  const getRate = async (from) => (from === "THB" ? 0.03 : null);
  const res = await H.planReconversion(items, "USD", { getRate, today: "2026-05-21" });
  assert.equal(res.ok, false);
  assert.deepEqual(items, snapshot);
});

test("planReconversion: a non-finite rate is also treated as a failure", async () => {
  const items = [{ id: 1, amount: 100, currency: "THB", date: "2026-05-01" }];
  const getRate = async () => Infinity;
  const res = await H.planReconversion(items, "USD", { getRate, today: "2026-05-21" });
  assert.equal(res.ok, false);
  assert.equal(res.failed, 1);
});

test("planReconversion: honours the concurrency cap (default and explicit)", async () => {
  let inFlight = 0, maxInFlight = 0;
  // Distinct dates, so de-duplication does not collapse the calls.
  const items = Array.from({ length: 10 }, (_, i) => ({
    id: i, amount: 100, currency: "THB", date: "2026-05-" + String(i + 1).padStart(2, "0"),
  }));
  const getRate = async () => {
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((r) => setTimeout(r, 5));
    inFlight--;
    return 0.03;
  };
  const res = await H.planReconversion(items, "USD", { getRate, today: "2026-05-21", concurrency: 3 });
  assert.equal(res.ok, true);
  assert.ok(maxInFlight <= 3, "expected max 3 in flight, got " + maxInFlight);
  assert.equal(res.updates.length, 10);
});

test("planReconversion: default concurrency is 6 when not specified", async () => {
  let inFlight = 0, maxInFlight = 0;
  const items = Array.from({ length: 20 }, (_, i) => ({
    id: i, amount: 100, currency: "THB", date: "2026-05-" + String(i + 1).padStart(2, "0"),
  }));
  const getRate = async () => {
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((r) => setTimeout(r, 5));
    inFlight--;
    return 0.03;
  };
  const res = await H.planReconversion(items, "USD", { getRate, today: "2026-05-21" });
  assert.equal(res.ok, true);
  assert.ok(maxInFlight <= 6, "expected max 6 in flight, got " + maxInFlight);
});

test("planReconversion: calls onProgress(done, total) after each item", async () => {
  const items = [
    { id: 1, amount: 100, currency: "THB", date: "2026-05-01" },
    { id: 2, amount: 100, currency: "VND", date: "2026-05-01" },
    { id: 3, amount: 100, currency: "LAK", date: "2026-05-01" },
  ];
  const getRate = async () => 0.03;
  const progress = [];
  const res = await H.planReconversion(items, "USD", {
    getRate, today: "2026-05-21",
    onProgress: (done, total) => progress.push([done, total]),
  });
  assert.equal(res.ok, true);
  assert.equal(progress.length, 3);
  progress.forEach(([, total]) => assert.equal(total, 3));
  assert.deepEqual(progress.map((p) => p[0]).sort((a, b) => a - b), [1, 2, 3]);
});

test("planReconversion: empty considered set -> ok:true, no updates, no calls", async () => {
  const items = [{ id: 1, amount: 100, currency: "USD" }];
  let called = false;
  const getRate = async () => { called = true; return 1; };
  const res = await H.planReconversion(items, "USD", { getRate, today: "2026-05-21" });
  assert.equal(res.ok, true);
  assert.deepEqual(res.updates, []);
  assert.equal(called, false);
});

test("planReconversion: non-array items -> ok:true with no updates", async () => {
  const getRate = async () => 1;
  const res = await H.planReconversion(null, "USD", { getRate, today: "2026-05-21" });
  assert.equal(res.ok, true);
  assert.deepEqual(res.updates, []);
});

test("planReconversion: requests each distinct date:from:to once (shared in-flight promise)", async () => {
  const items = [
    { id: 1, amount: 100, currency: "THB", date: "2026-05-01" },
    { id: 2, amount: 200, currency: "THB", date: "2026-05-01" },
    { id: 3, amount: 300, currency: "THB", date: "2026-05-01" },
    { id: 4, amount: 400, currency: "THB", date: "2026-05-02" },
  ];
  const calls = [];
  const getRate = async (from, to, date) => {
    calls.push(date + ":" + from + ":" + to);
    await new Promise((r) => setTimeout(r, 5));
    return 0.03;
  };
  const res = await H.planReconversion(items, "USD", { getRate, today: "2026-05-21" });
  assert.equal(res.ok, true);
  assert.deepEqual(calls.sort(), ["2026-05-01:THB:USD", "2026-05-02:THB:USD"]);
  assert.deepEqual(res.updates.map((u) => u.fields.convertedAmount), [3, 6, 9, 12]);
});

test("dedupeGetRate: one call per key, shared failures, idempotent wrapping", async () => {
  let n = 0;
  const base = async (from) => { n++; if (from === "BAD") throw new Error("x"); return 2; };
  const g = H.dedupeGetRate(base);
  assert.equal(H.dedupeGetRate(g), g);
  const [a, b] = await Promise.all([g("THB", "USD", "d"), g("THB", "USD", "d")]);
  assert.equal(a, 2);
  assert.equal(b, 2);
  assert.equal(n, 1);
  await assert.rejects(g("BAD", "USD", "d"));
  await assert.rejects(g("BAD", "USD", "d"));
  assert.equal(n, 2);
});

test("mapLimit: input-order results, concurrency honoured, empty list ok", async () => {
  let inFlight = 0, maxInFlight = 0;
  const out = await H.mapLimit([5, 1, 3, 2], 2, async (x, i) => {
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((r) => setTimeout(r, x));
    inFlight--;
    return x * 10 + i;
  });
  assert.deepEqual(out, [50, 11, 32, 23]);
  assert.ok(maxInFlight <= 2);
  assert.deepEqual(await H.mapLimit([], 6, async () => 1), []);
});


/* ============================================================ */
/* currencyChoices                                               */
/* ============================================================ */

test("currencyChoices: a removed currency is appended so the item can keep it", () => {
  assert.deepEqual(H.currencyChoices(["THB", "USD"], "JPY"), ["THB", "USD", "JPY"]);
});
test("currencyChoices: a listed currency changes nothing and the input is not mutated", () => {
  const list = ["THB", "USD"];
  const out = H.currencyChoices(list, "USD");
  assert.deepEqual(out, ["THB", "USD"]);
  assert.ok(out !== list);
  assert.deepEqual(list, ["THB", "USD"]);
});
test("currencyChoices: blank or missing current is ignored", () => {
  assert.deepEqual(H.currencyChoices(["THB"], ""), ["THB"]);
  assert.deepEqual(H.currencyChoices(["THB"], undefined), ["THB"]);
});
test("currencyChoices: a non-array list is treated as empty", () => {
  assert.deepEqual(H.currencyChoices(null, "JPY"), ["JPY"]);
  assert.deepEqual(H.currencyChoices(undefined, ""), []);
});


/* ============================================================ */
/* homeIconHref                                                  */
/* ============================================================ */

test("homeIconHref: explicit wallet -> wallet PNG", () => {
  assert.equal(H.homeIconHref({ homeIcon: "wallet" }), "./icon-wallet.png");
});
test("homeIconHref: yoimiya -> icon.png", () => {
  assert.equal(H.homeIconHref({ homeIcon: "yoimiya" }), "./icon.png");
});
test("homeIconHref: custom with a valid data:image/ picture -> that picture", () => {
  const pic = "data:image/png;base64,AAAA";
  assert.equal(H.homeIconHref({ homeIcon: "custom", homeIconCustom: pic }), pic);
});
test("homeIconHref: custom with null picture -> wallet", () => {
  assert.equal(H.homeIconHref({ homeIcon: "custom", homeIconCustom: null }), "./icon-wallet.png");
});
test("homeIconHref: custom with a non-data:image/ string -> wallet", () => {
  assert.equal(
    H.homeIconHref({ homeIcon: "custom", homeIconCustom: "https://evil.example/x.png" }),
    "./icon-wallet.png"
  );
});
test("homeIconHref: unknown homeIcon value -> wallet", () => {
  assert.equal(H.homeIconHref({ homeIcon: "bogus" }), "./icon-wallet.png");
});
test("homeIconHref: null/undefined settings -> wallet", () => {
  assert.equal(H.homeIconHref(null), "./icon-wallet.png");
  assert.equal(H.homeIconHref(undefined), "./icon-wallet.png");
});


/* ============================================================ */
/* iconHref                                                      */
/* ============================================================ */

test("iconHref: yoimiya -> icon.png regardless of custom/walletSrc", () => {
  assert.equal(H.iconHref("yoimiya", null, "./icon-wallet-red.png"), "./icon.png");
});
test("iconHref: custom with a valid data:image/ picture -> that picture", () => {
  const pic = "data:image/png;base64,AAAA";
  assert.equal(H.iconHref("custom", pic, "./icon-wallet.png"), pic);
});
test("iconHref: custom with null picture -> walletSrc", () => {
  assert.equal(H.iconHref("custom", null, "./icon-wallet-red.png"), "./icon-wallet-red.png");
});
test("iconHref: custom with a non-data:image/ string -> walletSrc", () => {
  assert.equal(H.iconHref("custom", "https://evil.example/x.png", "./icon-wallet.png"), "./icon-wallet.png");
});
test("iconHref: wallet -> walletSrc", () => {
  assert.equal(H.iconHref("wallet", null, "./icon-wallet-red.png"), "./icon-wallet-red.png");
});
test("iconHref: unrecognized choice -> walletSrc", () => {
  assert.equal(H.iconHref("bogus", "data:image/png;base64,AAAA", "./icon-wallet.png"), "./icon-wallet.png");
});


/* ============================================================ */
/* effectiveIconChoice                                           */
/* ============================================================ */

test("effectiveIconChoice: yoimiya stays yoimiya", () => {
  assert.equal(H.effectiveIconChoice("yoimiya", null), "yoimiya");
});
test("effectiveIconChoice: custom with a valid picture stays custom", () => {
  assert.equal(H.effectiveIconChoice("custom", "data:image/png;base64,AAAA"), "custom");
});
test("effectiveIconChoice: custom without a valid picture falls back to wallet", () => {
  assert.equal(H.effectiveIconChoice("custom", null), "wallet");
  assert.equal(H.effectiveIconChoice("custom", "https://evil.example/x.png"), "wallet");
});
test("effectiveIconChoice: wallet stays wallet", () => {
  assert.equal(H.effectiveIconChoice("wallet", null), "wallet");
});
test("effectiveIconChoice: unrecognized choice falls back to wallet", () => {
  assert.equal(H.effectiveIconChoice("bogus", "data:image/png;base64,AAAA"), "wallet");
});


/* ============================================================ */
/* headerIconHref                                                */
/* ============================================================ */

test("headerIconHref: finance mode, wallet choice -> finance wallet PNG", () => {
  const s = { headerIconFinanceChoice: "wallet", headerIconFinance: null };
  assert.equal(H.headerIconHref(s, "finance"), "./icon-wallet.png");
});
test("headerIconHref: debt mode, wallet choice -> rose wallet PNG", () => {
  const s = { headerIconDebtChoice: "wallet", headerIconDebt: null };
  assert.equal(H.headerIconHref(s, "debt"), "./icon-wallet-red.png");
});
test("headerIconHref: finance mode, yoimiya choice -> icon.png", () => {
  const s = { headerIconFinanceChoice: "yoimiya", headerIconFinance: null };
  assert.equal(H.headerIconHref(s, "finance"), "./icon.png");
});
test("headerIconHref: debt mode, yoimiya choice -> icon.png", () => {
  const s = { headerIconDebtChoice: "yoimiya", headerIconDebt: null };
  assert.equal(H.headerIconHref(s, "debt"), "./icon.png");
});
test("headerIconHref: finance mode, custom choice with a stored picture -> that picture", () => {
  const pic = "data:image/png;base64,AAAA";
  const s = { headerIconFinanceChoice: "custom", headerIconFinance: pic };
  assert.equal(H.headerIconHref(s, "finance"), pic);
});
test("headerIconHref: debt mode, custom choice with a stored picture -> that picture", () => {
  const pic = "data:image/png;base64,BBBB";
  const s = { headerIconDebtChoice: "custom", headerIconDebt: pic };
  assert.equal(H.headerIconHref(s, "debt"), pic);
});
test("headerIconHref: custom choice without a stored picture falls back to the mode's wallet", () => {
  assert.equal(
    H.headerIconHref({ headerIconFinanceChoice: "custom", headerIconFinance: null }, "finance"),
    "./icon-wallet.png"
  );
  assert.equal(
    H.headerIconHref({ headerIconDebtChoice: "custom", headerIconDebt: null }, "debt"),
    "./icon-wallet-red.png"
  );
});
test("headerIconHref: any mode other than 'debt' is treated as finance", () => {
  const s = { headerIconFinanceChoice: "wallet", headerIconFinance: null };
  assert.equal(H.headerIconHref(s, "finance"), "./icon-wallet.png");
  assert.equal(H.headerIconHref(s, undefined), "./icon-wallet.png");
});
test("headerIconHref: null settings -> wallet PNG for the given mode", () => {
  assert.equal(H.headerIconHref(null, "finance"), "./icon-wallet.png");
  assert.equal(H.headerIconHref(null, "debt"), "./icon-wallet-red.png");
});


/* ============================================================ */
/* iconChoiceFromPicture                                         */
/* ============================================================ */

test("iconChoiceFromPicture: data:image/ string -> custom", () => {
  assert.equal(H.iconChoiceFromPicture("data:image/png;base64,AAAA"), "custom");
});
test("iconChoiceFromPicture: null/non-data-URL/undefined -> wallet", () => {
  assert.equal(H.iconChoiceFromPicture(null), "wallet");
  assert.equal(H.iconChoiceFromPicture(undefined), "wallet");
  assert.equal(H.iconChoiceFromPicture("https://evil.example/x.png"), "wallet");
});

/* ============================================================ */
/* migrateIconChoices                                            */
/* ============================================================ */

test("migrateIconChoices: missing choice + data-URL picture -> custom (both header slots)", () => {
  const pic = "data:image/png;base64,AAAA";
  const s = { headerIconFinance: pic, headerIconDebt: pic };
  H.migrateIconChoices(s);
  assert.equal(s.headerIconFinanceChoice, "custom");
  assert.equal(s.headerIconDebtChoice, "custom");
});
test("migrateIconChoices: missing choice + null picture -> wallet (both header slots)", () => {
  const s = { headerIconFinance: null, headerIconDebt: null };
  H.migrateIconChoices(s);
  assert.equal(s.headerIconFinanceChoice, "wallet");
  assert.equal(s.headerIconDebtChoice, "wallet");
});
test("migrateIconChoices: invalid choice is recomputed from the stored picture", () => {
  const pic = "data:image/png;base64,AAAA";
  const s = {
    headerIconFinanceChoice: "bogus", headerIconFinance: pic,
    headerIconDebtChoice: 42, headerIconDebt: null,
  };
  H.migrateIconChoices(s);
  assert.equal(s.headerIconFinanceChoice, "custom");
  assert.equal(s.headerIconDebtChoice, "wallet");
});
test("migrateIconChoices: valid choices (incl. yoimiya with a stored picture) are left alone", () => {
  const pic = "data:image/png;base64,AAAA";
  const s = {
    headerIconFinanceChoice: "yoimiya", headerIconFinance: pic,
    headerIconDebtChoice: "custom", headerIconDebt: pic,
  };
  H.migrateIconChoices(s);
  assert.equal(s.headerIconFinanceChoice, "yoimiya");
  assert.equal(s.headerIconDebtChoice, "custom");
});
test("migrateIconChoices: normalizes home fields the same way loadStore used to", () => {
  const s = { homeIcon: "bogus", homeIconCustom: undefined };
  H.migrateIconChoices(s);
  assert.equal(s.homeIcon, "wallet");
  assert.equal(s.homeIconCustom, null);
});
test("migrateIconChoices: valid home fields are left alone", () => {
  const pic = "data:image/png;base64,AAAA";
  const s = { homeIcon: "custom", homeIconCustom: pic };
  H.migrateIconChoices(s);
  assert.equal(s.homeIcon, "custom");
  assert.equal(s.homeIconCustom, pic);
});
test("migrateIconChoices: mutates and returns the same object", () => {
  const s = { headerIconFinance: null, headerIconDebt: null };
  const out = H.migrateIconChoices(s);
  assert.equal(out, s);
});
test("migrateIconChoices: no-op for null/non-object input", () => {
  assert.equal(H.migrateIconChoices(null), null);
  assert.equal(H.migrateIconChoices(undefined), undefined);
  assert.equal(H.migrateIconChoices("x"), "x");
});

/* ============================================================ */
/* summarizeTotals / summaryAverage / yearsAverage               */
/* ============================================================ */

function rec(type, date, amount, extra) {
  return Object.assign({ type, date, amount, currency: "USD" }, extra || {});
}

test("summarizeTotals: splits spent/invested per month and year", () => {
  const t = H.summarizeTotals([
    rec("expense", "2026-01-05", 10),
    rec("expense", "2026-01-20", 5.5),
    rec("investment", "2026-01-31", 100),
    rec("expense", "2026-03-01", 7),
    rec("investment", "2026-12-31", 20),
  ], "USD", 2026);
  assert.equal(t.firstYear, 2026);
  assert.equal(t.lastYear, 2026);
  const y = t.years[2026];
  assert.equal(y.spent, 22.5);
  assert.equal(y.invested, 120);
  assert.equal(y.months.length, 12);
  assert.deepEqual(y.months[0], { spent: 15.5, invested: 100 });
  assert.deepEqual(y.months[1], { spent: 0, invested: 0 });
  assert.deepEqual(y.months[2], { spent: 7, invested: 0 });
  assert.deepEqual(y.months[11], { spent: 0, invested: 20 });
});

test("summarizeTotals: uses convertedAmount when converted to the default currency", () => {
  const t = H.summarizeTotals([
    rec("expense", "2026-02-10", 50, { currency: "EUR", convertedAmount: 55, convertedCurrency: "USD" }),
  ], "USD", 2026);
  assert.equal(t.years[2026].spent, 55);
  assert.equal(t.years[2026].months[1].spent, 55);
});

test("summarizeTotals: not-counted records are skipped (and do not move the year range)", () => {
  const t = H.summarizeTotals([
    rec("expense", "2020-04-01", 40, { currency: "EUR" }), // no conversion -> not counted
    rec("expense", "2021-04-01", 40, { currency: "EUR", convertedAmount: 44, convertedCurrency: "GBP" }), // stale
    rec("expense", "2026-04-01", 9),
  ], "USD", 2026);
  assert.equal(t.firstYear, 2026);
  assert.equal(t.years[2020], undefined);
  assert.equal(t.years[2026].spent, 9);
});

test("summarizeTotals: bad dates, unknown types and non-numeric amounts are skipped", () => {
  const t = H.summarizeTotals([
    rec("expense", "", 1),
    rec("expense", undefined, 2),
    rec("expense", "2026-13-01", 3),
    rec("expense", "2026-00-10", 4),
    rec("expense", "26-01-01", 5),
    rec("expense", "2026-1-1", 6),
    rec("expense", "2026-01-01T10:00", 7),
    rec("transfer", "2026-01-01", 8),
    rec("expense", "2026-01-01", "abc"),
    null,
    "junk",
    rec("expense", "2026-01-02", 1),
  ], "USD", 2026);
  assert.equal(t.years[2026].spent, 1);
  assert.equal(t.years[2026].invested, 0);
});

test("summarizeTotals: empty / non-array input gives the current year with zeros", () => {
  for (const input of [[], null, undefined]) {
    const t = H.summarizeTotals(input, "USD", 2026);
    assert.equal(t.firstYear, 2026);
    assert.equal(t.lastYear, 2026);
    assert.deepEqual(Object.keys(t.years), ["2026"]);
    assert.equal(t.years[2026].spent, 0);
    assert.equal(t.years[2026].invested, 0);
    assert.equal(t.years[2026].months.length, 12);
    assert.deepEqual(t.years[2026].months[5], { spent: 0, invested: 0 });
  }
});

test("summarizeTotals: fills every year between first and last with zeros", () => {
  const t = H.summarizeTotals([
    rec("expense", "2023-06-01", 10),
    rec("investment", "2025-06-01", 20),
  ], "USD", 2026);
  assert.equal(t.firstYear, 2023);
  assert.equal(t.lastYear, 2026); // current year is the floor
  assert.deepEqual(Object.keys(t.years), ["2023", "2024", "2025", "2026"]);
  assert.equal(t.years[2024].spent, 0);
  assert.equal(t.years[2024].months.length, 12);
  assert.equal(t.years[2026].invested, 0);
});

test("summarizeTotals: lastYear extends past the current year for future-dated records", () => {
  const t = H.summarizeTotals([
    rec("expense", "2026-02-01", 5),
    rec("expense", "2028-02-01", 10),
  ], "USD", 2026);
  assert.equal(t.firstYear, 2026);
  assert.equal(t.lastYear, 2028);
  assert.deepEqual(Object.keys(t.years), ["2026", "2027", "2028"]);
  assert.equal(t.years[2028].months[1].spent, 10);
});

test("summarizeTotals: rounds sums to cents, avoiding float drift", () => {
  const t = H.summarizeTotals([
    rec("expense", "2026-05-01", 0.1),
    rec("expense", "2026-05-02", 0.2),
    rec("expense", "2026-06-01", 10.005),
    rec("investment", "2026-05-03", 1.234),
  ], "USD", 2026);
  const y = t.years[2026];
  assert.equal(y.months[4].spent, 0.3);
  assert.equal(y.months[4].invested, 1.23);
  assert.equal(y.spent, 10.31);
});

test("summaryAverage: current year divides by the current month number", () => {
  assert.equal(H.summaryAverage(300, 2026, 2026, 3), 100);
  assert.equal(H.summaryAverage(100, 2026, 2026, 1), 100);
});

test("summaryAverage: any other year divides by 12", () => {
  assert.equal(H.summaryAverage(1200, 2025, 2026, 3), 100);
  assert.equal(H.summaryAverage(1200, 2027, 2026, 3), 100);
});

test("summaryAverage: rounds to cents", () => {
  assert.equal(H.summaryAverage(100, 2025, 2026, 3), 8.33);
});

test("yearsAverage: mean over the given totals, 0 for an empty list", () => {
  assert.equal(H.yearsAverage([100, 200, 300]), 200);
  assert.equal(H.yearsAverage([0, 50]), 25);
  assert.equal(H.yearsAverage([]), 0);
  assert.equal(H.yearsAverage(undefined), 0);
  assert.equal(H.yearsAverage([10, 0, 0]), 3.33);
});

test("summarizeTotals: only future-dated records -> firstYear is that year (earliest counted)", () => {
  const t = H.summarizeTotals([rec("expense", "2028-02-01", 10)], "USD", 2026);
  assert.equal(t.firstYear, 2028);
  assert.equal(t.lastYear, 2028);
  assert.deepEqual(Object.keys(t.years), ["2028"]);
});

/* ============================================================ */
/* summaryBreakdown                                              */
/* ============================================================ */

function brk(type, date, amount, category, subcategory, extra) {
  return rec(type, date, amount, Object.assign({ category, subcategory }, extra || {}));
}

test("summaryBreakdown: one month vs the whole year", () => {
  const list = [
    brk("expense", "2026-06-01", 10, "Food"),
    brk("expense", "2026-06-30", 5, "Food"),
    brk("expense", "2026-07-01", 20, "Food"),
    brk("expense", "2025-06-10", 99, "Food"),
  ];
  const jun = H.summaryBreakdown(list, "USD", { type: "expense", year: 2026, month: 5 });
  assert.equal(jun.total, 15);
  assert.deepEqual(jun.categories, [{ name: "Food", amount: 15, pct: 100, subs: [] }]);
  const yr = H.summaryBreakdown(list, "USD", { type: "expense", year: 2026, month: null });
  assert.equal(yr.total, 35);
  assert.equal(yr.categories[0].amount, 35);
  const yr2 = H.summaryBreakdown(list, "USD", { type: "expense", year: 2026 });
  assert.equal(yr2.total, 35);
});

test("summaryBreakdown: only the asked type is counted", () => {
  const list = [
    brk("expense", "2026-06-01", 10, "Food"),
    brk("investment", "2026-06-02", 100, "Stocks"),
    brk("transfer", "2026-06-03", 7, "Food"),
  ];
  const sp = H.summaryBreakdown(list, "USD", { type: "expense", year: 2026, month: 5 });
  assert.equal(sp.total, 10);
  assert.deepEqual(sp.categories.map((c) => c.name), ["Food"]);
  const iv = H.summaryBreakdown(list, "USD", { type: "investment", year: 2026, month: 5 });
  assert.equal(iv.total, 100);
  assert.deepEqual(iv.categories.map((c) => c.name), ["Stocks"]);
});

test("summaryBreakdown: not-counted, bad-date and non-numeric records are skipped", () => {
  const list = [
    brk("expense", "2026-06-01", 40, "Food", "", { currency: "EUR" }), // not counted
    brk("expense", "2026-06-01", 40, "Food", "", { currency: "EUR", convertedAmount: 44, convertedCurrency: "GBP" }), // stale
    brk("expense", "2026-06-01", 50, "Fun", "", { currency: "EUR", convertedAmount: 55, convertedCurrency: "USD" }), // converted -> counted
    brk("expense", "2026-6-01", 1, "Food"),
    brk("expense", "2026-13-01", 2, "Food"),
    brk("expense", "", 3, "Food"),
    brk("expense", "2026-06-01T10:00", 4, "Food"),
    brk("expense", "2026-06-02", "abc", "Food"),
    null,
    "junk",
    brk("expense", "2026-06-03", 6, "Food"),
  ];
  const b = H.summaryBreakdown(list, "USD", { type: "expense", year: 2026, month: 5 });
  assert.equal(b.total, 61);
  assert.deepEqual(b.categories.map((c) => [c.name, c.amount]), [["Fun", 55], ["Food", 6]]);
});

test("summaryBreakdown: subs empty when no record of the category has a sub-category", () => {
  const b = H.summaryBreakdown([
    brk("expense", "2026-06-01", 10, "Rent"),
    brk("expense", "2026-06-02", 5, "Rent", ""),
    brk("expense", "2026-06-03", 1, "Rent", undefined),
  ], "USD", { type: "expense", year: 2026, month: 5 });
  assert.deepEqual(b.categories, [{ name: "Rent", amount: 16, pct: 100, subs: [] }]);
});

test("summaryBreakdown: a category with subs lists its no-sub records as a \"\" sub", () => {
  const b = H.summaryBreakdown([
    brk("expense", "2026-06-01", 30, "Games", "Genshin"),
    brk("expense", "2026-06-02", 12, "Games"),
    brk("expense", "2026-06-03", 8, "Games", ""),
    brk("expense", "2026-06-04", 5, "Games", "Steam"),
  ], "USD", { type: "expense", year: 2026, month: 5 });
  assert.deepEqual(b.categories, [{
    name: "Games", amount: 55, pct: 100,
    subs: [{ name: "Genshin", amount: 30 }, { name: "", amount: 20 }, { name: "Steam", amount: 5 }],
  }]);
});

test("summaryBreakdown: no \"\" sub when every record of the category has a sub-category", () => {
  const b = H.summaryBreakdown([
    brk("expense", "2026-06-01", 3, "Food", "Coffee"),
    brk("expense", "2026-06-02", 9, "Food", "Lunch"),
  ], "USD", { type: "expense", year: 2026, month: 5 });
  assert.deepEqual(b.categories[0].subs, [{ name: "Lunch", amount: 9 }, { name: "Coffee", amount: 3 }]);
});

test("summaryBreakdown: \"\" sub left out when its amount is 0", () => {
  const b = H.summaryBreakdown([
    brk("expense", "2026-06-01", 3, "Food", "Coffee"),
    brk("expense", "2026-06-02", 0, "Food"),
  ], "USD", { type: "expense", year: 2026, month: 5 });
  assert.deepEqual(b.categories[0].subs, [{ name: "Coffee", amount: 3 }]);
});

test("summaryBreakdown: subs of a month only count that month's records", () => {
  const b = H.summaryBreakdown([
    brk("expense", "2026-05-01", 3, "Food", "Coffee"), // other month
    brk("expense", "2026-06-02", 9, "Food"),
  ], "USD", { type: "expense", year: 2026, month: 5 });
  assert.deepEqual(b.categories, [{ name: "Food", amount: 9, pct: 100, subs: [] }]);
});

test("summaryBreakdown: categories and subs sort by amount desc, ties by name", () => {
  const b = H.summaryBreakdown([
    brk("expense", "2026-06-01", 10, "Bills"),
    brk("expense", "2026-06-01", 25, "Travel"),
    brk("expense", "2026-06-01", 10, "Alpha"),
    brk("expense", "2026-06-01", 4, "Food", "Lunch"),
    brk("expense", "2026-06-01", 4, "Food", "Coffee"),
    brk("expense", "2026-06-01", 7, "Food", "Snacks"),
  ], "USD", { type: "expense", year: 2026, month: 5 });
  assert.deepEqual(b.categories.map((c) => c.name), ["Travel", "Food", "Alpha", "Bills"]);
  assert.deepEqual(b.categories[1].subs.map((s) => s.name), ["Snacks", "Coffee", "Lunch"]);
});

test("summaryBreakdown: rounds to cents at the end; pct is a whole number of the total", () => {
  const b = H.summaryBreakdown([
    brk("expense", "2026-06-01", 0.1, "A", "x"),
    brk("expense", "2026-06-02", 0.2, "A", "x"),
    brk("expense", "2026-06-03", 1.005, "B"),
    brk("expense", "2026-06-04", 1.234, "C"),
  ], "USD", { type: "expense", year: 2026, month: 5 });
  // raw total 2.539 -> 2.54
  assert.equal(b.total, 2.54);
  const byName = Object.fromEntries(b.categories.map((c) => [c.name, c]));
  assert.equal(byName.A.amount, 0.3);
  assert.deepEqual(byName.A.subs, [{ name: "x", amount: 0.3 }]);
  assert.equal(byName.C.amount, 1.23);
  // pct = Math.round(amount / total * 100)
  assert.equal(byName.A.pct, Math.round(0.3 / 2.54 * 100)); // 12
  assert.equal(byName.C.pct, Math.round(1.23 / 2.54 * 100)); // 48
  assert.equal(byName.A.pct, 12);
  assert.equal(byName.C.pct, 48);
});

test("summaryBreakdown: total equals the summarizeTotals cell for the same period", () => {
  const list = [
    brk("expense", "2026-03-01", 0.1, "A"),
    brk("expense", "2026-03-02", 0.2, "B", "y"),
    brk("expense", "2026-03-09", 10.005, "B"),
    brk("expense", "2026-08-09", 3.333, "A"),
    brk("investment", "2026-03-04", 1.234, "S"),
  ];
  const t = H.summarizeTotals(list, "USD", 2026);
  assert.equal(H.summaryBreakdown(list, "USD", { type: "expense", year: 2026, month: 2 }).total, t.years[2026].months[2].spent);
  assert.equal(H.summaryBreakdown(list, "USD", { type: "expense", year: 2026 }).total, t.years[2026].spent);
  assert.equal(H.summaryBreakdown(list, "USD", { type: "investment", year: 2026, month: 2 }).total, t.years[2026].months[2].invested);
});

test("summaryBreakdown: empty result (no records, nothing in the period, bad input)", () => {
  for (const input of [[], null, undefined]) {
    assert.deepEqual(H.summaryBreakdown(input, "USD", { type: "expense", year: 2026, month: 5 }),
      { total: 0, categories: [] });
  }
  assert.deepEqual(H.summaryBreakdown([brk("expense", "2026-01-01", 5, "A")], "USD",
    { type: "expense", year: 2026, month: 5 }), { total: 0, categories: [] });
});

test("summaryBreakdown: pct is 0 when the total is 0", () => {
  const b = H.summaryBreakdown([brk("expense", "2026-06-01", 0, "A")], "USD",
    { type: "expense", year: 2026, month: 5 });
  assert.equal(b.total, 0);
  assert.deepEqual(b.categories, [{ name: "A", amount: 0, pct: 0, subs: [] }]);
});

/* ============================================================ */
/* categoryBreakdown                                             */
/* ============================================================ */

test("categoryBreakdown: groups every record given — no date or type filter", () => {
  const b = H.categoryBreakdown([
    brk("expense", "2026-06-01", 10, "Food", "Lunch"),
    brk("investment", "2025-01-01", 5, "Food", "Lunch"), // other type + year: still counted
    brk("expense", "2031-12-31", 20, "Rent"),
    brk("transfer", "2026-06-02", 1, "Fun"),
  ], "USD");
  assert.equal(b.total, 36);
  assert.deepEqual(b.categories, [
    { name: "Rent", amount: 20, pct: 56, subs: [] },
    { name: "Food", amount: 15, pct: 42, subs: [{ name: "Lunch", amount: 15 }] },
    { name: "Fun", amount: 1, pct: 3, subs: [] },
  ]);
});

test("categoryBreakdown: a record with a malformed or missing date is still counted", () => {
  const b = H.categoryBreakdown([
    brk("expense", "2026-6-01", 1, "Food"),
    brk("expense", "2026-13-01", 2, "Food"),
    brk("expense", "", 3, "Food"),
    brk("expense", undefined, 4, "Food"),
  ], "USD");
  assert.deepEqual(b, { total: 10, categories: [{ name: "Food", amount: 10, pct: 100, subs: [] }] });
});

test("categoryBreakdown: not-counted, non-numeric and junk records are skipped", () => {
  const b = H.categoryBreakdown([
    brk("expense", "2026-06-01", 40, "Food", "", { currency: "EUR" }), // not counted
    brk("expense", "2026-06-01", 40, "Food", "", { currency: "EUR", convertedAmount: 44, convertedCurrency: "GBP" }), // stale
    brk("expense", "2026-06-01", 50, "Fun", "", { currency: "EUR", convertedAmount: 55, convertedCurrency: "USD" }), // counted
    brk("expense", "2026-06-02", "abc", "Food"),
    null,
    "junk",
    brk("expense", "2026-06-03", 6, "Food"),
  ], "USD");
  assert.equal(b.total, 61);
  assert.deepEqual(b.categories.map((c) => [c.name, c.amount]), [["Fun", 55], ["Food", 6]]);
});

test("categoryBreakdown: sub rules — none, a \"\" sub for no-sub records, \"\" dropped at 0", () => {
  const b = H.categoryBreakdown([
    brk("expense", "2026-06-01", 10, "Rent"),
    brk("expense", "2026-06-02", 5, "Rent", ""),
    brk("expense", "2026-06-01", 30, "Games", "Genshin"),
    brk("expense", "2026-06-02", 12, "Games"),
    brk("expense", "2026-06-04", 5, "Games", "Steam"),
    brk("expense", "2026-06-01", 3, "Food", "Coffee"),
    brk("expense", "2026-06-02", 0, "Food"),
  ], "USD");
  const byName = Object.fromEntries(b.categories.map((c) => [c.name, c]));
  assert.deepEqual(byName.Rent.subs, []);
  assert.deepEqual(byName.Games.subs,
    [{ name: "Genshin", amount: 30 }, { name: "", amount: 12 }, { name: "Steam", amount: 5 }]);
  assert.deepEqual(byName.Food.subs, [{ name: "Coffee", amount: 3 }]);
});

test("categoryBreakdown: categories and subs sort by amount desc, ties by name", () => {
  const b = H.categoryBreakdown([
    brk("expense", "2026-06-01", 10, "Bills"),
    brk("expense", "2026-06-01", 25, "Travel"),
    brk("expense", "2026-06-01", 10, "Alpha"),
    brk("expense", "2026-06-01", 4, "Food", "Lunch"),
    brk("expense", "2026-06-01", 4, "Food", "Coffee"),
    brk("expense", "2026-06-01", 7, "Food", "Snacks"),
  ], "USD");
  assert.deepEqual(b.categories.map((c) => c.name), ["Travel", "Food", "Alpha", "Bills"]);
  assert.deepEqual(b.categories[1].subs.map((s) => s.name), ["Snacks", "Coffee", "Lunch"]);
});

test("categoryBreakdown: rounds to cents at the end; pct a whole number; 0 when total is 0", () => {
  const b = H.categoryBreakdown([
    brk("expense", "2026-06-01", 0.1, "A", "x"),
    brk("expense", "2026-06-02", 0.2, "A", "x"),
    brk("expense", "2026-06-03", 1.005, "B"),
    brk("expense", "2026-06-04", 1.234, "C"),
  ], "USD");
  assert.equal(b.total, 2.54); // raw 2.539
  const byName = Object.fromEntries(b.categories.map((c) => [c.name, c]));
  assert.equal(byName.A.amount, 0.3);
  assert.deepEqual(byName.A.subs, [{ name: "x", amount: 0.3 }]);
  assert.equal(byName.C.amount, 1.23);
  assert.equal(byName.A.pct, 12);
  assert.equal(byName.C.pct, 48);
  const z = H.categoryBreakdown([brk("expense", "2026-06-01", 0, "A")], "USD");
  assert.deepEqual(z, { total: 0, categories: [{ name: "A", amount: 0, pct: 0, subs: [] }] });
});

test("categoryBreakdown: a missing category is grouped under \"\"", () => {
  const b = H.categoryBreakdown([brk("expense", "2026-06-01", 4, undefined)], "USD");
  assert.deepEqual(b.categories, [{ name: "", amount: 4, pct: 100, subs: [] }]);
});

test("categoryBreakdown: empty result (no records, bad input, nothing counted)", () => {
  for (const input of [[], null, undefined, "junk", {}]) {
    assert.deepEqual(H.categoryBreakdown(input, "USD"), { total: 0, categories: [] });
  }
  assert.deepEqual(H.categoryBreakdown([brk("expense", "2026-01-01", 5, "A", "", { currency: "EUR" })], "USD"),
    { total: 0, categories: [] });
});

test("categoryBreakdown: equals summaryBreakdown on the same period's records", () => {
  const list = [
    brk("expense", "2026-03-01", 0.1, "A"),
    brk("expense", "2026-03-02", 0.2, "B", "y"),
    brk("expense", "2026-03-09", 10.005, "B"),
    brk("expense", "2026-08-09", 3.333, "A"),
    brk("investment", "2026-03-04", 1.234, "S"),
  ];
  const march = list.filter((r) => r.type === "expense" && r.date.startsWith("2026-03"));
  assert.deepEqual(H.categoryBreakdown(march, "USD"),
    H.summaryBreakdown(list, "USD", { type: "expense", year: 2026, month: 2 }));
});

/* ============================================================ */
/* recentPicks                                                   */
/* ============================================================ */

const PICK_CATS = [
  { name: "Food", subs: [{ name: "Coffee" }, { name: "Lunch" }] },
  { name: "Rent", subs: [] },
  { name: "Fun", subs: [{ name: "Games" }] },
];
function pk(category, subcategory, createdAt, extra) {
  return Object.assign({ type: "expense", category, subcategory, createdAt, date: "2026-01-01" }, extra);
}

test("recentPicks: newest createdAt first, ordered by createdAt not date", () => {
  const recs = [
    pk("Food", "", 100, { date: "2026-09-30" }),
    pk("Rent", "", 300, { date: "2020-01-01" }),
    pk("Fun", "", 200, { date: "2026-12-31" }),
  ];
  const out = H.recentPicks(recs, "expense", PICK_CATS);
  assert.deepEqual(out, [
    { category: "Rent", sub: "" },
    { category: "Fun", sub: "" },
    { category: "Food", sub: "" },
  ]);
});

test("recentPicks: a sub record gives a sub pick, no sub gives a main pick", () => {
  const out = H.recentPicks([pk("Food", "Coffee", 2), pk("Rent", "", 1)], "expense", PICK_CATS);
  assert.deepEqual(out, [{ category: "Food", sub: "Coffee" }, { category: "Rent", sub: "" }]);
});

test("recentPicks: records created by recurring rules are skipped", () => {
  const recs = [pk("Rent", "", 500, { ruleId: "r1" }), pk("Food", "", 100)];
  assert.deepEqual(H.recentPicks(recs, "expense", PICK_CATS), [{ category: "Food", sub: "" }]);
});

test("recentPicks: a rule-linked record the user entered by hand (manual: true) counts", () => {
  const recs = [pk("Rent", "", 500, { ruleId: "r1", manual: true }), pk("Food", "", 100)];
  assert.deepEqual(H.recentPicks(recs, "expense", PICK_CATS), [
    { category: "Rent", sub: "" },
    { category: "Food", sub: "" },
  ]);
});

test("recentPicks: a rule-linked record without manual is skipped (manual must be exactly true)", () => {
  const recs = [
    pk("Rent", "", 500, { ruleId: "r1" }),
    pk("Fun", "", 400, { ruleId: "r1", manual: false }),
    pk("Food", "Coffee", 300, { ruleId: "r1", manual: "yes" }),
    pk("Food", "", 100),
  ];
  assert.deepEqual(H.recentPicks(recs, "expense", PICK_CATS), [{ category: "Food", sub: "" }]);
});

test("recentPicks: manual without a ruleId counts (unchanged)", () => {
  const recs = [pk("Rent", "", 500, { manual: true }), pk("Food", "", 100)];
  assert.deepEqual(H.recentPicks(recs, "expense", PICK_CATS), [
    { category: "Rent", sub: "" },
    { category: "Food", sub: "" },
  ]);
});

test("recentPicks: only records of the requested type count", () => {
  const recs = [pk("Food", "", 200, { type: "investment" }), pk("Rent", "", 100)];
  assert.deepEqual(H.recentPicks(recs, "expense", PICK_CATS), [{ category: "Rent", sub: "" }]);
  assert.deepEqual(H.recentPicks(recs, "investment", PICK_CATS), [{ category: "Food", sub: "" }]);
});

test("recentPicks: duplicates collapse, keeping the newest occurrence's position", () => {
  const recs = [
    pk("Food", "", 100),
    pk("Rent", "", 200),
    pk("Food", "", 300),
    pk("Rent", "", 150),
  ];
  assert.deepEqual(H.recentPicks(recs, "expense", PICK_CATS), [
    { category: "Food", sub: "" },
    { category: "Rent", sub: "" },
  ]);
});

test("recentPicks: main and sub picks of the same category are distinct", () => {
  const recs = [pk("Food", "", 3), pk("Food", "Coffee", 2), pk("Food", "Lunch", 1)];
  assert.deepEqual(H.recentPicks(recs, "expense", PICK_CATS), [
    { category: "Food", sub: "" },
    { category: "Food", sub: "Coffee" },
    { category: "Food", sub: "Lunch" },
  ]);
});

test("recentPicks: a deleted category is skipped", () => {
  const recs = [pk("Gone", "", 300), pk("Gone", "X", 250), pk("Rent", "", 100)];
  assert.deepEqual(H.recentPicks(recs, "expense", PICK_CATS), [{ category: "Rent", sub: "" }]);
});

test("recentPicks: a deleted sub falls back to the main pick", () => {
  const out = H.recentPicks([pk("Food", "Removed", 200), pk("Rent", "", 100)], "expense", PICK_CATS);
  assert.deepEqual(out, [{ category: "Food", sub: "" }, { category: "Rent", sub: "" }]);
});

test("recentPicks: a deleted sub de-dups with an existing main pick", () => {
  const recs = [pk("Food", "", 100), pk("Food", "Removed", 300), pk("Rent", "", 200)];
  assert.deepEqual(H.recentPicks(recs, "expense", PICK_CATS), [
    { category: "Food", sub: "" },
    { category: "Rent", sub: "" },
  ]);
});

test("recentPicks: limit defaults to 10 and can be overridden", () => {
  const cats = Array.from({ length: 12 }, (_, i) => ({ name: "C" + i, subs: [] }));
  const recs = cats.map((c, i) => pk(c.name, "", i + 1));
  const out = H.recentPicks(recs, "expense", cats);
  assert.equal(out.length, 10);
  assert.equal(out[0].category, "C11");
  assert.equal(out[9].category, "C2");
  assert.equal(H.recentPicks(recs, "expense", cats, 3).length, 3);
});

test("recentPicks: records without a numeric createdAt sort last", () => {
  const recs = [
    pk("Food", "", undefined),
    pk("Rent", "", "2026-01-01T00:00:00Z"),
    pk("Fun", "", 5),
  ];
  const out = H.recentPicks(recs, "expense", PICK_CATS);
  // Fun has the only numeric createdAt; the other two tie, later array position first
  assert.deepEqual(out, [
    { category: "Fun", sub: "" },
    { category: "Rent", sub: "" },
    { category: "Food", sub: "" },
  ]);
});

test("recentPicks: records with no createdAt at all keep newest-last-in-array first", () => {
  const recs = [pk("Food", "", undefined), pk("Rent", "", undefined), pk("Fun", "", undefined)];
  assert.deepEqual(H.recentPicks(recs, "expense", PICK_CATS), [
    { category: "Fun", sub: "" },
    { category: "Rent", sub: "" },
    { category: "Food", sub: "" },
  ]);
});

test("recentPicks: equal createdAt ties go to the later array position", () => {
  const recs = [pk("Food", "", 50), pk("Rent", "", 50), pk("Fun", "", 10)];
  assert.deepEqual(H.recentPicks(recs, "expense", PICK_CATS), [
    { category: "Rent", sub: "" },
    { category: "Food", sub: "" },
    { category: "Fun", sub: "" },
  ]);
});

test("recentPicks: category/sub matching ignores case, result uses the settings spelling", () => {
  const out = H.recentPicks([pk("food", "coffee", 1)], "expense", PICK_CATS);
  assert.deepEqual(out, [{ category: "Food", sub: "Coffee" }]);
});

test("recentPicks: empty / non-array input gives []", () => {
  assert.deepEqual(H.recentPicks([], "expense", PICK_CATS), []);
  assert.deepEqual(H.recentPicks(undefined, "expense", PICK_CATS), []);
  assert.deepEqual(H.recentPicks([pk("Food", "", 1)], "expense", undefined), []);
  assert.deepEqual(H.recentPicks([null, pk("Food", "", 1)], "expense", PICK_CATS), [{ category: "Food", sub: "" }]);
});

test("recentPicks: never mutates its inputs", () => {
  const recs = [pk("Food", "", 1), pk("Rent", "", 2)];
  const before = JSON.stringify(recs);
  const catsBefore = JSON.stringify(PICK_CATS);
  H.recentPicks(recs, "expense", PICK_CATS);
  assert.equal(JSON.stringify(recs), before);
  assert.equal(JSON.stringify(PICK_CATS), catsBefore);
});

/* ============================================================ */
/* Category editor helpers: iconsInUse, categoryDraftError,      */
/* COLOR_PRESETS                                                 */
/* ============================================================ */

test("iconsInUse: distinct icons of categories and of subs that have their own icon", () => {
  const cats = [
    { id: "c1", name: "Food", icon: "food", subs: [{ id: "s1", name: "Coffee", icon: "coffee" }, { id: "s2", name: "Bar" }] },
    { id: "c2", name: "Fun", icon: "gamepad", subs: [{ id: "s3", name: "Games", icon: "crown" }, { id: "s4", name: "Dup", icon: "food" }] },
    { id: "c3", name: "Misc", icon: "food", subs: [] },
  ];
  assert.deepEqual(H.iconsInUse(cats).slice().sort(), ["coffee", "crown", "food", "gamepad"]);
});

test("iconsInUse: a sub without its own icon adds nothing; blank/missing icons are skipped", () => {
  const cats = [
    { id: "c1", name: "A", subs: [{ id: "s1", name: "x" }, { id: "s2", name: "y", icon: "" }] },
    { id: "c2", name: "B", icon: "tag", subs: undefined },
  ];
  assert.deepEqual(H.iconsInUse(cats), ["tag"]);
});

test("iconsInUse: empty / non-array input gives [] and inputs are not mutated", () => {
  assert.deepEqual(H.iconsInUse([]), []);
  assert.deepEqual(H.iconsInUse(undefined), []);
  assert.deepEqual(H.iconsInUse(null), []);
  const cats = [{ id: "c1", name: "A", icon: "home", subs: [{ name: "x", icon: "bolt" }] }];
  const before = JSON.stringify(cats);
  H.iconsInUse(cats);
  assert.equal(JSON.stringify(cats), before);
});

const DRAFT_CATS = [
  { id: "c1", name: "Food", subs: [{ id: "s1", name: "Coffee" }] },
  { id: "c2", name: "Rent", subs: [] },
];

test("categoryDraftError: a valid draft gives an empty string", () => {
  assert.equal(H.categoryDraftError({ id: "c1", name: "Food", subs: [{ name: "Coffee" }, { name: "Tea" }] }, DRAFT_CATS), "");
  assert.equal(H.categoryDraftError({ id: "new", name: "Fun", subs: [] }, DRAFT_CATS), "");
});

test("categoryDraftError: blank category name", () => {
  assert.equal(H.categoryDraftError({ id: "c1", name: "   ", subs: [] }, DRAFT_CATS), "Enter a category name.");
  assert.equal(H.categoryDraftError({ id: "c1", subs: [] }, DRAFT_CATS), "Enter a category name.");
});

test("categoryDraftError: duplicate of ANOTHER category, trimmed and case-insensitive", () => {
  assert.equal(
    H.categoryDraftError({ id: "c1", name: "  rent ", subs: [] }, DRAFT_CATS),
    'A category named "rent" already exists.'
  );
  assert.equal(
    H.categoryDraftError({ id: "new", name: "FOOD", subs: [] }, DRAFT_CATS),
    'A category named "FOOD" already exists.'
  );
});

test("categoryDraftError: keeping (or re-casing) the category's own name is fine", () => {
  assert.equal(H.categoryDraftError({ id: "c2", name: " RENT", subs: [] }, DRAFT_CATS), "");
});

test("categoryDraftError: blank sub-category name", () => {
  assert.equal(
    H.categoryDraftError({ id: "c1", name: "Food", subs: [{ name: "Tea" }, { name: "  " }] }, DRAFT_CATS),
    "Enter a name for every sub-category."
  );
});

test("categoryDraftError: two subs with the same name, trimmed and case-insensitive", () => {
  assert.equal(
    H.categoryDraftError({ id: "c1", name: "Food", subs: [{ name: "Tea" }, { name: " tea " }] }, DRAFT_CATS),
    'Two sub-categories are both named "tea".'
  );
});

test("categoryDraftError: reports the first problem (category name before subs; blank sub before duplicate sub)", () => {
  assert.equal(
    H.categoryDraftError({ id: "c1", name: "", subs: [{ name: "" }] }, DRAFT_CATS),
    "Enter a category name."
  );
  assert.equal(
    H.categoryDraftError({ id: "c1", name: "Food", subs: [{ name: "a" }, { name: "a" }, { name: "" }] }, DRAFT_CATS),
    "Enter a name for every sub-category."
  );
});

test("categoryDraftError: tolerates missing subs / cats and never mutates", () => {
  assert.equal(H.categoryDraftError({ id: "x", name: "Fun" }, undefined), "");
  const draft = { id: "c1", name: "Food", subs: [{ name: "Tea" }] };
  const before = JSON.stringify(draft) + JSON.stringify(DRAFT_CATS);
  H.categoryDraftError(draft, DRAFT_CATS);
  assert.equal(JSON.stringify(draft) + JSON.stringify(DRAFT_CATS), before);
});

test("COLOR_PRESETS: the 18 approved colours in the approved order", () => {
  assert.deepEqual(H.COLOR_PRESETS, [
    "#7c5cff", "#9d7dff", "#b06bff", "#ff6b81", "#ff8fa3", "#ff5a5a",
    "#ff8a3d", "#ffb066", "#ffd166", "#3ddc97", "#00c2a8", "#00d2b4",
    "#5cd0ff", "#2f93ff", "#3b7dd8", "#2b2f45", "#5a6072", "#8b93a7",
  ]);
});

/* ============================================================ */
/* labelSqueeze                                                  */
/* ============================================================ */

test("labelSqueeze: a word that fits (or exactly fits) is not squeezed", () => {
  assert.equal(H.labelSqueeze(40, 62, 0.84), 1);
  assert.equal(H.labelSqueeze(62, 62, 0.84), 1);
});

test("labelSqueeze: a slightly too-wide word gets the floored ratio", () => {
  // 62 / 70 = 0.8857... -> 0.88
  assert.equal(H.labelSqueeze(70, 62, 0.84), 0.88);
  // 62 / 65 = 0.9538... -> 0.95
  assert.equal(H.labelSqueeze(65, 62, 0.84), 0.95);
});

test("labelSqueeze: a far-too-wide word is held at minScale", () => {
  assert.equal(H.labelSqueeze(100, 62, 0.84), 0.84);
  assert.equal(H.labelSqueeze(73.8, 62, 0.84), 0.84); // 62/73.8 = 0.84.. floors to 0.84
});

test("labelSqueeze: bad inputs give 1 (no squeeze)", () => {
  assert.equal(H.labelSqueeze(0, 62, 0.84), 1);
  assert.equal(H.labelSqueeze(-5, 62, 0.84), 1);
  assert.equal(H.labelSqueeze(NaN, 62, 0.84), 1);
  assert.equal(H.labelSqueeze(Infinity, 62, 0.84), 1);
  assert.equal(H.labelSqueeze(70, 0, 0.84), 1);
  assert.equal(H.labelSqueeze(70, NaN, 0.84), 1);
  assert.equal(H.labelSqueeze("70", 62, 0.84), 1);
  assert.equal(H.labelSqueeze(undefined, undefined, undefined), 1);
});

/* ============================================================ */
/* labelWords                                                    */
/* ============================================================ */

test("labelWords: splits on whitespace, keeping words whole", () => {
  assert.deepEqual(H.labelWords("Eating out"), ["Eating", "out"]);
  assert.deepEqual(H.labelWords("Subscriptions"), ["Subscriptions"]);
  assert.deepEqual(H.labelWords("Groceries"), ["Groceries"]);
  assert.deepEqual(H.labelWords("Taxi / Ride"), ["Taxi", "/", "Ride"]);
});

test("labelWords: trims and collapses runs of whitespace (tabs, newlines too)", () => {
  assert.deepEqual(H.labelWords("  Food  &  Dining "), ["Food", "&", "Dining"]);
  assert.deepEqual(H.labelWords("a\tb\nc"), ["a", "b", "c"]);
});

test("labelWords: empty, blank or missing text gives no words", () => {
  assert.deepEqual(H.labelWords(""), []);
  assert.deepEqual(H.labelWords("   "), []);
  assert.deepEqual(H.labelWords(null), []);
  assert.deepEqual(H.labelWords(undefined), []);
});

function withSegmenter(stub, fn) {
  const had = Object.prototype.hasOwnProperty.call(Intl, "Segmenter");
  const orig = Intl.Segmenter;
  Intl.Segmenter = stub;
  try { fn(); } finally { if (had) Intl.Segmenter = orig; else delete Intl.Segmenter; }
}

test("labelWords (no Intl.Segmenter): breaks after hyphen, dashes and slash, char stays left", () => {
  withSegmenter(undefined, () => {
    assert.deepEqual(H.labelWords("Eat-out"), ["Eat-", "out"]);
    assert.deepEqual(H.labelWords("Food/Drink"), ["Food/", "Drink"]);
    assert.deepEqual(H.labelWords("a\u2013b\u2014c"), ["a\u2013", "b\u2014", "c"]);
    assert.deepEqual(H.labelWords("Eating out"), ["Eating", "out"]);
    assert.deepEqual(H.labelWords("Taxi / Ride"), ["Taxi", "/", "Ride"]);
    assert.deepEqual(H.labelWords("-x"), ["-", "x"]);
  });
});

test("labelWords (no Intl.Segmenter): Thai stays one piece", () => {
  withSegmenter(undefined, () => {
    assert.deepEqual(H.labelWords("ค่าอาหารกลางวัน"), ["ค่าอาหารกลางวัน"]);
  });
});

test("labelWords (stubbed Intl.Segmenter): word segments, punctuation stays left", () => {
  function Stub() {}
  Stub.prototype.segment = function (s) {
    // split "foobar" into "foo" + "bar", and "!" is not word-like
    const out = [];
    s.replace(/foo|bar|!|[^fobar!]+/g, (m) => out.push({ segment: m, isWordLike: m !== "!" }));
    return out;
  };
  withSegmenter(Stub, () => {
    assert.deepEqual(H.labelWords("foobar"), ["foo", "bar"]);
    assert.deepEqual(H.labelWords("foo!bar"), ["foo!", "bar"]);
    assert.deepEqual(H.labelWords("x foobar"), ["x", "foo", "bar"]);
  });
});

test("labelWords (real Intl.Segmenter): Thai splits into words, plain text unchanged", () => {
  if (typeof Intl.Segmenter !== "function") return;
  const w = H.labelWords("ค่าอาหารกลางวัน");
  assert.ok(w.length > 1);
  assert.equal(w.join(""), "ค่าอาหารกลางวัน");
  assert.deepEqual(H.labelWords("Eating out"), ["Eating", "out"]);
  assert.deepEqual(H.labelWords("Eat-out"), ["Eat-", "out"]);
});

test("countCategoryUse: counts records and rules by type + category, trimmed, case-insensitive", () => {
  const recs = [
    { type: "expense", category: "Food", subcategory: "Coffee" },
    { type: "expense", category: " food ", subcategory: "" },
    { type: "investment", category: "Food" },
    { type: "expense", category: "Rent" },
    null,
  ];
  const rules = [{ type: "expense", category: "FOOD", subcategory: "coffee " }, { type: "expense", category: "Rent" }];
  assert.deepEqual(H.countCategoryUse(recs, rules, "expense", "Food"), { records: 2, rules: 1 });
  assert.deepEqual(H.countCategoryUse(recs, rules, "expense", "Food", "Coffee"), { records: 1, rules: 1 });
  assert.deepEqual(H.countCategoryUse(recs, rules, "expense", "Gifts"), { records: 0, rules: 0 });
  assert.deepEqual(H.countCategoryUse(undefined, undefined, "expense", "Food"), { records: 0, rules: 0 });
});

test("categoryUseMessage: exact wording, plural, singular, zero parts omitted", () => {
  assert.equal(
    H.categoryUseMessage("Food", { records: 23, rules: 2 }),
    'Delete category "Food"?\n\n23 records and 2 recurring rules use it. They keep the name "Food" but lose its colour and icon.'
  );
  assert.equal(
    H.categoryUseMessage("Food", { records: 23, rules: 0 }),
    'Delete category "Food"?\n\n23 records use it. They keep the name "Food" but lose its colour and icon.'
  );
  assert.equal(
    H.categoryUseMessage("Food", { records: 0, rules: 2 }),
    'Delete category "Food"?\n\n2 recurring rules use it. They keep the name "Food" but lose its colour and icon.'
  );
  assert.equal(
    H.categoryUseMessage("Food", { records: 1, rules: 0 }),
    'Delete category "Food"?\n\n1 record uses it. It keeps the name "Food" but loses its colour and icon.'
  );
  assert.equal(
    H.categoryUseMessage("Food", { records: 1, rules: 1 }),
    'Delete category "Food"?\n\n1 record and 1 recurring rule use it. They keep the name "Food" but lose its colour and icon.'
  );
  assert.equal(H.categoryUseMessage("Gifts", { records: 0, rules: 0 }), 'Delete category "Gifts"?\n\nNo records or rules use it.');
  assert.equal(
    H.categoryUseMessage("Drinks", { records: 9, rules: 0 }, true),
    'Remove sub-category "Drinks"?\n\n9 records use it. They keep the name "Drinks". It\'s removed when you tap Save.'
  );
});

/* ============================================================ */
/* Records filter: recFilterKey / recFilterRows / recFilterToggle / recFilterMatch */
/* ============================================================ */

const RF_CATS = [
  { name: "Food", subs: [{ name: "Coffee" }, { name: "Lunch" }] },
  { name: "Rent", subs: [] },
  { name: "Travel" },
  { name: "Food Court", subs: [{ name: "Noodles" }] },
];
const rfRec = (category, subcategory, notes) => ({ category, subcategory, notes });
const rfRow = (cats, records, filter, name) => H.recFilterRows(cats, records, filter).find((r) => r.name === name);

test("recFilterKey: category, NUL, then the sub trimmed and lower-cased", () => {
  assert.equal(H.recFilterKey("Food", "Coffee"), "Food\u0000coffee");
  assert.equal(H.recFilterKey("Food", "  CoFFee "), "Food\u0000coffee");
});

test("recFilterKey: an empty, blank or missing sub is the no-sub key", () => {
  assert.equal(H.recFilterKey("Food", ""), "Food\u0000");
  assert.equal(H.recFilterKey("Food", "   "), "Food\u0000");
  assert.equal(H.recFilterKey("Food", undefined), "Food\u0000");
  assert.equal(H.recFilterKey("Food", null), "Food\u0000");
});

test("recFilterKey: the category name is kept as is (no trim, no case change)", () => {
  assert.equal(H.recFilterKey("Eating Out", "x"), "Eating Out\u0000x");
});

test("recFilterRows: one row per category, in settings order", () => {
  const rows = H.recFilterRows(RF_CATS, [], new Set());
  assert.deepEqual(rows.map((r) => r.name), ["Food", "Rent", "Travel", "Food Court"]);
});

test("recFilterRows: settings subs come in settings order as kind sub, with keys", () => {
  const food = rfRow(RF_CATS, [], new Set(), "Food");
  assert.deepEqual(food.subs, [
    { name: "Coffee", key: "Food\u0000coffee", on: false, kind: "sub" },
    { name: "Lunch", key: "Food\u0000lunch", on: false, kind: "sub" },
  ]);
});

test("recFilterRows: a category with subs missing or not an array has no sub rows", () => {
  assert.deepEqual(rfRow(RF_CATS, [rfRec("Rent", "")], new Set(), "Rent").subs, []);
  assert.deepEqual(rfRow(RF_CATS, [rfRec("Travel", "")], new Set(), "Travel").subs, []);
  const odd = [{ name: "A", subs: "nope" }, { name: "B", subs: null }];
  assert.deepEqual(H.recFilterRows(odd, [rfRec("A", "")], new Set()).map((r) => r.subs), [[], []]);
});

test("recFilterRows: orphan subs follow the settings subs, de-duped case-insensitively, first-seen spelling", () => {
  const recs = [
    rfRec("Food", "Snacks"), rfRec("Food", " snacks "), rfRec("Food", "SNACKS"),
    rfRec("Food", "Bakery"),
  ];
  const food = rfRow(RF_CATS, recs, new Set(), "Food");
  assert.deepEqual(food.subs.map((s) => [s.name, s.kind]), [
    ["Coffee", "sub"], ["Lunch", "sub"], ["Snacks", "orphan"], ["Bakery", "orphan"],
  ]);
  assert.equal(food.subs[2].key, "Food\u0000snacks");
});

test("recFilterRows: a record sub matching a settings sub case-insensitively and trimmed is not an orphan", () => {
  const food = rfRow(RF_CATS, [rfRec("Food", "COFFEE"), rfRec("Food", "  lunch  ")], new Set(), "Food");
  assert.deepEqual(food.subs.map((s) => [s.name, s.kind]), [["Coffee", "sub"], ["Lunch", "sub"]]);
});

test("recFilterRows: orphans take only the records of their own category; blank subs are not orphans", () => {
  const recs = [rfRec("Rent", "Deposit"), rfRec("Food", "   "), rfRec("Food", ""), rfRec("Food")];
  const food = rfRow(RF_CATS, recs, new Set(), "Food");
  assert.deepEqual(food.subs.map((s) => s.kind), ["sub", "sub", "none"]);
  const rent = rfRow(RF_CATS, recs, new Set(), "Rent");
  assert.deepEqual(rent.subs.map((s) => [s.name, s.kind]), [["Deposit", "orphan"]]);
});

test("recFilterRows: the no-sub row comes last, with name empty and key category + NUL", () => {
  const recs = [rfRec("Food", "Snacks"), rfRec("Food", "")];
  const food = rfRow(RF_CATS, recs, new Set(), "Food");
  assert.deepEqual(food.subs.map((s) => s.kind), ["sub", "sub", "orphan", "none"]);
  assert.deepEqual(food.subs[3], { name: "", key: "Food\u0000", on: false, kind: "none" });
});

test("recFilterRows: a missing subcategory field also makes the no-sub row", () => {
  const food = rfRow(RF_CATS, [{ category: "Food" }], new Set(), "Food");
  assert.equal(food.subs[food.subs.length - 1].kind, "none");
});

test("recFilterRows: no no-sub row when no record of that category has an empty sub", () => {
  const food = rfRow(RF_CATS, [rfRec("Food", "Coffee"), rfRec("Rent", "")], new Set(), "Food");
  assert.deepEqual(food.subs.map((s) => s.kind), ["sub", "sub"]);
});

test("recFilterRows: no no-sub row when the category has no real sub rows, even with no-sub records", () => {
  const recs = [rfRec("Rent", ""), rfRec("Travel", "")];
  assert.deepEqual(rfRow(RF_CATS, recs, new Set(), "Rent").subs, []);
  assert.deepEqual(rfRow(RF_CATS, recs, new Set(), "Travel").subs, []);
});

test("recFilterRows: a no-sub record of another category does not make the no-sub row", () => {
  const food = rfRow(RF_CATS, [rfRec("Rent", "")], new Set(), "Food");
  assert.deepEqual(food.subs.map((s) => s.kind), ["sub", "sub"]);
});

test("recFilterRows: an empty filter gives state off and every row off", () => {
  const food = rfRow(RF_CATS, [], new Set(), "Food");
  assert.equal(food.state, "off");
  assert.ok(food.subs.every((s) => s.on === false));
});

test("recFilterRows: a whole-category tick gives state on and every sub row on", () => {
  const rows = H.recFilterRows(RF_CATS, [rfRec("Food", "Snacks"), rfRec("Food", "")], new Set(["Food"]));
  const food = rows.find((r) => r.name === "Food");
  assert.equal(food.state, "on");
  assert.ok(food.subs.length === 4 && food.subs.every((s) => s.on === true));
  assert.equal(rows.find((r) => r.name === "Rent").state, "off");
});

test("recFilterRows: a sub tick gives state part and only that sub on", () => {
  const food = rfRow(RF_CATS, [], new Set(["Food\u0000lunch"]), "Food");
  assert.equal(food.state, "part");
  assert.deepEqual(food.subs.map((s) => s.on), [false, true]);
});

test("recFilterRows: state part also when the ticked key has no visible row", () => {
  const food = rfRow(RF_CATS, [], new Set(["Food\u0000gone", "Food\u0000"]), "Food");
  assert.equal(food.state, "part");
  assert.ok(food.subs.every((s) => s.on === false));
});

test("recFilterRows: a prefix-named category does not take another's keys", () => {
  const filter = new Set(["Food Court\u0000noodles"]);
  assert.equal(rfRow(RF_CATS, [], filter, "Food").state, "off");
  assert.equal(rfRow(RF_CATS, [], filter, "Food Court").state, "part");
  const whole = new Set(["Food"]);
  assert.equal(rfRow(RF_CATS, [], whole, "Food Court").state, "off");
});

test("recFilterRows: non-array cats or records are treated as empty", () => {
  assert.deepEqual(H.recFilterRows(null, [], new Set()), []);
  assert.deepEqual(H.recFilterRows(undefined, undefined, new Set()), []);
  assert.deepEqual(H.recFilterRows("x", {}, new Set()), []);
  const food = rfRow(RF_CATS, null, new Set(), "Food");
  assert.deepEqual(food.subs.map((s) => s.kind), ["sub", "sub"]);
});

test("recFilterRows: a filter that is not a Set counts as empty", () => {
  for (const f of [null, undefined, ["Food"], { Food: 1 }, "Food"]) {
    const food = rfRow(RF_CATS, [], f, "Food");
    assert.equal(food.state, "off");
    assert.ok(food.subs.every((s) => s.on === false));
  }
});

test("recFilterRows: does not mutate its inputs", () => {
  const cats = JSON.parse(JSON.stringify(RF_CATS));
  const recs = [rfRec("Food", "Snacks"), rfRec("Food", "")];
  const recsCopy = structuredClone(recs);
  const filter = new Set(["Food\u0000lunch"]);
  H.recFilterRows(cats, recs, filter);
  assert.deepEqual(cats, RF_CATS);
  assert.deepEqual(recs, recsCopy);
  assert.deepEqual([...filter], ["Food\u0000lunch"]);
});

// A Food row with Coffee, Lunch and an orphan Snacks, as the toggle tests see it.
const RF_RECS = [rfRec("Food", "Snacks")];
const toggleFrom = (filterKeys, name, key) => {
  const filter = new Set(filterKeys);
  const row = rfRow(RF_CATS, RF_RECS, filter, name);
  return H.recFilterToggle(filter, row, key);
};
const sorted = (set) => [...set].sort();

test("recFilterToggle: category tap from off ticks the whole category", () => {
  assert.deepEqual(sorted(toggleFrom([], "Food")), ["Food"]);
});

test("recFilterToggle: category tap from partial ticks the whole category and drops its sub keys", () => {
  const out = toggleFrom(["Food\u0000coffee", "Food\u0000stale"], "Food");
  assert.deepEqual(sorted(out), ["Food"]);
});

test("recFilterToggle: category tap from on unticks everything of that category", () => {
  assert.deepEqual(sorted(toggleFrom(["Food"], "Food")), []);
});

test("recFilterToggle: category tap leaves other categories' keys alone", () => {
  const others = ["Rent", "Food Court\u0000noodles"];
  assert.deepEqual(sorted(toggleFrom([...others], "Food")), sorted([...others, "Food"]));
  assert.deepEqual(sorted(toggleFrom([...others, "Food"], "Food")), sorted(others));
  assert.deepEqual(sorted(toggleFrom([...others, "Food\u0000coffee"], "Food")), sorted([...others, "Food"]));
});

test("recFilterToggle: category prefix names do not interfere (Food vs Food Court)", () => {
  const out = toggleFrom(["Food Court", "Food Court\u0000noodles", "Food\u0000lunch"], "Food");
  assert.deepEqual(sorted(out), ["Food", "Food Court", "Food Court\u0000noodles"]);
  const cleared = toggleFrom(["Food Court", "Food Court\u0000noodles", "Food"], "Food");
  assert.deepEqual(sorted(cleared), ["Food Court", "Food Court\u0000noodles"]);
  // and the other way round: tapping Food Court never touches Food's keys
  const row = rfRow(RF_CATS, [], new Set(["Food", "Food\u0000lunch"]), "Food Court");
  const out2 = H.recFilterToggle(new Set(["Food", "Food\u0000lunch"]), row);
  assert.deepEqual(sorted(out2), ["Food", "Food Court", "Food\u0000lunch"].sort());
});

test("recFilterToggle: sub tap while the whole category is ticked leaves the others ticked, the tapped one off", () => {
  const out = toggleFrom(["Food"], "Food", "Food\u0000coffee");
  assert.deepEqual(sorted(out), ["Food\u0000lunch", "Food\u0000snacks"]);
});

test("recFilterToggle: the whole-to-partial tap also keeps the no-sub row ticked", () => {
  const filter = new Set(["Food"]);
  const row = rfRow(RF_CATS, [rfRec("Food", "")], filter, "Food");
  const out = H.recFilterToggle(filter, row, "Food\u0000lunch");
  assert.deepEqual(sorted(out), ["Food\u0000", "Food\u0000coffee"]);
});

test("recFilterToggle: sub tap while whole, in a one-sub category, ends empty", () => {
  const filter = new Set(["Food Court"]);
  const row = rfRow(RF_CATS, [], filter, "Food Court");
  const out = H.recFilterToggle(filter, row, "Food Court\u0000noodles");
  assert.deepEqual(sorted(out), []);
});

test("recFilterToggle: sub tap from off ticks just that sub (category becomes partial)", () => {
  const out = toggleFrom([], "Food", "Food\u0000coffee");
  assert.deepEqual(sorted(out), ["Food\u0000coffee"]);
});

test("recFilterToggle: sub tap on a ticked sub unticks it", () => {
  const out = toggleFrom(["Food\u0000coffee", "Food\u0000lunch"], "Food", "Food\u0000coffee");
  assert.deepEqual(sorted(out), ["Food\u0000lunch"]);
});

test("recFilterToggle: ticking the last unticked visible sub collapses to the whole category", () => {
  const out = toggleFrom(["Food\u0000coffee", "Food\u0000snacks", "Food\u0000stale"], "Food", "Food\u0000lunch");
  assert.deepEqual(sorted(out), ["Food"]);
});

test("recFilterToggle: collapsing to whole leaves other categories' keys alone", () => {
  const out = toggleFrom(["Rent", "Food Court\u0000noodles", "Food\u0000coffee", "Food\u0000snacks"], "Food", "Food\u0000lunch");
  assert.deepEqual(sorted(out), sorted(["Rent", "Food Court\u0000noodles", "Food"]));
});

test("recFilterToggle: a one-sub category ticked via its sub collapses to the whole category", () => {
  const filter = new Set();
  const row = rfRow(RF_CATS, [], filter, "Food Court");
  assert.deepEqual(sorted(H.recFilterToggle(filter, row, "Food Court\u0000noodles")), ["Food Court"]);
});

test("recFilterToggle: a sub tap on a category with no sub rows toggles just that key", () => {
  const filter = new Set();
  const row = rfRow(RF_CATS, [], filter, "Rent");
  assert.deepEqual(sorted(H.recFilterToggle(filter, row, "Rent\u0000x")), ["Rent\u0000x"]);
});

test("recFilterToggle: key null behaves like a category tap", () => {
  assert.deepEqual(sorted(toggleFrom([], "Food", null)), ["Food"]);
  assert.deepEqual(sorted(toggleFrom(["Food"], "Food", undefined)), []);
});

test("recFilterToggle: returns a new Set and never mutates the input", () => {
  for (const [keys, key] of [[[], undefined], [["Food"], undefined], [["Food"], "Food\u0000coffee"], [["Food\u0000coffee"], "Food\u0000lunch"]]) {
    const filter = new Set(keys);
    const row = rfRow(RF_CATS, RF_RECS, filter, "Food");
    const rowCopy = JSON.parse(JSON.stringify(row));
    const out = H.recFilterToggle(filter, row, key);
    assert.ok(out instanceof Set);
    assert.notEqual(out, filter);
    assert.deepEqual([...filter], keys);
    assert.deepEqual(row, rowCopy);
  }
});

test("recFilterMatch: an empty filter and empty query pass every record", () => {
  assert.equal(H.recFilterMatch(rfRec("Food", "Coffee", "x"), new Set(), ""), true);
  assert.equal(H.recFilterMatch(rfRec("Food", "Coffee", "x"), new Set()), true);
});

test("recFilterMatch: a filter that is not a Set passes the category part", () => {
  assert.equal(H.recFilterMatch(rfRec("Food", ""), null, ""), true);
  assert.equal(H.recFilterMatch(rfRec("Food", ""), undefined, ""), true);
  assert.equal(H.recFilterMatch(rfRec("Food", ""), ["Rent"], ""), true);
});

test("recFilterMatch: a whole-category tick passes every sub of that category", () => {
  const f = new Set(["Food"]);
  assert.equal(H.recFilterMatch(rfRec("Food", "Coffee"), f, ""), true);
  assert.equal(H.recFilterMatch(rfRec("Food", ""), f, ""), true);
  assert.equal(H.recFilterMatch(rfRec("Food", "Anything"), f, ""), true);
});

test("recFilterMatch: a sub key passes only that sub, case-insensitive and trimmed", () => {
  const f = new Set(["Food\u0000coffee"]);
  assert.equal(H.recFilterMatch(rfRec("Food", "Coffee"), f, ""), true);
  assert.equal(H.recFilterMatch(rfRec("Food", "  COFFEE "), f, ""), true);
  assert.equal(H.recFilterMatch(rfRec("Food", "Lunch"), f, ""), false);
  assert.equal(H.recFilterMatch(rfRec("Food", ""), f, ""), false);
});

test("recFilterMatch: the no-sub key passes empty, blank and missing subs only", () => {
  const f = new Set(["Food\u0000"]);
  assert.equal(H.recFilterMatch(rfRec("Food", ""), f, ""), true);
  assert.equal(H.recFilterMatch(rfRec("Food", "  "), f, ""), true);
  assert.equal(H.recFilterMatch({ category: "Food" }, f, ""), true);
  assert.equal(H.recFilterMatch(rfRec("Food", "Coffee"), f, ""), false);
});

test("recFilterMatch: a record of another category is rejected", () => {
  const f = new Set(["Food", "Food\u0000coffee"]);
  assert.equal(H.recFilterMatch(rfRec("Rent", "Coffee"), f, ""), false);
  assert.equal(H.recFilterMatch(rfRec("Food Court", "Coffee"), f, ""), false);
});

test("recFilterMatch: notes are a case-insensitive substring, at any position", () => {
  const r = rfRec("Food", "", "Lunch with ALICE at the mall");
  assert.equal(H.recFilterMatch(r, new Set(), "alice"), true);
  assert.equal(H.recFilterMatch(r, new Set(), "LUNCH"), true);
  assert.equal(H.recFilterMatch(r, new Set(), "mall"), true);
  assert.equal(H.recFilterMatch(r, new Set(), "h with a"), true);
  assert.equal(H.recFilterMatch(r, new Set(), "bob"), false);
});

test("recFilterMatch: Thai text is a plain substring", () => {
  const r = rfRec("Salary", "", "เงินเดือนพี่สม · Split bill");
  assert.equal(H.recFilterMatch(r, new Set(), "พี่สม"), true);
  assert.equal(H.recFilterMatch(r, new Set(), "split"), true);
  assert.equal(H.recFilterMatch(r, new Set(), "พี่สมชาย"), false);
});

test("recFilterMatch: the query is trimmed; a blank query matches everything", () => {
  const r = rfRec("Food", "", "taxi home");
  assert.equal(H.recFilterMatch(r, new Set(), "  taxi  "), true);
  assert.equal(H.recFilterMatch(r, new Set(), "   "), true);
  assert.equal(H.recFilterMatch(r, new Set(), null), true);
  assert.equal(H.recFilterMatch(r, new Set(), "  bus "), false);
});

test("recFilterMatch: a record without notes fails any non-empty query but passes a blank one", () => {
  assert.equal(H.recFilterMatch({ category: "Food" }, new Set(), "x"), false);
  assert.equal(H.recFilterMatch({ category: "Food", notes: null }, new Set(), "x"), false);
  assert.equal(H.recFilterMatch({ category: "Food" }, new Set(), ""), true);
});

test("recFilterMatch: the query searches notes only, not category, sub or amount", () => {
  const r = { category: "Food", subcategory: "Coffee", amount: 123, notes: "morning" };
  assert.equal(H.recFilterMatch(r, new Set(), "food"), false);
  assert.equal(H.recFilterMatch(r, new Set(), "coffee"), false);
  assert.equal(H.recFilterMatch(r, new Set(), "123"), false);
});

test("recFilterMatch: category filter and notes query must both pass", () => {
  const f = new Set(["Food\u0000coffee"]);
  const r = rfRec("Food", "Coffee", "with Sam");
  assert.equal(H.recFilterMatch(r, f, "sam"), true);
  assert.equal(H.recFilterMatch(r, f, "alex"), false);
  assert.equal(H.recFilterMatch(rfRec("Food", "Lunch", "with Sam"), f, "sam"), false);
});

/* ============================================================ */
/* Card accent: normalizeCardAccent / cardAccentParts            */
/* ============================================================ */

test("normalizeCardAccent: each known value is kept", () => {
  assert.equal(H.normalizeCardAccent("none"), "none");
  assert.equal(H.normalizeCardAccent("stripe"), "stripe");
  assert.equal(H.normalizeCardAccent("badge"), "badge");
  assert.equal(H.normalizeCardAccent("ring"), "ring");
});

test("normalizeCardAccent: missing or unknown values become \"none\"", () => {
  assert.equal(H.normalizeCardAccent(undefined), "none");
  assert.equal(H.normalizeCardAccent(null), "none");
  assert.equal(H.normalizeCardAccent(""), "none");
  assert.equal(H.normalizeCardAccent("RING"), "none");
  assert.equal(H.normalizeCardAccent(" ring"), "none");
  assert.equal(H.normalizeCardAccent("zebra"), "none");
  assert.equal(H.normalizeCardAccent(5), "none");
  assert.equal(H.normalizeCardAccent({}), "none");
  assert.equal(H.normalizeCardAccent(["ring"]), "none");
});

const CA_OFF = { stripe: false, badge: false, ring: false, namePill: false, subTint: false };

test("cardAccentParts: none — nothing, with or without a sub", () => {
  assert.deepEqual(H.cardAccentParts("none", true), CA_OFF);
  assert.deepEqual(H.cardAccentParts("none", false), CA_OFF);
});

test("cardAccentParts: stripe — the stripe only, with or without a sub", () => {
  const want = { ...CA_OFF, stripe: true };
  assert.deepEqual(H.cardAccentParts("stripe", true), want);
  assert.deepEqual(H.cardAccentParts("stripe", false), want);
});

test("cardAccentParts: badge — the badge only, and only with a sub", () => {
  assert.deepEqual(H.cardAccentParts("badge", true), { ...CA_OFF, badge: true });
  assert.deepEqual(H.cardAccentParts("badge", false), CA_OFF);
});

test("cardAccentParts: ring — ring and sub tint with a sub, the name pill always", () => {
  assert.deepEqual(H.cardAccentParts("ring", true),
    { stripe: false, badge: false, ring: true, namePill: true, subTint: true });
  assert.deepEqual(H.cardAccentParts("ring", false),
    { stripe: false, badge: false, ring: false, namePill: true, subTint: false });
});

test("cardAccentParts: hasSub is truthiness (a sub name counts, \"\" / null / undefined don't)", () => {
  assert.deepEqual(H.cardAccentParts("badge", "Coffee"), { ...CA_OFF, badge: true });
  assert.deepEqual(H.cardAccentParts("badge", ""), CA_OFF);
  assert.deepEqual(H.cardAccentParts("badge", null), CA_OFF);
  assert.deepEqual(H.cardAccentParts("badge", undefined), CA_OFF);
  assert.equal(H.cardAccentParts("ring", "Coffee").ring, true);
});

test("cardAccentParts: an invalid or missing mode behaves as none", () => {
  assert.deepEqual(H.cardAccentParts("zebra", true), CA_OFF);
  assert.deepEqual(H.cardAccentParts("RING", true), CA_OFF);
  assert.deepEqual(H.cardAccentParts(undefined, true), CA_OFF);
  assert.deepEqual(H.cardAccentParts(null, false), CA_OFF);
});

test("cardAccentParts: every value is a real boolean", () => {
  ["none", "stripe", "badge", "ring", "zebra"].forEach((m) =>
    [true, false, "Coffee", ""].forEach((s) => {
      const p = H.cardAccentParts(m, s);
      assert.deepEqual(Object.keys(p).sort(), ["badge", "namePill", "ring", "stripe", "subTint"]);
      Object.values(p).forEach((v) => assert.equal(typeof v, "boolean"));
    })
  );
});

/* groupByDay / dayLabelPrefix */
test("groupByDay: groups by date in first-seen order, items in input order", () => {
  const list = [
    { id: 1, date: "2026-10-13" },
    { id: 2, date: "2026-10-12" },
    { id: 3, date: "2026-10-13" },
    { id: 4, date: "2026-10-11" },
    { id: 5, date: "2026-10-12" },
  ];
  const groups = H.groupByDay(list);
  assert.deepEqual(groups.map((g) => g.date), ["2026-10-13", "2026-10-12", "2026-10-11"]);
  assert.deepEqual(groups.map((g) => g.items.map((i) => i.id)), [[1, 3], [2, 5], [4]]);
  assert.equal(groups[0].items[0], list[0]);
});

test("groupByDay: skips null items and items whose date is not a string; does not mutate", () => {
  const good = { id: 1, date: "2026-10-13" };
  const list = [null, good, { id: 2 }, { id: 3, date: 20261013 }, undefined, { id: 4, date: null }];
  const copy = list.slice();
  assert.deepEqual(H.groupByDay(list), [{ date: "2026-10-13", items: [good] }]);
  assert.deepEqual(list, copy);
  assert.equal(list.length, 6);
});

test("groupByDay: a non-array (or empty array) gives []", () => {
  assert.deepEqual(H.groupByDay(undefined), []);
  assert.deepEqual(H.groupByDay(null), []);
  assert.deepEqual(H.groupByDay("2026-10-13"), []);
  assert.deepEqual(H.groupByDay({ length: 1, 0: { date: "2026-10-13" } }), []);
  assert.deepEqual(H.groupByDay([]), []);
});

test("dayLabelPrefix: Today when the date is today", () => {
  assert.equal(H.dayLabelPrefix("2026-10-13", "2026-10-13"), "Today");
});

test("dayLabelPrefix: Yesterday when the date is the day before today", () => {
  assert.equal(H.dayLabelPrefix("2026-10-12", "2026-10-13"), "Yesterday");
});

test("dayLabelPrefix: any other day (past or future) is blank", () => {
  assert.equal(H.dayLabelPrefix("2026-10-11", "2026-10-13"), "");
  assert.equal(H.dayLabelPrefix("2026-10-14", "2026-10-13"), "");
  assert.equal(H.dayLabelPrefix("2025-10-12", "2026-10-13"), "");
});

test("dayLabelPrefix: yesterday crosses a month boundary", () => {
  assert.equal(H.dayLabelPrefix("2026-02-28", "2026-03-01"), "Yesterday");
  assert.equal(H.dayLabelPrefix("2026-02-29", "2026-03-01"), "");
});

test("dayLabelPrefix: yesterday of 1 March in a leap year is 29 February", () => {
  assert.equal(H.dayLabelPrefix("2024-02-29", "2024-03-01"), "Yesterday");
  assert.equal(H.dayLabelPrefix("2024-02-28", "2024-03-01"), "");
});

test("dayLabelPrefix: yesterday crosses a year boundary", () => {
  assert.equal(H.dayLabelPrefix("2025-12-31", "2026-01-01"), "Yesterday");
  assert.equal(H.dayLabelPrefix("2026-12-31", "2026-01-01"), "");
});

test("dayLabelPrefix: malformed or non-string inputs give blank", () => {
  assert.equal(H.dayLabelPrefix("2026-10-13", "13/10/2026"), "");
  assert.equal(H.dayLabelPrefix("2026-10-13", "2026-1-13"), "");
  assert.equal(H.dayLabelPrefix("2026-10-13", ""), "");
  assert.equal(H.dayLabelPrefix("2026-10-13", undefined), "");
  assert.equal(H.dayLabelPrefix("2026-10-13", 20261013), "");
  assert.equal(H.dayLabelPrefix("13/10/2026", "2026-10-13"), "");
  assert.equal(H.dayLabelPrefix(undefined, "2026-10-13"), "");
  assert.equal(H.dayLabelPrefix(null, null), "");
  assert.equal(H.dayLabelPrefix("2026-10-13T00:00", "2026-10-13"), "");
});

/* ============================================================ */
/* reconcileRenames — prototype names, untouched items (v102)    */
/* ============================================================ */

test("reconcileRenames: a sub literally named constructor/toString/__proto__ doesn't throw and stays as typed", () => {
  const oldS = settings({ expense: [{ id: "c1", name: "Food", subs: [{ id: "s1", name: "Lunch" }] }] });
  const newS = settings({ expense: [{ id: "c1", name: "Meals", subs: [{ id: "s1", name: "Lunch" }] }] });
  const records = [
    { type: "expense", category: "Food", subcategory: "constructor" },
    { type: "expense", category: "Food", subcategory: "toString" },
    { type: "expense", category: "Food", subcategory: "__proto__" },
    { type: "expense", category: "Food", subcategory: "hasOwnProperty" },
  ];
  H.reconcileRenames(oldS, newS, records);
  assert.deepEqual(records.map((r) => r.category + "/" + r.subcategory),
    ["Meals/constructor", "Meals/toString", "Meals/__proto__", "Meals/hasOwnProperty"]);
});

test("reconcileRenames: a category whose id is a prototype name still renames its own subs only", () => {
  const oldS = settings({ expense: [{ id: "constructor", name: "Food", subs: [{ id: "s1", name: "Lunch" }] }] });
  const newS = settings({ expense: [{ id: "constructor", name: "Food", subs: [{ id: "s1", name: "Brunch" }] }] });
  const records = [
    { type: "expense", category: "Food", subcategory: "Lunch" },
    { type: "expense", category: "Food", subcategory: "toString" },
  ];
  H.reconcileRenames(oldS, newS, records);
  assert.deepEqual(records.map((r) => r.subcategory), ["Brunch", "toString"]);
});

test("reconcileRenames: unmatched, deleted and legacy names stay byte-for-byte during a rename elsewhere", () => {
  const oldS = settings({ expense: [
    { id: "c1", name: "Food", subs: [{ id: "s1", name: "Lunch" }, { id: "s2", name: "Gone" }] },
    { id: "c2", name: "Deleted", subs: [] },
  ] });
  const newS = settings({ expense: [
    { id: "c1", name: "Meals", subs: [{ id: "s1", name: "Midday" }] }, // s2 deleted
  ] }); // c2 deleted
  const records = [
    { type: "expense", category: "  Legacy Cat ", subcategory: " Old Sub" },
    { type: "expense", category: "Deleted", subcategory: "Whatever " },
    { type: "expense", category: "Food", subcategory: "  gone " },
    { type: "expense", category: "Food", subcategory: "Never Existed" },
  ];
  const rules = [{ type: "expense", category: "deleted ", subcategory: "" }];
  const before = JSON.stringify({ records, rules });
  H.reconcileRenames(oldS, newS, records, rules);
  // Only the category of the two "Food" items moves; every other string is untouched.
  assert.equal(records[0].category, "  Legacy Cat ");
  assert.equal(records[0].subcategory, " Old Sub");
  assert.equal(records[1].category, "Deleted");
  assert.equal(records[1].subcategory, "Whatever ");
  assert.equal(records[2].category, "Meals");
  assert.equal(records[2].subcategory, "  gone ");
  assert.equal(records[3].category, "Meals");
  assert.equal(records[3].subcategory, "Never Existed");
  assert.deepEqual(rules, [{ type: "expense", category: "deleted ", subcategory: "" }]);
  assert.notEqual(JSON.stringify({ records, rules }), before); // sanity: something did change
});

test("reconcileRenames: matching-but-untouched items keep their exact casing and whitespace", () => {
  const oldS = settings({ expense: [
    { id: "c1", name: "Food", subs: [{ id: "s1", name: "Lunch" }, { id: "s2", name: "Dinner" }] },
    { id: "c2", name: "Travel", subs: [{ id: "s3", name: "Taxi" }] },
  ] });
  const newS = settings({ expense: [
    { id: "c1", name: "Food", subs: [{ id: "s1", name: "Midday" }, { id: "s2", name: "Dinner" }] },
    { id: "c2", name: "Travel", subs: [{ id: "s3", name: "Taxi" }] },
  ] });
  const records = [
    { type: "expense", category: " fOOd ", subcategory: "  DINNER" }, // matches, nothing renamed
    { type: "expense", category: "travel", subcategory: "taxi " },     // other category, untouched
    { type: "expense", category: " fOOd ", subcategory: "lunch" },     // sub renamed, category kept as typed
  ];
  H.reconcileRenames(oldS, newS, records);
  assert.deepEqual(records, [
    { type: "expense", category: " fOOd ", subcategory: "  DINNER" },
    { type: "expense", category: "travel", subcategory: "taxi " },
    { type: "expense", category: " fOOd ", subcategory: "Midday" },
  ]);
});

/* ============================================================ */
/* Money amounts (v102): cent rounding, limit, tiny conversions  */
/* ============================================================ */

test("roundCents: rounds to cents, never returns -0", () => {
  assert.equal(H.roundCents(12.345), 12.35);
  assert.equal(H.roundCents(12.344), 12.34);
  assert.equal(H.roundCents(1.005), 1); // binary 1.00499… like Math.round(x*100)
  assert.ok(Object.is(H.roundCents(-0.004), 0));
  assert.ok(Number.isNaN(H.roundCents(NaN)));
  assert.equal(H.roundCents(1e307), Infinity); // overflows; checkAmount calls it too large
});

test("MAX_AMOUNT is 999,999,999,999.99", () => {
  assert.equal(H.MAX_AMOUNT, 999999999999.99);
});

test("checkAmount: records allow 0, round before the checks", () => {
  assert.deepEqual(H.checkAmount(0), { amount: 0, error: null });
  assert.deepEqual(H.checkAmount(12.345), { amount: 12.35, error: null });
  assert.deepEqual(H.checkAmount(-0.004), { amount: 0, error: null }); // rounds to 0 first
  assert.equal(H.checkAmount(-0.01).error, "invalid");
  assert.equal(H.checkAmount(NaN).error, "invalid");
  assert.equal(H.checkAmount(-Infinity).error, "invalid");
});

test("checkAmount: positive mode (debts, rules) rejects what rounds to 0", () => {
  assert.equal(H.checkAmount(0, { positive: true }).error, "invalid");
  assert.equal(H.checkAmount(0.004, { positive: true }).error, "invalid");
  assert.deepEqual(H.checkAmount(0.005, { positive: true }), { amount: 0.01, error: null });
  assert.deepEqual(H.checkAmount(10.126, { positive: true }), { amount: 10.13, error: null });
});

test("checkAmount: the limit is 999,999,999,999.99 after rounding", () => {
  assert.deepEqual(H.checkAmount(999999999999.99), { amount: 999999999999.99, error: null });
  assert.deepEqual(H.checkAmount(999999999999.994, { positive: true }), { amount: 999999999999.99, error: null });
  assert.equal(H.checkAmount(999999999999.996).error, "too-large");
  assert.equal(H.checkAmount(1e12).error, "too-large");
  assert.equal(H.checkAmount(1.8e306).error, "too-large"); // used to overflow and be stored as 0
  assert.equal(H.checkAmount(Infinity).error, "too-large");
  assert.equal(H.checkAmount(Infinity, { positive: true }).error, "too-large");
});

test("tooSmallToConvertError: a successful conversion to 0 is blocked with the default currency", () => {
  const msg = "This amount is too small to convert to THB.";
  assert.equal(H.tooSmallToConvertError(
    { amount: 0.01, currency: "JPY", convertedAmount: 0, convertedCurrency: "THB", rate: 0.22 }, "THB"), msg);
  assert.equal(H.tooSmallToConvertError(
    { amount: 0.01, currency: "JPY", convertedAmount: 0, convertedCurrency: "USD" }, "USD"),
    "This amount is too small to convert to USD.");
});

test("tooSmallToConvertError: anything else goes ahead", () => {
  // converts to at least a cent
  assert.equal(H.tooSmallToConvertError(
    { amount: 1, currency: "JPY", convertedAmount: 0.22, convertedCurrency: "THB" }, "THB"), "");
  // no rate (offline): saved as rate-unavailable, not blocked here
  assert.equal(H.tooSmallToConvertError({ amount: 0.01, currency: "JPY", rateUnavailable: true }, "THB"), "");
  // already in the default currency
  assert.equal(H.tooSmallToConvertError({ amount: 0.01, currency: "THB" }, "THB"), "");
  // a zero amount isn't "too small to convert"
  assert.equal(H.tooSmallToConvertError(
    { amount: 0, currency: "JPY", convertedAmount: 0, convertedCurrency: "THB" }, "THB"), "");
  // converted to a different (old) default
  assert.equal(H.tooSmallToConvertError(
    { amount: 0.01, currency: "JPY", convertedAmount: 0, convertedCurrency: "USD" }, "THB"), "");
  assert.equal(H.tooSmallToConvertError(null, "THB"), "");
});

test("reconcileRenames: a main, a sub and ids literally named __proto__ rename like any other name", () => {
  const oldS = settings({ expense: [
    { id: "c1", name: "__proto__", subs: [{ id: "s1", name: "Lunch" }] },
    { id: "c2", name: "Food", subs: [{ id: "s2", name: "__proto__" }] },
    { id: "__proto__", name: "Travel", subs: [{ id: "__proto__", name: "Taxi" }] },
  ] });
  const newS = settings({ expense: [
    { id: "c1", name: "Proto1", subs: [{ id: "s1", name: "Lunch" }] },
    { id: "c2", name: "Food", subs: [{ id: "s2", name: "Proto2" }] },
    { id: "__proto__", name: "Trips", subs: [{ id: "__proto__", name: "Cab" }] },
  ] });
  const records = [
    { type: "expense", category: "__proto__", subcategory: "Lunch" },
    { type: "expense", category: "Food", subcategory: "__proto__" },
    { type: "expense", category: "Travel", subcategory: "Taxi" },
    { type: "expense", category: "Food", subcategory: "constructor" },
  ];
  H.reconcileRenames(oldS, newS, records);
  assert.deepEqual(records.map((r) => r.category + "/" + r.subcategory),
    ["Proto1/Lunch", "Food/Proto2", "Trips/Cab", "Food/constructor"]);
});

/* ============================================================ */
/* New / edited row flash (v102)                                 */
/* ============================================================ */

test("flashRequest: cleans ids (strings only, no blanks, de-duplicated)", () => {
  const f = H.flashRequest(["r1", "", null, 5, "r1", "r2"], "new", "records");
  assert.deepEqual(f, { ids: ["r1", "r2"], kind: "new", scope: "records", personIds: [] });
});

test("flashRequest: null when there is nothing to find", () => {
  assert.equal(H.flashRequest([], "new", "records"), null);
  assert.equal(H.flashRequest(undefined, "edit", "debts", [""]), null);
  assert.equal(H.flashRequest(null), null);
});

test("flashRequest: kind is edit or new, scope is debts or records", () => {
  assert.equal(H.flashRequest(["a"], "edit", "debts").kind, "edit");
  assert.equal(H.flashRequest(["a"], "debts").kind, "new");
  assert.equal(H.flashRequest(["a"], "whatever", "x").scope, "records");
  assert.equal(H.flashRequest(["a"], "new", "debts").scope, "debts");
  assert.deepEqual(H.flashRequest(["d1", "d2"], "new", "debts", ["p1", "p1"]).personIds, ["p1"]);
});

test("flashTarget: MuniTrakr — dashboard Recent or Records page only", () => {
  const f = H.flashRequest(["r1"], "new", "records");
  assert.deepEqual(H.flashTarget(f, { scope: "records", view: "dashboard", mode: "finance" }),
    { list: "dashRecordsList", key: "id", ids: ["r1"], kind: "new" });
  assert.deepEqual(H.flashTarget(f, { scope: "records", view: "records", mode: "finance" }),
    { list: "bulkList", key: "id", ids: ["r1"], kind: "new" });
  for (const view of ["summary", "settings", "catedit"])
    assert.equal(H.flashTarget(f, { scope: "records", view, mode: "finance" }), null);
  assert.equal(H.flashTarget(f, { scope: "records", view: "dashboard", mode: "debt" }), null);
});

test("flashTarget: a consumer of the other scope plays nothing", () => {
  const rec = H.flashRequest(["r1"], "new", "records");
  const dbt = H.flashRequest(["d1"], "new", "debts", ["p1"]);
  assert.equal(H.flashTarget(rec, { scope: "debts", view: "dashboard", mode: "debt" }), null);
  assert.equal(H.flashTarget(dbt, { scope: "records", view: "dashboard", mode: "finance" }), null);
  assert.equal(H.flashTarget(null, { scope: "records", view: "dashboard", mode: "finance" }), null);
});

test("flashTarget: DebtTrakr — person card glows on the dashboard, rows elsewhere", () => {
  const add = H.flashRequest(["d1", "d2"], "new", "debts", ["p1"]);
  assert.deepEqual(H.flashTarget(add, { scope: "debts", view: "dashboard", mode: "debt" }),
    { list: "dbtPersonList", key: "personId", ids: ["p1"], kind: "edit" });
  assert.deepEqual(H.flashTarget(add, { scope: "debts", view: "person-history", mode: "debt" }),
    { list: "phList", key: "id", ids: ["d1", "d2"], kind: "new" });
  const edit = H.flashRequest(["d1"], "edit", "debts", ["p1"]);
  assert.deepEqual(H.flashTarget(edit, { scope: "debts", view: "debt-records", mode: "debt" }),
    { list: "dbtRecList", key: "id", ids: ["d1"], kind: "edit" });
  assert.equal(H.flashTarget(H.flashRequest(["d1"], "new", "debts"),
    { scope: "debts", view: "dashboard", mode: "debt" }), null); // no person: nothing
  assert.equal(H.flashTarget(add, { scope: "debts", view: "settings", mode: "debt" }), null);
  assert.equal(H.flashTarget(add, { scope: "debts", view: "person-history", mode: "finance" }), null);
});

test("flashTarget: returns copies (the request is not shared)", () => {
  const f = H.flashRequest(["r1"], "new", "records");
  const t = H.flashTarget(f, { scope: "records", view: "records", mode: "finance" });
  t.ids.push("x");
  assert.deepEqual(f.ids, ["r1"]);
});

test("flashClass: slide + glow for new, glow only for edits and reduced motion", () => {
  assert.equal(H.flashClass("new", false), "rec-flash-new");
  assert.equal(H.flashClass("new", true), "rec-flash-glow");
  assert.equal(H.flashClass("edit", false), "rec-flash-glow");
  assert.equal(H.flashClass("edit", true), "rec-flash-glow");
});

test("flashNeedsScroll: only when the row is not wholly inside the band", () => {
  const band = { top: 120, bottom: 700 };
  assert.equal(H.flashNeedsScroll({ top: 130, bottom: 200 }, band), false);
  assert.equal(H.flashNeedsScroll({ top: 120, bottom: 700 }, band), false);
  assert.equal(H.flashNeedsScroll({ top: 100, bottom: 170 }, band), true); // under the bar/label
  assert.equal(H.flashNeedsScroll({ top: 660, bottom: 730 }, band), true); // behind the dock
  assert.equal(H.flashNeedsScroll({ top: 900, bottom: 970 }, band), true);
});

/* ---------- Sheet and drag-handle accessibility (v102) ---------- */

test("focusTrapStep: wraps at both ends, enters from outside, -1 when nothing to focus", () => {
  assert.equal(H.focusTrapStep(3, 0, false), 1);
  assert.equal(H.focusTrapStep(3, 2, false), 0); // last → first
  assert.equal(H.focusTrapStep(3, 0, true), 2);  // first → last
  assert.equal(H.focusTrapStep(3, 1, true), 0);
  assert.equal(H.focusTrapStep(3, -1, false), 0); // container / outside → first
  assert.equal(H.focusTrapStep(3, -1, true), 2);  // container / outside → last
  assert.equal(H.focusTrapStep(3, 7, false), 0);
  assert.equal(H.focusTrapStep(1, 0, false), 0);
  assert.equal(H.focusTrapStep(1, 0, true), 0);
  assert.equal(H.focusTrapStep(0, -1, false), -1);
  assert.equal(H.focusTrapStep(0, -1, true), -1);
});

test("topSheetIndex: the open sheet with the highest z, later in the page wins ties", () => {
  assert.equal(H.topSheetIndex([]), -1);
  assert.equal(H.topSheetIndex([{ open: false, z: 20 }, { open: false, z: 20 }]), -1);
  assert.equal(H.topSheetIndex([{ open: true, z: 20 }, { open: false, z: 20 }]), 0);
  assert.equal(H.topSheetIndex([{ open: true, z: 20 }, { open: true, z: 20 }]), 1);
  assert.equal(H.topSheetIndex([{ open: true, z: 30 }, { open: true, z: 20 }]), 0);
  assert.equal(H.topSheetIndex([{ open: true, z: 20 }, { open: true, z: 20 }, { open: false, z: 99 }]), 1);
  assert.equal(H.topSheetIndex([{ open: true }, null, { open: true }]), 2); // missing z = 0
});

test("reorderStep: ArrowUp/ArrowDown move one place and stop at the ends", () => {
  assert.equal(H.reorderStep(2, 5, "ArrowUp"), 1);
  assert.equal(H.reorderStep(2, 5, "ArrowDown"), 3);
  assert.equal(H.reorderStep(0, 5, "ArrowUp"), 0);
  assert.equal(H.reorderStep(4, 5, "ArrowDown"), 4);
  assert.equal(H.reorderStep(2, 5, "ArrowLeft"), 2);
  assert.equal(H.reorderStep(2, 5, "Enter"), 2);
  assert.equal(H.reorderStep(-1, 5, "ArrowDown"), -1); // not in the list: no move
  assert.equal(H.reorderStep(0, 1, "ArrowDown"), 0);
});

test("moveItem: moves one item in place, keeping the others in order", () => {
  const a = ["A", "B", "C", "D"];
  assert.equal(H.moveItem(a, 1, 2), a);
  assert.deepEqual(a, ["A", "C", "B", "D"]);
  H.moveItem(a, 3, 0);
  assert.deepEqual(a, ["D", "A", "C", "B"]);
  H.moveItem(a, 2, 2);
  assert.deepEqual(a, ["D", "A", "C", "B"]);
  H.moveItem(a, 9, 0); // out of range: unchanged
  assert.deepEqual(a, ["D", "A", "C", "B"]);
});

test("isTextEntry: fields that bring up the phone keyboard or a picker", () => {
  assert.equal(H.isTextEntry("INPUT", "text"), true);
  assert.equal(H.isTextEntry("input", ""), true); // no type = text
  assert.equal(H.isTextEntry("INPUT", "number"), true);
  assert.equal(H.isTextEntry("INPUT", "date"), true);
  assert.equal(H.isTextEntry("TEXTAREA", ""), true);
  assert.equal(H.isTextEntry("SELECT", ""), true);
  assert.equal(H.isTextEntry("DIV", "", true), true); // contenteditable
  ["button", "submit", "reset", "checkbox", "radio", "range", "color", "file", "image", "hidden"]
    .forEach((t) => assert.equal(H.isTextEntry("INPUT", t), false, t));
  assert.equal(H.isTextEntry("BUTTON", "button"), false);
  assert.equal(H.isTextEntry("DIV", ""), false);
});

test("index.html: every sheet is a labelled, focusable dialog with one Escape control (none on the drive check)", () => {
  const fs = require("fs");
  const path = require("path");
  const html = fs.readFileSync(path.join(__dirname, "../public/index.html"), "utf8");
  const overlays = html.split('class="modal-overlay').slice(1);
  assert.equal(overlays.length, 13);
  overlays.forEach((chunk) => {
    const body = chunk.split('class="modal-overlay')[0];
    const card = /<div class="modal[^"]*"([^>]*)>/.exec(body);
    assert.ok(card, "has a .modal card");
    const attrs = card[1];
    assert.match(attrs, /role="dialog"/);
    assert.match(attrs, /aria-modal="true"/);
    assert.match(attrs, /tabindex="-1"/);
    const lab = /aria-labelledby="([^"]+)"/.exec(attrs);
    assert.ok(lab, "aria-labelledby");
    assert.match(body, new RegExp('<h3 id="' + lab[1] + '"'), lab[1] + " is the sheet's title");
    const closers = body.match(/<button[^>]*data-sheet-close[^>]*>/g) || [];
    // The Drive connect check is a forced choice whose Cancel disconnects
    // Drive: Escape must do nothing there, so it has no Escape control.
    const want = lab[1] === "driveCheckTitle" ? 0 : 1;
    assert.equal(closers.length, want, want + " data-sheet-close in " + lab[1]);
  });
  // Icon-only ✕ buttons all have an accessible name.
  (html.match(/<button[^>]*>✕<\/button>/g) || []).forEach((b) =>
    assert.match(b, /aria-label="[^"]+"/, b));
});
