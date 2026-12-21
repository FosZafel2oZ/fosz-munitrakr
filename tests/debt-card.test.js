const { test, assert } = require("./_lib");
const C = require("../public/debt-card");
C.setNumLocale("en-US"); // fmtNum otherwise follows the machine locale

function model(o) {
  return C.debtCardModel(Object.assign({
    debt: { type: "lend", amount: 450, currency: "THB", date: "2026-07-21", notes: "" },
    personName: "Boat",
    userName: "Bill",
    defaultCurrency: "THB",
    balanceBefore: 0,
    language: "en",
  }, o));
}

test("debtCardModel: lend reads as they-borrowed-from-me and points out", () => {
  const m = model({});
  assert.equal(m.tagSentence, "Boat borrowed from Bill");
  assert.equal(m.direction, "out");
});

test("debtCardModel: borrow reads as I-borrowed and points in", () => {
  const m = model({ debt: { type: "borrow", amount: 450, currency: "THB", date: "2026-07-21" } });
  assert.equal(m.tagSentence, "Bill borrowed from Boat");
  assert.equal(m.direction, "in");
});

test("debtCardModel: paid-back and pay-back carry their own sentences and directions", () => {
  const back = model({ debt: { type: "paid-back", amount: 100, currency: "THB", date: "2026-07-21" } });
  assert.equal(back.tagSentence, "Boat paid back to Bill");
  assert.equal(back.direction, "in");
  const pay = model({ debt: { type: "pay-back", amount: 100, currency: "THB", date: "2026-07-21" } });
  assert.equal(pay.tagSentence, "Bill paid back to Boat");
  assert.equal(pay.direction, "out");
});

test("debtCardModel: Thai switches every label and the sentence", () => {
  const m = model({ language: "th" });
  assert.equal(m.tagSentence, "Boat ยืมเงินจาก Bill");
  assert.equal(m.notesLabel, "โน้ต");
  assert.equal(m.outstandingLabel, "ยอดคงค้าง");
  assert.equal(m.settledLabel, "เคลียร์แล้ว");
});

test("debtCardModel: amount and currency are separate fields", () => {
  const m = model({ debt: { type: "lend", amount: 4162.37, currency: "THB", date: "2026-07-21" } });
  assert.equal(m.amountText, "4,162.37");
  assert.equal(m.currencyText, "THB");
});

test("debtCardModel: converted line only when the currency differs", () => {
  assert.equal(model({}).convertedText, null);
  const m = model({
    debt: { type: "lend", amount: 450, currency: "USD", date: "2026-07-21",
            convertedAmount: 15750, convertedCurrency: "THB", rate: 35 },
  });
  assert.equal(m.convertedText, "≈ 15,750 THB @ 35");
});

test("debtCardModel: no math line on the first record of a cycle", () => {
  const m = model({ balanceBefore: 0 });
  assert.equal(m.mathText, null);
  assert.equal(m.totalText, "450");
});

test("debtCardModel: math line adds when the balance grows", () => {
  const m = model({ balanceBefore: 3712.37 });
  assert.equal(m.mathText, "3,712.37 + 450");
  assert.equal(m.totalText, "4,162.37");
});

test("debtCardModel: math line subtracts when the balance shrinks", () => {
  const m = model({
    debt: { type: "paid-back", amount: 712.37, currency: "THB", date: "2026-07-21" },
    balanceBefore: 4162.37,
  });
  assert.equal(m.mathText, "4,162.37 − 712.37");
  assert.equal(m.totalText, "3,450");
});

test("debtCardModel: settled only when a non-zero balance lands on zero", () => {
  const settled = model({
    debt: { type: "paid-back", amount: 4162.37, currency: "THB", date: "2026-07-21" },
    balanceBefore: 4162.37,
  });
  assert.equal(settled.isSettled, true);
  assert.equal(settled.totalText, "0");
  assert.equal(model({ balanceBefore: 0 }).isSettled, false);
});

test("debtCardModel: notes collapse to one line, blank notes are null", () => {
  assert.equal(model({}).notesText, null);
  const m = model({
    debt: { type: "lend", amount: 450, currency: "THB", date: "2026-07-21",
            notes: "  ค่าตั๋วหนัง\nSplit bill —  total 900  " },
  });
  assert.equal(m.notesText, "ค่าตั๋วหนัง Split bill — total 900");
});

test("debtCardModel: Thai repayment sentences name both sides", () => {
  const back = model({
    debt: { type: "paid-back", amount: 100, currency: "THB", date: "2026-07-21" },
    language: "th",
  });
  assert.equal(back.tagSentence, "Boat คืนเงินให้ Bill");
  const pay = model({
    debt: { type: "pay-back", amount: 100, currency: "THB", date: "2026-07-21" },
    language: "th",
  });
  assert.equal(pay.tagSentence, "Bill คืนเงินให้ Boat");
  const borrow = model({
    debt: { type: "borrow", amount: 100, currency: "THB", date: "2026-07-21" },
    language: "th",
  });
  assert.equal(borrow.tagSentence, "Bill ยืมเงินจาก Boat");
});

test("debtCardModel: running balance uses the converted amount, not the raw one", () => {
  const m = model({
    debt: { type: "lend", amount: 450, currency: "USD", date: "2026-07-21",
            convertedAmount: 15750, convertedCurrency: "THB", rate: 35 },
    balanceBefore: 1000,
  });
  assert.equal(m.amountText, "450");
  assert.equal(m.currencyText, "USD");
  assert.equal(m.mathText, "1,000 + 15,750");
  assert.equal(m.totalText, "16,750");
  assert.equal(m.totalCurrency, "THB");
});

test("debtCardModel: money shows no decimals when whole, exactly two when not", () => {
  assert.equal(model({ debt: { type: "lend", amount: 450, currency: "THB", date: "2026-07-21" } }).amountText, "450");
  assert.equal(model({ debt: { type: "lend", amount: 1234567.89, currency: "THB", date: "2026-07-21" } }).amountText, "1,234,567.89");
  // A trailing-zero cent must survive — "11,111,111.1" would be wrong.
  const m = model({
    debt: { type: "lend", amount: 1234567.89, currency: "THB", date: "2026-07-21" },
    balanceBefore: 9876543.21,
  });
  assert.equal(m.totalText, "11,111,111.10");
  assert.equal(m.mathText, "9,876,543.21 + 1,234,567.89");
});

function stmt(o) {
  return C.statementModel(Object.assign({
    debts: [],
    personName: "Boat",
    userName: "Bill",
    defaultCurrency: "THB",
    balanceAfter: 0,
    language: "en",
  }, o));
}

test("statementModel: rows come out oldest-first (date, then createdAt for same-day ties)", () => {
  const m = stmt({
    debts: [
      { type: "lend", amount: 100, currency: "THB", date: "2026-09-10", createdAt: 3 },
      { type: "lend", amount: 50, currency: "THB", date: "2026-09-05", createdAt: 2 },
      { type: "lend", amount: 20, currency: "THB", date: "2026-09-05", createdAt: 1 },
    ],
  });
  assert.deepEqual(m.rows.map((r) => r.amountText), ["20", "50", "100"]);
});

test("statementModel: EN kindText for all four types", () => {
  const types = ["lend", "paid-back", "borrow", "pay-back"];
  const m = stmt({
    debts: types.map((type, i) => ({ type, amount: 10, currency: "THB", date: "2026-09-0" + (i + 1) })),
  });
  assert.deepEqual(m.rows.map((r) => r.kindText), [
    "Boat borrowed", "Boat paid back", "Bill borrowed", "Bill paid back",
  ]);
});

test("statementModel: TH kindText for all four types", () => {
  const types = ["lend", "paid-back", "borrow", "pay-back"];
  const m = stmt({
    language: "th",
    debts: types.map((type, i) => ({ type, amount: 10, currency: "THB", date: "2026-09-0" + (i + 1) })),
  });
  assert.deepEqual(m.rows.map((r) => r.kindText), [
    "Boat ยืม", "Boat คืน", "Bill ยืม", "Bill คืน",
  ]);
});

test("statementModel: EN row date and the four rangeText shapes", () => {
  assert.equal(
    stmt({ debts: [{ type: "lend", amount: 10, currency: "THB", date: "2026-09-07" }] }).rows[0].dateText,
    "7 Sep"
  );

  // same day
  assert.equal(
    stmt({ debts: [{ type: "lend", amount: 10, currency: "THB", date: "2026-09-22" }] }).rangeText,
    "22 Sep 2026"
  );

  // same month + year
  assert.equal(
    stmt({ debts: [
      { type: "lend", amount: 10, currency: "THB", date: "2026-09-07" },
      { type: "lend", amount: 10, currency: "THB", date: "2026-09-22" },
    ] }).rangeText,
    "7 – 22 Sep 2026"
  );

  // same year, different month
  assert.equal(
    stmt({ debts: [
      { type: "lend", amount: 10, currency: "THB", date: "2026-08-28" },
      { type: "lend", amount: 10, currency: "THB", date: "2026-09-22" },
    ] }).rangeText,
    "28 Aug – 22 Sep 2026"
  );

  // different years
  assert.equal(
    stmt({ debts: [
      { type: "lend", amount: 10, currency: "THB", date: "2025-12-28" },
      { type: "lend", amount: 10, currency: "THB", date: "2026-01-03" },
    ] }).rangeText,
    "28 Dec 2025 – 3 Jan 2026"
  );
});

test("statementModel: TH row date, same-month range, pill and countText", () => {
  const one = stmt({
    language: "th",
    debts: [{ type: "lend", amount: 10, currency: "THB", date: "2026-09-07" }],
  });
  assert.equal(one.rows[0].dateText, "7 ก.ย.");
  assert.equal(one.pill, "สรุปรายการ");

  const range = stmt({
    language: "th",
    debts: [
      { type: "lend", amount: 10, currency: "THB", date: "2026-09-07" },
      { type: "lend", amount: 10, currency: "THB", date: "2026-09-22" },
    ],
  });
  assert.equal(range.rangeText, "7 – 22 ก.ย. 2026");

  const seven = stmt({
    language: "th",
    debts: Array.from({ length: 7 }, (_, i) => ({
      type: "lend", amount: 10, currency: "THB", date: "2026-09-0" + (i + 1),
    })),
  });
  assert.equal(seven.countText, "7 รายการ");
});

test("statementModel: subtotal appears for every all-counted selection, mixed directions included", () => {
  const allLend = stmt({
    debts: [
      { type: "lend", amount: 100, currency: "THB", date: "2026-09-01" },
      { type: "lend", amount: 50, currency: "THB", date: "2026-09-02" },
    ],
  });
  assert.equal(allLend.subtotalText, "150");
  assert.equal(allLend.subtotalLabel, "Total of 2 records");
  assert.equal(allLend.subtotalMathText, "100 + 50");
  assert.equal(allLend.subtotalDirection, "out");

  const mixed = stmt({
    debts: [
      { type: "lend", amount: 100, currency: "THB", date: "2026-09-01" },
      { type: "paid-back", amount: 50, currency: "THB", date: "2026-09-02" },
    ],
  });
  assert.equal(mixed.subtotalText, "50");
  assert.equal(mixed.subtotalLabel, "Total of 2 records");
  assert.equal(mixed.subtotalMathText, "100 − 50");
  assert.equal(mixed.subtotalDirection, "out");
});

test("statementModel: Bill's example — lend 399.50, paid back 342.50 (Thai)", () => {
  const m = stmt({
    language: "th",
    debts: [
      { type: "lend", amount: 399.5, currency: "THB", date: "2026-10-09", createdAt: 1 },
      { type: "paid-back", amount: 342.5, currency: "THB", date: "2026-10-09", createdAt: 2 },
    ],
    balanceAfter: 3596.43,
  });
  assert.equal(m.subtotalLabel, "รวม 2 รายการ");
  assert.equal(m.subtotalMathText, "399.50 − 342.50");
  assert.equal(m.subtotalText, "57");
  assert.equal(m.subtotalDirection, "out");
  assert.equal(m.mathText, "3,539.43 + 57");
});

test("statementModel: three records — larger side first, chronological within a side", () => {
  const m = stmt({
    debts: [
      { type: "lend", amount: 399.5, currency: "THB", date: "2026-10-09" },
      { type: "lend", amount: 1200, currency: "THB", date: "2026-10-02" },
      { type: "paid-back", amount: 500, currency: "THB", date: "2026-10-05" },
    ],
    balanceAfter: 3596.43,
  });
  assert.equal(m.subtotalMathText, "1,200 + 399.50 − 500");
  assert.equal(m.subtotalText, "1,099.50");
  assert.equal(m.subtotalDirection, "out");
  assert.equal(m.subtotalLabel, "Total of 3 records");
});

test("statementModel: equation terms follow row order, not size (ascending plus side)", () => {
  const m = stmt({
    debts: [
      { type: "lend", amount: 100, currency: "THB", date: "2026-10-01" },
      { type: "lend", amount: 900, currency: "THB", date: "2026-10-02" },
      { type: "paid-back", amount: 50, currency: "THB", date: "2026-10-03" },
    ],
  });
  assert.equal(m.subtotalMathText, "100 + 900 − 50");
  assert.equal(m.subtotalText, "950");
});

test("statementModel: same-date terms within a side follow createdAt", () => {
  const m = stmt({
    debts: [
      { type: "lend", amount: 700, currency: "THB", date: "2026-10-04", createdAt: 30 },
      { type: "paid-back", amount: 60, currency: "THB", date: "2026-10-04", createdAt: 20 },
      { type: "lend", amount: 5, currency: "THB", date: "2026-10-04", createdAt: 10 },
      { type: "paid-back", amount: 40, currency: "THB", date: "2026-10-04", createdAt: 40 },
    ],
  });
  assert.equal(m.subtotalMathText, "5 + 700 − 60 − 40");
  assert.equal(m.subtotalText, "605");
});

test("statementModel: equal sides with different terms — the \"out\" side first, no direction", () => {
  const m = stmt({
    debts: [
      { type: "paid-back", amount: 50, currency: "THB", date: "2026-10-01" },
      { type: "lend", amount: 20, currency: "THB", date: "2026-10-02" },
      { type: "lend", amount: 30, currency: "THB", date: "2026-10-03" },
    ],
  });
  assert.equal(m.subtotalMathText, "20 + 30 − 50");
  assert.equal(m.subtotalText, "0");
  assert.equal(m.subtotalDirection, null);
});

test("statementModel: net negative — the larger \"in\" side goes first and the direction is in", () => {
  const m = stmt({
    debts: [
      { type: "lend", amount: 100, currency: "THB", date: "2026-10-01" },
      { type: "borrow", amount: 300, currency: "THB", date: "2026-10-02" },
      { type: "pay-back", amount: 50, currency: "THB", date: "2026-10-03" },
      { type: "paid-back", amount: 20, currency: "THB", date: "2026-10-04" },
    ],
  });
  assert.equal(m.subtotalMathText, "300 + 20 − 100 − 50");
  assert.equal(m.subtotalText, "170");
  assert.equal(m.subtotalDirection, "in");
});

test("statementModel: net exactly 0 — no direction, the \"out\" side goes first", () => {
  const m = stmt({
    debts: [
      { type: "paid-back", amount: 250, currency: "THB", date: "2026-10-01" },
      { type: "lend", amount: 250, currency: "THB", date: "2026-10-02" },
    ],
  });
  assert.equal(m.subtotalMathText, "250 − 250");
  assert.equal(m.subtotalText, "0");
  assert.equal(m.subtotalDirection, null);
});

test("statementModel: same-direction selection shows its equation as a \" + \" list", () => {
  const out = stmt({
    debts: [
      { type: "lend", amount: 100, currency: "THB", date: "2026-10-01" },
      { type: "pay-back", amount: 50.25, currency: "THB", date: "2026-10-02" },
    ],
  });
  assert.equal(out.subtotalText, "150.25");
  assert.equal(out.subtotalMathText, "100 + 50.25");
  assert.equal(out.subtotalDirection, "out");

  const inn = stmt({
    debts: [
      { type: "borrow", amount: 100, currency: "THB", date: "2026-10-01" },
      { type: "paid-back", amount: 40, currency: "THB", date: "2026-10-02" },
    ],
  });
  assert.equal(inn.subtotalText, "140");
  assert.equal(inn.subtotalMathText, "100 + 40");
  assert.equal(inn.subtotalDirection, "in");
});

test("statementModel: same-direction equation terms follow row order, not size", () => {
  const m = stmt({
    debts: [
      { type: "lend", amount: 300, currency: "THB", date: "2026-10-03" },
      { type: "lend", amount: 50, currency: "THB", date: "2026-10-01" },
      { type: "lend", amount: 1200, currency: "THB", date: "2026-10-02" },
    ],
  });
  assert.equal(m.subtotalMathText, "50 + 1,200 + 300");
  assert.equal(m.subtotalText, "1,550");
  assert.equal(m.subtotalDirection, "out");
});

test("statementModel: a not-counted row means no subtotal, no equation and no direction", () => {
  const m = stmt({
    debts: [
      { type: "lend", amount: 100, currency: "THB", date: "2026-10-01" },
      { type: "paid-back", amount: 9, currency: "JPY", date: "2026-10-02", rateUnavailable: true },
    ],
  });
  assert.equal(m.subtotalText, null);
  assert.equal(m.subtotalLabel, null);
  assert.equal(m.subtotalMathText, null);
  assert.equal(m.subtotalDirection, null);
  assert.deepEqual(m.rows.map((r) => r.counted), [true, false]);
});

test("statementModel: equation terms use a converted row's default-currency amount", () => {
  const m = stmt({
    debts: [
      { type: "lend", amount: 450, currency: "USD", date: "2026-10-01",
        convertedAmount: 15750, convertedCurrency: "THB" },
      { type: "paid-back", amount: 5000, currency: "THB", date: "2026-10-02" },
    ],
  });
  assert.equal(m.subtotalMathText, "15,750 − 5,000");
  assert.equal(m.subtotalText, "10,750");
  assert.equal(m.subtotalDirection, "out");
  assert.deepEqual(m.rows.map((r) => r.counted), [true, true]);
});

test("statementModel: subtotal settles in whole cents (14.6 − 0.15 − 14.45 = 0)", () => {
  const m = stmt({
    debts: [
      { type: "lend", amount: 14.6, currency: "THB", date: "2026-10-01" },
      { type: "paid-back", amount: 0.15, currency: "THB", date: "2026-10-02" },
      { type: "paid-back", amount: 14.45, currency: "THB", date: "2026-10-03" },
    ],
  });
  assert.equal(m.subtotalMathText, "14.60 − 0.15 − 14.45");
  assert.equal(m.subtotalText, "0");
  assert.equal(m.subtotalDirection, null);
});

test("statementModel: approved mock — seven lends, previous math and total", () => {
  const m = stmt({
    debts: Array.from({ length: 7 }, (_, i) => ({
      type: "lend", amount: 255.1, currency: "THB", date: "2026-09-0" + (i + 1),
    })),
    balanceAfter: 5073.32,
  });
  assert.equal(m.mathText, "3,287.62 + 1,785.70");
  assert.equal(m.totalText, "5,073.32");
  assert.equal(m.subtotalText, "1,785.70");
});

test("statementModel: fresh cycle (previous 0) has no math line", () => {
  const m = stmt({
    debts: [
      { type: "lend", amount: 100, currency: "THB", date: "2026-09-01" },
      { type: "lend", amount: 100, currency: "THB", date: "2026-09-02" },
    ],
    balanceAfter: 200,
  });
  assert.equal(m.mathText, null);
  assert.equal(m.totalText, "200");
});

test("statementModel: math line subtracts when the balance shrinks", () => {
  const m = stmt({
    debts: [{ type: "paid-back", amount: 200, currency: "THB", date: "2026-09-01" }],
    balanceAfter: 300,
  });
  assert.equal(m.mathText, "500 − 200");
});

test("statementModel: crossing zero inside the selection suppresses the math line", () => {
  const m = stmt({
    debts: [{ type: "paid-back", amount: 300, currency: "THB", date: "2026-09-01" }],
    balanceAfter: -200,
  });
  assert.equal(m.mathText, null);
  assert.equal(m.totalText, "200");
});

test("statementModel: settled cycle shows the closing math and isSettled", () => {
  const m = stmt({
    debts: [{ type: "paid-back", amount: 500, currency: "THB", date: "2026-09-01" }],
    balanceAfter: 0,
  });
  assert.equal(m.isSettled, true);
  assert.equal(m.mathText, "500 − 500");
  assert.equal(m.totalText, "0");
});

test("statementModel: a converted record contributes its converted amount to the row and the net", () => {
  const m = stmt({
    debts: [{
      type: "lend", amount: 450, currency: "USD", date: "2026-09-01",
      convertedAmount: 15750, convertedCurrency: "THB",
    }],
    balanceAfter: 15750,
  });
  assert.equal(m.rows[0].amountText, "15,750");
  assert.equal(m.subtotalText, "15,750");
});

/* ---- shared counting rule (finance-helpers amountInDefault, v86) ---- */

test("debtCardModel: an in-default record counts its own amount", () => {
  const m = model({
    debt: { type: "paid-back", amount: 200, currency: "THB", date: "2026-07-21",
            convertedAmount: 5, convertedCurrency: "USD" },
    balanceBefore: 500,
  });
  assert.equal(m.mathText, "500 − 200");
  assert.equal(m.totalText, "300");
});

test("debtCardModel: a stale-converted record is not counted (no stale number in the math)", () => {
  const m = model({
    debt: { type: "lend", amount: 450, currency: "USD", date: "2026-07-21",
            convertedAmount: 400, convertedCurrency: "EUR" },
    balanceBefore: 1000,
  });
  assert.equal(m.mathText, null);
  assert.equal(m.totalText, "1,000");
  assert.equal(m.isSettled, false);
});

test("debtCardModel: a rateUnavailable record is not counted (never its raw number)", () => {
  const m = model({
    debt: { type: "paid-back", amount: 1000, currency: "USD", date: "2026-07-21", rateUnavailable: true },
    balanceBefore: 1000,
  });
  assert.equal(m.mathText, null);
  assert.equal(m.totalText, "1,000");
  assert.equal(m.isSettled, false);
});

test("statementModel: not-counted rows show their original amount and are left out of net and subtotal", () => {
  const m = stmt({
    debts: [
      { type: "lend", amount: 100, currency: "THB", date: "2026-09-01" },
      { type: "lend", amount: 450, currency: "USD", date: "2026-09-02",
        convertedAmount: 400, convertedCurrency: "EUR" },
      { type: "lend", amount: 9, currency: "JPY", date: "2026-09-03", rateUnavailable: true },
    ],
    balanceAfter: 300,
  });
  assert.equal(m.rows[0].amountText, "100");
  assert.equal(m.rows[1].amountText, "450 USD");
  assert.equal(m.rows[2].amountText, "9 JPY");
  assert.equal(m.subtotalText, null);
  assert.equal(m.subtotalLabel, null);
  // previous = 300 - 100 (only the counted row moves the net).
  assert.equal(m.mathText, "200 + 100");
  assert.equal(m.totalText, "300");
});

test("debtCardModel: settles in whole cents (float balanceBefore 0.1 + 0.2, paid back 0.3)", () => {
  const m = model({
    debt: { type: "paid-back", amount: 0.3, currency: "USD", date: "2026-07-21" },
    defaultCurrency: "USD",
    balanceBefore: 0.1 + 0.2,
  });
  assert.equal(m.isSettled, true);
  assert.equal(m.totalText, "0");
});

test("debtCardModel: transition guard — no defaultCurrency counts the pre-v86 way", () => {
  const m = model({
    debt: { type: "lend", amount: 10, currency: "USD", date: "2026-07-21",
            convertedAmount: 340, convertedCurrency: "THB" },
    defaultCurrency: undefined,
    balanceBefore: 100,
  });
  assert.equal(m.mathText, "100 + 340");
  assert.equal(m.totalText, "440");
});

// --- v102: integer cents and id tiebreak ---

test("debtCardModel: isSettled is decided in integer cents like debts.js", () => {
  // Legacy unrounded amount: debts.js counts 0.005 as 1 cent, so paying back
  // 0.005 against 0.01 closes the cycle. Float math said 0.01 left.
  const m = model({ debt: { type: "paid-back", amount: 0.005, currency: "THB", date: "2026-07-21" }, balanceBefore: 0.01 });
  assert.equal(m.isSettled, true);
  assert.equal(m.totalText, "0");
  const n = model({ debt: { type: "lend", amount: 0.004, currency: "THB", date: "2026-07-21" }, balanceBefore: 0.01 });
  assert.equal(n.isSettled, false);
  assert.equal(n.totalText, "0.01");
});

test("statementModel: equal date and createdAt rows come out in id order", () => {
  const debts = [
    { id: "z", type: "lend", amount: 1, currency: "THB", date: "2026-07-01", createdAt: 3, notes: "Z" },
    { id: "m", type: "lend", amount: 2, currency: "THB", date: "2026-07-01", createdAt: 3, notes: "M" },
    { id: "a", type: "lend", amount: 3, currency: "THB", date: "2026-07-01", createdAt: 3, notes: "A" },
  ];
  const m = C.statementModel({ debts, personName: "Boat", userName: "Bill", defaultCurrency: "THB", balanceAfter: 6, language: "en" });
  assert.deepEqual(m.rows.map((r) => r.notesText), ["A", "M", "Z"]);
});

// Fake 2D context for wrapTerms: every character is 12px wide.
const fakeCtx = { measureText: (s) => ({ width: String(s).length * 12 }) };

test("wrapTerms: a 30-record mixed equation keeps every term (no line limit, no …)", () => {
  const debts = Array.from({ length: 30 }, (_, i) => ({
    id: "d" + i,
    type: i % 3 === 0 ? "paid-back" : "lend",
    amount: 1000 + i * 37.25,
    currency: "THB",
    date: "2026-11-" + String(i + 1).padStart(2, "0"),
  }));
  const m = stmt({ debts, balanceAfter: 0 });
  const eq = m.subtotalMathText;
  assert.equal(eq.split(/ (?=[+−] )/).length, 30);
  assert.ok(eq.includes(" − "), "mixed selection has minus terms");
  const maxW = 560;
  const lines = C.wrapTerms(fakeCtx, eq, maxW);
  assert.ok(lines.length > 3, "more than the old 3-line cap: " + lines.length);
  assert.equal(lines.join(" "), eq);
  lines.forEach((ln, i) => {
    assert.ok(!ln.includes("…"), "no ellipsis on line " + i);
    assert.ok(ln.length * 12 <= maxW, "line " + i + " fits");
    if (i > 0) assert.ok(/^[+−] /.test(ln), "continuation starts with its operator: " + ln);
  });
});

test("wrapTerms: a single term wider than the column is still clipped", () => {
  const lines = C.wrapTerms(fakeCtx, "123,456,789.00 + 5", 120);
  assert.equal(lines.length, 2);
  assert.ok(lines[0].endsWith("…"));
  assert.ok(lines[0].length * 12 <= 120);
  assert.equal(lines[1], "+ 5");
});

test("clipText / wrapText never cut inside a surrogate pair (emoji)", () => {
  const isLoneSurrogate = (s) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);
  // fakeCtx: 12px per UTF-16 unit, so many cut points land between pair halves.
  for (let w = 24; w <= 200; w += 12) {
    const clipped = C.clipText(fakeCtx, "ab😀😀😀😀cd😀😀ef", w);
    assert.ok(!isLoneSurrogate(clipped), "clip at " + w);
    for (const text of ["😀😀😀😀😀😀😀😀", "ab😀cd😀 ef😀gh", "😀 😀😀 😀😀😀"]) {
      for (const ln of C.wrapText(fakeCtx, text, w, 6)) assert.ok(!isLoneSurrogate(ln), "wrap " + JSON.stringify(ln) + " at " + w);
    }
  }
  // A column narrower than one emoji still advances (no endless loop).
  assert.ok(C.wrapText(fakeCtx, "😀😀😀", 12, 5).length >= 1);
  assert.equal(C.clipText(fakeCtx, "😀😀😀😀", 36), "😀…");
});
