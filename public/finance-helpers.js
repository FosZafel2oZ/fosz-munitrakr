/* MuniTrakr finance helpers — reconcileRenames + FX rate service.
   Pure logic with injected dependencies so it's testable in Node.
   Browser global + Node require (UMD). */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory();
  } else {
    Object.assign(root, factory());
  }
})(typeof window !== "undefined" ? window : globalThis, function () {

  /* ---------- Category/sub-category rename propagation ----------
     Pure: takes old settings, new settings, the records array and (optional)
     the recurring rules array, and mutates item.category / item.subcategory
     in place for any renames detected by stable id match. Records and rules
     share the same shape here ({ type, category, subcategory }) and follow
     exactly the same rules.
     Order-independent: pass 1 decides, for every item, which OLD category
     (and OLD sub within it) it belongs to by matching its names against the
     OLD settings only (case-insensitive, trimmed, like findCat/subColor) and
     works out the new names from the stable ids; pass 2 assigns them. Nothing
     is written until every item has been decided, so swaps (A<->B) and chains
     (A->B, B->C) can never merge categories whatever order the lists are in.
     A category or sub without an id (falsy) is never matched on either side:
     id-less entries would all collide under one key and could rename one
     category's (or sub's) items into another's.
  */
  function reconcileRenames(oldS, newS, records, rules) {
    const lists = [records, rules].filter(Array.isArray);
    if (!lists.length) return;
    const arr = (x) => (Array.isArray(x) ? x : []);
    const norm = (s) => String(s == null ? "" : s).trim().toLowerCase();
    const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    // Lookup maps have no prototype, so a name or id that is literally
    // "__proto__" (or "constructor") is an ordinary own key.
    const map = () => Object.create(null);
    const plan = [];
    ["expense", "investment"].forEach((type) => {
      const newById = map();
      arr(newS && newS[type]).forEach((c) => {
        if (c && c.id) newById[c.id] = c;
      });
      // Old categories (with an id) that still exist in the new settings.
      const oldByName = map();
      arr(oldS && oldS[type]).forEach((oc) => {
        if (!oc || !oc.id || !oc.name || !has(newById, oc.id)) return;
        const k = norm(oc.name);
        if (!has(oldByName, k)) oldByName[k] = oc;
      });
      const subMaps = map();
      lists.forEach((list) =>
        list.forEach((r) => {
          if (!r || typeof r !== "object" || r.type !== type) return;
          const oc = oldByName[norm(r.category)];
          if (!oc || !has(oldByName, norm(r.category))) return;
          const nc = newById[oc.id];
          let cat = null;
          let sub = null;
          if (oc.name !== nc.name && nc.name) cat = nc.name;
          if (norm(r.subcategory)) {
            if (!has(subMaps, oc.id)) {
              const newSubs = map();
              arr(nc.subs).forEach((s) => {
                if (s && s.id) newSubs[s.id] = s;
              });
              const byName = map();
              arr(oc.subs).forEach((os) => {
                if (!os || !os.id || !os.name || !has(newSubs, os.id)) return;
                const k = norm(os.name);
                if (!has(byName, k)) byName[k] = { os, ns: newSubs[os.id] };
              });
              subMaps[oc.id] = byName;
            }
            // Own keys only (belt and braces with the prototype-free maps).
            const subKey = norm(r.subcategory);
            const hit = has(subMaps[oc.id], subKey) ? subMaps[oc.id][subKey] : null;
            if (hit && hit.os.name !== hit.ns.name && hit.ns.name) sub = hit.ns.name;
          }
          if (cat !== null || sub !== null) plan.push([r, cat, sub]);
        })
      );
    });
    plan.forEach(([r, cat, sub]) => {
      if (cat !== null) r.category = cat;
      if (sub !== null) r.subcategory = sub;
    });
  }

  /* ---------- amountInDefault ----------
     The ONE definition of the counting rule (see design doc §1). Returns a
     Number when `item` counts toward totals in currency `def`, else null
     ("not counted" — never stored on the item, always derived here):
       - item.currency === def          -> Number(item.amount)
       - item.convertedCurrency === def && convertedAmount set -> Number(convertedAmount)
       - otherwise (incl. stale conversion to a different currency,
         rateUnavailable, or no conversion yet) -> null
     null/non-object item -> null.
  */
  function amountInDefault(item, def) {
    if (!item || typeof item !== "object") return null;
    if (item.currency === def) return Number(item.amount);
    if (item.convertedCurrency === def && item.convertedAmount != null) {
      return Number(item.convertedAmount);
    }
    return null;
  }

  /* ---------- Money amounts: cents, the limit, tiny conversions ----------
     Record, debt and rule editors all round what was typed to cents FIRST
     and then check the rounded value (so 0.004 is 0, and 999,999,999,999.994
     is allowed). MAX_AMOUNT is the largest amount any editor accepts.
     roundCents(x): Math.round(x × 100) / 100, never -0 (NaN stays NaN; a
     huge x can overflow to Infinity — checkAmount calls that too large).
     checkAmount(x, { positive }) -> { amount, error }: amount = roundCents(x);
     error = null when it may be saved, "too-large" when above MAX_AMOUNT
     (Infinity included), "invalid" when NaN or below the minimum (records
     allow 0; positive: true — debts and rules — needs at least 0.01).
     Each editor maps "invalid" to its own existing message and "too-large"
     to "Amount is too large.".
  */
  const MAX_AMOUNT = 999999999999.99;
  function roundCents(x) {
    const r = Math.round(Number(x) * 100) / 100;
    return r === 0 ? 0 : r;
  }
  function checkAmount(x, opts) {
    const positive = !!(opts && opts.positive);
    const amount = roundCents(x);
    if (Number.isNaN(amount)) return { amount, error: "invalid" };
    if (amount > MAX_AMOUNT) return { amount, error: "too-large" };
    if (positive ? !(amount > 0) : !(amount >= 0)) return { amount, error: "invalid" };
    return { amount, error: null };
  }

  /* ---------- tooSmallToConvertError ----------
     A foreign amount whose conversion to `def` succeeded but rounded to
     convertedAmount 0 (e.g. 0.01 JPY -> 0.00 THB) would make a debt worth
     nothing in the default currency. Returns the message that blocks the
     save ("This amount is too small to convert to THB.") or "" to go ahead.
     Only a real conversion to `def` counts: no rate (rateUnavailable), an
     amount already in `def`, a zero amount or a conversion to another
     currency all return "". Used by Add Debt, paid-by, split-owe and
     split-lends; records themselves are unaffected.
  */
  function tooSmallToConvertError(item, def) {
    if (!item || typeof item !== "object" || !def) return "";
    if (item.currency === def || item.rateUnavailable) return "";
    if (item.convertedCurrency !== def || item.convertedAmount == null) return "";
    if (!(Number(item.amount) > 0) || Number(item.convertedAmount) !== 0) return "";
    return "This amount is too small to convert to " + def + ".";
  }

  /* ---------- countNotCounted ----------
     Number of items whose amountInDefault is null. Non-array -> 0.
  */
  function countNotCounted(items, def) {
    if (!Array.isArray(items)) return 0;
    return items.filter((it) => amountInDefault(it, def) === null).length;
  }

  /* ---------- applyMarkup ----------
     Shared by attachConversion and planReconversion: applies a percentage
     markup on top of a base FX rate, or returns the base unchanged when
     pct <= 0. toPrecision strips binary-float noise
     (0.027 * 1.025 -> 0.027674999... otherwise).
  */
  function applyMarkup(base, pct) {
    return pct > 0 ? parseFloat((base * (1 + pct / 100)).toPrecision(10)) : base;
  }

  /* ---------- clearConversionFields ----------
     Deletes every FX field from `item` in place so a fresh conversion (or a
     planReconversion update) can be applied cleanly.
  */
  function clearConversionFields(item) {
    delete item.convertedAmount;
    delete item.convertedCurrency;
    delete item.rate;
    delete item.rateDate;
    delete item.rateUnavailable;
    delete item.manualRate;
    delete item.fxMarkupPct;
  }

  function round2(x) {
    return Math.round(x * 100) / 100;
  }

  /* ---------- reconversionMarkupPct ----------
     The card markup a conversion run applies to a NON-manual item (Bill,
     2026-10-01): the item's own stored fxMarkupPct if it was converted
     before (convertedAmount set); else the current setting `markupPct` ONLY
     for a failed foreign conversion (rateUnavailable — its save would have
     applied it); else 0, so an item that was simply in the old default
     currency never gets a card markup.
  */
  function reconversionMarkupPct(item, markupPct) {
    if (!item) return 0;
    if (item.convertedAmount != null) return Number(item.fxMarkupPct) || 0;
    return item.rateUnavailable ? (Number(markupPct) || 0) : 0;
  }

  /* ---------- dedupeGetRate ----------
     Wraps getRate(from, to, date) so each distinct `date:from:to` is
     requested once per wrapper: later callers share the first call's
     (in-flight or settled) promise, failures included. A sync throw
     becomes a rejection. Wrapping an already-wrapped function returns it
     unchanged, so the app can share one wrapper across both planners.
  */
  function dedupeGetRate(getRate) {
    if (typeof getRate === "function" && getRate._deduped) return getRate;
    const calls = new Map();
    const wrapped = (from, to, date) => {
      const key = `${date}:${from}:${to}`;
      if (!calls.has(key)) {
        calls.set(key, Promise.resolve().then(() => getRate(from, to, date)));
      }
      return calls.get(key);
    };
    wrapped._deduped = true;
    return wrapped;
  }

  /* ---------- mapLimit ----------
     Runs async fn(entry, index) over `list` with at most `concurrency`
     calls in flight (simple worker pool); resolves to the results in input
     order. fn is expected to catch its own failures.
  */
  async function mapLimit(list, concurrency, fn) {
    const total = Array.isArray(list) ? list.length : 0;
    const results = new Array(total);
    let nextIndex = 0;
    async function worker() {
      while (nextIndex < total) {
        const i = nextIndex++;
        results[i] = await fn(list[i], i);
      }
    }
    const workerCount = Math.max(1, Math.min(concurrency || 6, total || 1));
    await Promise.all(Array.from({ length: workerCount }, worker));
    return results;
  }

  /* ---------- planReconversion ----------
     Pure planner for design doc §6 ("Convert old records to USD?") — used
     for RECORDS (debts use debts.js planDebtReconversion: today's rate with
     exact cycle closure). Never mutates `items`. Considers only items where
     amountInDefault(item, def) is null; every other item is left out of the
     result entirely.
     opts = { getRate, markupPct, today, concurrency = 6, onProgress }
       - getRate(from, to, date) -> Promise<number|null>, may reject. Each
         distinct date:from:to is requested once (dedupeGetRate).
       - today: "YYYY-MM-DD", used to clamp a missing/future item.date for
         the resulting rateDate (not for the getRate call itself, which
         always gets the item's own raw date per design doc §6).
       - concurrency: max items converting at once (simple worker pool).
       - onProgress(done, total): called after each considered item settles.
     Per considered item:
       - Legacy manual item (manualRate truthy, has convertedAmount in some
         other currency): chains convertedAmount * rate(convertedCurrency ->
         def, item.date), keeping manualRate: true and no markup.
       - Otherwise: rate(item.currency -> def, item.date) with markup per
         reconversionMarkupPct (own stored pct if converted before; the
         current setting only for a rateUnavailable item; else 0).
     A null/non-finite rate or a thrown getRate fails that item. All items
     must succeed for the run to succeed: { ok: true, updates: [{ item,
     fields }] } (item = the original reference, considered order); any
     failure -> { ok: false, failed, total, failedItems } (failedItems = the
     original references, considered order) and nothing to apply.
  */
  async function planReconversion(items, def, opts) {
    const { markupPct, today, concurrency = 6, onProgress } = opts || {};
    const getRate = dedupeGetRate((opts || {}).getRate);
    const considered = Array.isArray(items)
      ? items.filter((it) => amountInDefault(it, def) === null)
      : [];
    const total = considered.length;
    let done = 0;

    async function settleOne(item) {
      const rateDate = !item.date || item.date > today ? today : item.date;
      try {
        if (item.manualRate && item.convertedAmount != null && item.convertedCurrency) {
          const r = await getRate(item.convertedCurrency, def, item.date);
          if (r == null || !Number.isFinite(r)) return { ok: false, item };
          const convertedAmount = round2(item.convertedAmount * r);
          const rate = parseFloat((convertedAmount / item.amount).toPrecision(10));
          return {
            ok: true,
            item,
            fields: { convertedCurrency: def, convertedAmount, rate, rateDate, manualRate: true },
          };
        }
        const pct = reconversionMarkupPct(item, markupPct);
        const base = await getRate(item.currency, def, item.date);
        if (base == null || !Number.isFinite(base)) return { ok: false, item };
        const eff = applyMarkup(base, pct);
        const convertedAmount = round2(item.amount * eff);
        const fields = { convertedCurrency: def, convertedAmount, rate: eff, rateDate };
        if (pct > 0) fields.fxMarkupPct = pct;
        return { ok: true, item, fields };
      } catch {
        return { ok: false, item };
      }
    }

    const results = await mapLimit(considered, concurrency, async (item) => {
      const res = await settleOne(item);
      done++;
      if (typeof onProgress === "function") onProgress(done, total);
      return res;
    });

    const failedItems = results.filter((r) => !r.ok).map((r) => r.item);
    if (failedItems.length > 0) {
      return { ok: false, failed: failedItems.length, total, failedItems };
    }
    return { ok: true, updates: results.map((r) => ({ item: r.item, fields: r.fields })) };
  }

  /* ---------- summarizeTotals ----------
     Sums for the Summary page. Counted amounts only (amountInDefault(r, def)
     !== null); records with a date that is not YYYY-MM-DD (month 01-12), a type
     other than "expense"/"investment", or a non-finite amount are skipped.
     Returns { firstYear, lastYear, years }:
       firstYear = earliest year with a counted record, else currentYear
       lastYear  = max(currentYear, latest year with a counted record)
       years     = plain object keyed by year; EVERY year in
                   [firstYear, lastYear] is present (zeros when empty):
         years[y] = { spent, invested, months: [12 x { spent, invested }] }
                    (months[0] = January). "spent" = expenses, "invested" =
                    investments. All sums are rounded to cents.
  */
  function summarizeTotals(records, def, currentYear) {
    const cents = (x) => Math.round(x * 100) / 100;
    const counted = [];
    (Array.isArray(records) ? records : []).forEach((r) => {
      if (!r || (r.type !== "expense" && r.type !== "investment")) return;
      const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(r.date);
      if (!m) return;
      const month = Number(m[2]);
      if (month < 1 || month > 12) return;
      const amt = amountInDefault(r, def);
      if (amt === null || !Number.isFinite(amt)) return;
      counted.push({ year: Number(m[1]), month: month - 1, type: r.type, amt });
    });
    const countedYears = counted.map((c) => c.year);
    const firstYear = countedYears.length ? Math.min(...countedYears) : currentYear;
    const lastYear = Math.max(currentYear, ...countedYears);
    const years = {};
    for (let y = firstYear; y <= lastYear; y++) {
      years[y] = {
        spent: 0, invested: 0,
        months: Array.from({ length: 12 }, () => ({ spent: 0, invested: 0 })),
      };
    }
    counted.forEach((c) => {
      const key = c.type === "expense" ? "spent" : "invested";
      years[c.year][key] += c.amt;
      years[c.year].months[c.month][key] += c.amt;
    });
    Object.keys(years).forEach((y) => {
      const yr = years[y];
      yr.spent = cents(yr.spent);
      yr.invested = cents(yr.invested);
      yr.months.forEach((mo) => {
        mo.spent = cents(mo.spent);
        mo.invested = cents(mo.invested);
      });
    });
    return { firstYear, lastYear, years };
  }

  /* ---------- summaryAverage ----------
     Per-month average for the Months view: total / currentMonth (1-12) for the
     current year, total / 12 for any other year. Rounded to cents.
  */
  function summaryAverage(total, year, currentYear, currentMonth) {
    const divisor = year === currentYear ? currentMonth : 12;
    return Math.round((total / divisor) * 100) / 100;
  }

  /* ---------- yearsAverage ----------
     Mean of the given yearly totals, rounded to cents; empty/non-array -> 0.
  */
  function yearsAverage(totals) {
    if (!Array.isArray(totals) || !totals.length) return 0;
    const sum = totals.reduce((a, b) => a + b, 0);
    return Math.round((sum / totals.length) * 100) / 100;
  }

  /* ---------- categoryBreakdown ----------
     The breakdown pop-up's data (Summary page and dashboard donut): ALL the
     records given, by category and sub-category — no date or type filter (the
     caller picks the records). Only records whose amountInDefault(r, def) is
     not a finite Number (not counted, non-numeric, null/junk) are skipped.
     Grouped by r.category (missing = ""), then r.subcategory (blank or
     missing = ""). Returns { total, categories: [{ name, amount, pct, subs:
     [{ name, amount }] }] }:
       - amounts (and total) are rounded to cents at the end
       - categories: amount desc, then name; pct = Math.round(amount / total
         * 100), 0 when total is 0
       - subs: amount desc, then name; [] when none of the category's records
         has a sub-category, otherwise the no-sub records appear as
         { name: "" } (only when their amount > 0)
  */
  function categoryBreakdown(records, def) {
    const cents = (x) => Math.round(x * 100) / 100;
    const byName = (a, b) => b.amount - a.amount || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    const cats = new Map(); // category name -> { amount, subs: Map(sub name -> amount), hasSub }
    let total = 0;
    (Array.isArray(records) ? records : []).forEach((r) => {
      const amt = amountInDefault(r, def);
      if (amt === null || !Number.isFinite(amt)) return;
      const catName = r.category || "";
      const subName = r.subcategory || "";
      if (!cats.has(catName)) cats.set(catName, { amount: 0, subs: new Map(), hasSub: false });
      const c = cats.get(catName);
      c.amount += amt;
      c.subs.set(subName, (c.subs.get(subName) || 0) + amt);
      if (subName) c.hasSub = true;
      total += amt;
    });
    total = cents(total);
    const categories = Array.from(cats, ([name, c]) => {
      const amount = cents(c.amount);
      const subs = !c.hasSub ? [] : Array.from(c.subs, ([sub, a]) => ({ name: sub, amount: cents(a) }))
        .filter((s) => s.name || s.amount > 0)
        .sort(byName);
      return { name, amount, pct: total ? Math.round((amount / total) * 100) : 0, subs };
    });
    categories.sort(byName);
    return { total, categories };
  }

  /* ---------- summaryBreakdown ----------
     The Summary page's pop-up: one period's spending (or investments) by
     category and sub-category. opts = { type: "expense" | "investment", year,
     month } — month 0-11, or null/undefined for the whole year. Same record
     filter as summarizeTotals (YYYY-MM-DD date with month 01-12, matching type,
     amountInDefault(r, def) a finite Number), so `total` equals that period's
     summarizeTotals cell. The grouping, sorting and sub rules are
     categoryBreakdown's (same return shape).
  */
  function summaryBreakdown(records, def, opts) {
    const { type, year, month } = opts || {};
    const wholeYear = month === null || month === undefined;
    const inPeriod = (Array.isArray(records) ? records : []).filter((r) => {
      if (!r || (r.type !== "expense" && r.type !== "investment") || r.type !== type) return false;
      const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(r.date);
      if (!m) return false;
      const mo = Number(m[2]);
      if (mo < 1 || mo > 12) return false;
      return Number(m[1]) === year && (wholeYear || mo - 1 === month);
    });
    return categoryBreakdown(inPeriod, def);
  }

  /* ---------- labelSqueeze ----------
     The horizontal scale for a "Recently added" chip label (scaleX; the text
     height never changes). `widestWordPx` is the label's widest single word,
     `maxPx` the label's width, `minScale` the narrowest allowed (0.84).
       - the word fits (widestWordPx <= maxPx) -> 1, no squeeze
       - otherwise the ratio maxPx / widestWordPx, floored to 2 decimals so the
         word is never a hair too wide, but never below `minScale` (a word
         that still does not fit then breaks across lines as before)
       - any input that is not a positive finite number -> 1
     Pure.
  */
  function labelSqueeze(widestWordPx, maxPx, minScale) {
    const ok = (n) => typeof n === "number" && Number.isFinite(n) && n > 0;
    if (!ok(widestWordPx) || !ok(maxPx) || !ok(minScale)) return 1;
    if (widestWordPx <= maxPx) return 1;
    return Math.max(minScale, Math.floor((maxPx / widestWordPx) * 100) / 100);
  }

  /* ---------- labelWords ----------
     The words of a "Recently added" chip label, for measuring the widest one:
     the text trimmed and split on runs of whitespace, empty pieces dropped
     ("Taxi / Ride" -> ["Taxi", "/", "Ride"]). Each piece is also broken after
     a hyphen, en dash, em dash or slash (the character stays on the left:
     "Eat-out" -> ["Eat-", "out"]) and, when Intl.Segmenter exists, into word
     segments (Thai gets real word boundaries; punctuation stays with the word
     before it). null / undefined / "" -> []. Pure.
  */
  function labelWords(text) {
    const out = [];
    const seg =
      typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
        ? (() => { try { return new Intl.Segmenter(undefined, { granularity: "word" }); } catch (_e) { return null; } })()
        : null;
    String(text == null ? "" : text).trim().split(/\s+/).filter(Boolean).forEach((token) => {
      // break after a hyphen, en dash, em dash or slash (it stays on the left)
      const parts = token.match(/[^-\u2013\u2014/]*[-\u2013\u2014/]+|[^-\u2013\u2014/]+/g) || [token];
      parts.forEach((part) => {
        if (!seg) return out.push(part);
        // word segments; punctuation segments stay with the word before them
        const pieces = [];
        let lead = "";
        for (const s of seg.segment(part)) {
          if (s.isWordLike) pieces.push(lead + s.segment), (lead = "");
          else if (pieces.length) pieces[pieces.length - 1] += s.segment;
          else lead += s.segment;
        }
        if (lead) pieces.push(lead);
        pieces.forEach((p) => out.push(p));
      });
    });
    return out;
  }

  /* ---------- countCategoryUse ----------
     How many records and recurring rules use a category (and, when `sub` is
     given and non-blank, that sub-category) of `type`: { records, rules }.
     Names compare trimmed and case-insensitively. Rules carry `subcategory`
     like records. Non-array inputs count as empty. Pure.
  */
  function countCategoryUse(records, rules, type, category, sub) {
    const norm = (s) => String(s == null ? "" : s).trim().toLowerCase();
    const c = norm(category), sb = norm(sub);
    const n = (list) =>
      (Array.isArray(list) ? list : []).filter(
        (r) => r && r.type === type && norm(r.category) === c && (!sb || norm(r.subcategory) === sb)
      ).length;
    return { records: n(records), rules: n(rules) };
  }

  /* ---------- categoryUseMessage ----------
     The confirm() text for deleting a category (sub === false) or removing a
     saved sub-category (sub === true), from countCategoryUse's counts:
       title line, blank line, then what uses it. A zero part is left out
       ("23 records use it." / "2 recurring rules use it."), singular/plural
       follows the count ("1 record uses it."). A category in use by nothing
       says "No records or rules use it." Pure.
  */
  function categoryUseMessage(name, counts, sub) {
    const rc = (counts && counts.records) || 0, ul = (counts && counts.rules) || 0;
    const title = sub ? `Remove sub-category "${name}"?` : `Delete category "${name}"?`;
    if (!rc && !ul) return title + "\n\nNo records or rules use it.";
    const parts = [];
    if (rc) parts.push(`${rc} ${rc === 1 ? "record" : "records"}`);
    if (ul) parts.push(`${ul} recurring ${ul === 1 ? "rule" : "rules"}`);
    const one = rc + ul === 1;
    const verb = one ? "uses" : "use";
    const subj = one ? "It" : "They";
    const keep = one ? "keeps" : "keep";
    const tail = sub
      ? `${subj} ${keep} the name "${name}". It's removed when you tap Save.`
      : `${subj} ${keep} the name "${name}" but ${one ? "loses" : "lose"} its colour and icon.`;
    return `${title}\n\n${parts.join(" and ")} ${verb} it. ${tail}`;
  }

  /* ---------- recentPicks ----------
     The Add-Record quick-pick row: the most recently added (category,
     subcategory) picks of one type. `cats` is that type's settings category
     list ([{ name, subs: [{ name }] }]). Returns [{ category, sub }] newest
     first, `sub` = "" for a main-type pick; at most `limit` (default 10).
       - recency is the record's numeric createdAt (not its date), newest
         first; records without a numeric createdAt sort last; ties (equal or
         missing createdAt) go to the later array position (newer record)
       - records of another type are ignored, and so are records made by a
         recurring rule (truthy ruleId) unless the user entered them by hand
         (manual === true — stamped when "Make this recurring" was ticked on
         Add Record, on a banner Edit & Confirm, or on a banner Confirm /
         Confirm all, confirmPending; only the boot auto-confirm stays out)
       - each distinct pick appears once, at its newest occurrence; a main
         pick and a sub pick of one category are different picks
       - a category no longer in `cats` is skipped; a sub no longer under its
         category falls back to the main pick (and de-dups as such)
     Names match case-insensitively and come back in the settings' spelling.
     Pure: never mutates its inputs.
  */
  function recentPicks(records, type, cats, limit) {
    const max = limit === undefined ? 10 : limit;
    if (!Array.isArray(records) || !Array.isArray(cats)) return [];
    const lc = (x) => String(x).toLowerCase();
    const ms = (r) => (typeof r.createdAt === "number" && Number.isFinite(r.createdAt) ? r.createdAt : -Infinity);
    const picks = [];
    const seen = new Set();
    records
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => r && r.type === type && (!r.ruleId || r.manual === true) && r.category)
      .sort((a, b) => {
        const x = ms(a.r), y = ms(b.r);
        if (x !== y) return y > x ? 1 : -1;
        return b.i - a.i; // tie: the later array position (newer record) first
      })
      .forEach(({ r }) => {
        if (picks.length >= max) return;
        const cat = cats.find((c) => lc(c.name) === lc(r.category));
        if (!cat) return;
        const subs = Array.isArray(cat.subs) ? cat.subs : [];
        const sub = r.subcategory ? subs.find((x) => lc(x.name) === lc(r.subcategory)) : null;
        const key = JSON.stringify([cat.name, sub ? sub.name : ""]);
        if (seen.has(key)) return;
        seen.add(key);
        picks.push({ category: cat.name, sub: sub ? sub.name : "" });
      });
    return picks;
  }

  /* ---------- Records filter (categories, sub-categories, notes search) ----------
     The Records page filter is a Set of keys. A whole category is its bare
     name; a single sub-category is recFilterKey(category, sub). All four
     helpers are pure and never mutate their inputs.

     recFilterKey(category, sub): category + NUL + the sub trimmed and
     lower-cased. "No sub-category" (empty / blank / missing sub) is therefore
     category + NUL.
  */
  function recFilterKey(category, sub) {
    return category + "\u0000" + String(sub || "").trim().toLowerCase();
  }

  /* recFilterRows(cats, records, filter): the filter menu's rows, one per
     category of `cats` (one type's settings list, [{ name, subs: [{ name }] }]),
     in order: { name, state, subs }. `records` are the ones the filter runs
     over (active type, selected period); only category / subcategory are
     read. `filter` is the Set of keys (anything else counts as empty).
       - subs, in this order, each { name, key, on, kind }:
           "sub"    every settings sub, settings order
           "orphan" sub names found on this category's records that match no
                    settings sub (trimmed, case-insensitive); distinct
                    case-insensitively, first-seen order and spelling (trimmed)
           "none"   the no-sub row (name ""), only when there is at least one
                    row above AND a record of this category has an empty
                    (after trim) / missing subcategory
         No rows above -> subs is [].
         key = recFilterKey(category, row name); on = the whole category or
         that key is in the filter
       - state: "on" when the whole category is in the filter; else "part" when
         any key of the category is (even one whose row is not shown); else "off"
     Non-array cats / records count as empty.
  */
  function recFilterRows(cats, records, filter) {
    const list = Array.isArray(cats) ? cats : [];
    const recs = Array.isArray(records) ? records : [];
    const set = filter instanceof Set ? filter : new Set();
    const lc = (x) => String(x == null ? "" : x).trim().toLowerCase();
    return list.map((cat) => {
      const name = cat.name;
      const rows = [];
      const seen = new Set();
      (Array.isArray(cat.subs) ? cat.subs : []).forEach((s) => {
        rows.push({ name: s.name, kind: "sub" });
        seen.add(lc(s.name));
      });
      let hasNone = false;
      recs.forEach((r) => {
        if (!r || r.category !== name) return;
        const sub = String(r.subcategory == null ? "" : r.subcategory).trim();
        if (!sub) { hasNone = true; return; }
        if (seen.has(sub.toLowerCase())) return;
        seen.add(sub.toLowerCase());
        rows.push({ name: sub, kind: "orphan" });
      });
      if (rows.length && hasNone) rows.push({ name: "", kind: "none" });
      const subs = rows.map((row) => {
        const key = recFilterKey(name, row.name);
        return { name: row.name, key, on: set.has(name) || set.has(key), kind: row.kind };
      });
      let state = "off";
      if (set.has(name)) state = "on";
      else if ([...set].some((k) => typeof k === "string" && k.startsWith(name + "\u0000"))) state = "part";
      return { name, state, subs };
    });
  }

  /* recFilterToggle(filter, row, key): the filter after a tap, as a NEW Set.
     `row` is one element of recFilterRows for the current state; `key`
     undefined / null = a tap on the category row, else the tapped sub row's key.
       - category tap: drop the category and all its sub keys; then, unless it
         was fully ticked ("on"), tick the whole category
       - sub tap while the whole category is ticked: the category becomes
         partial - every other sub row stays ticked, the tapped one is off
       - sub tap otherwise: toggle that key; if that leaves every sub row of the
         category ticked, collapse back to the whole category
  */
  function recFilterToggle(filter, row, key) {
    const out = new Set(filter instanceof Set ? filter : []);
    const prefix = row.name + "\u0000";
    const dropSubKeys = () => [...out].forEach((k) => { if (typeof k === "string" && k.startsWith(prefix)) out.delete(k); });
    if (key == null) {
      out.delete(row.name);
      dropSubKeys();
      if (row.state !== "on") out.add(row.name);
      return out;
    }
    if (out.has(row.name)) {
      out.delete(row.name);
      row.subs.forEach((s) => { if (s.key !== key) out.add(s.key); });
      return out;
    }
    if (out.has(key)) out.delete(key);
    else out.add(key);
    if (row.subs.length > 0 && row.subs.every((s) => out.has(s.key))) {
      dropSubKeys();
      out.add(row.name);
    }
    return out;
  }

  /* recFilterMatch(record, filter, query): does a record pass the Records
     page's category filter AND its notes search?
       - category part: passes when `filter` is not a Set or is empty, or has
         the record's whole category, or its recFilterKey(category, sub)
       - notes part: the trimmed query is a case-insensitive substring of the
         record's notes (plain substring, so Thai works); a blank query passes
  */
  function recFilterMatch(record, filter, query) {
    const catOk = !(filter instanceof Set) || filter.size === 0
      || filter.has(record.category)
      || filter.has(recFilterKey(record.category, record.subcategory));
    if (!catOk) return false;
    const q = String(query || "").trim().toLowerCase();
    return !q || String(record.notes || "").toLowerCase().includes(q);
  }

  /* ---------- Card accent (main category colour on record cards) ----------
     normalizeCardAccent(v): the stored settings.cardAccent value — v when it
     is exactly "none", "stripe", "badge" or "ring", else "none" (missing,
     unknown, other case, non-string). Pure.
  */
  const CARD_ACCENTS = ["none", "stripe", "badge", "ring"];
  function normalizeCardAccent(v) {
    return CARD_ACCENTS.includes(v) ? v : "none";
  }

  /* cardAccentParts(mode, hasSub): which decorations a record card gets, as
     { stripe, badge, ring, namePill, subTint } (all booleans). `mode` goes
     through normalizeCardAccent; `hasSub` is truthiness (the record's
     subcategory).
       none   -> nothing
       stripe -> stripe (every card)
       badge  -> badge, only with a sub
       ring   -> ring and subTint only with a sub; namePill on every card
  */
  function cardAccentParts(mode, hasSub) {
    const m = normalizeCardAccent(mode);
    const sub = !!hasSub;
    return {
      stripe: m === "stripe",
      badge: m === "badge" && sub,
      ring: m === "ring" && sub,
      namePill: m === "ring",
      subTint: m === "ring" && sub,
    };
  }

  /* groupByDay(list): groups a record list by its exact `date` string, as
     [{ date, items }] — groups in first-seen order, items in input order
     (so a newest-first list stays newest-first). A non-array gives [];
     an item that is null or whose `date` is not a string is skipped. Pure:
     the input list is not changed.
  */
  function groupByDay(list) {
    if (!Array.isArray(list)) return [];
    const groups = [];
    const byDate = new Map();
    list.forEach((item) => {
      if (!item || typeof item.date !== "string") return;
      let g = byDate.get(item.date);
      if (!g) {
        g = { date: item.date, items: [] };
        byDate.set(item.date, g);
        groups.push(g);
      }
      g.items.push(item);
    });
    return groups;
  }

  /* dayLabelPrefix(date, today): the friendly prefix for a day heading —
     "Today" when `date` is `today`, "Yesterday" when it is the day before
     `today`, else "". Both are YYYY-MM-DD strings; anything else (non-string
     or malformed) gives "". The day before is worked out in UTC so month,
     year and leap-day boundaries come out right.
  */
  function dayLabelPrefix(date, today) {
    const ISO = /^\d{4}-\d{2}-\d{2}$/;
    if (typeof date !== "string" || typeof today !== "string") return "";
    if (!ISO.test(date) || !ISO.test(today)) return "";
    if (date === today) return "Today";
    const y = Number(today.slice(0, 4));
    const m = Number(today.slice(5, 7));
    const d = Number(today.slice(8, 10));
    const prev = new Date(Date.UTC(y, m - 1, d) - 86400000);
    const pad = (n, w) => String(n).padStart(w, "0");
    const yesterday = pad(prev.getUTCFullYear(), 4) + "-" + pad(prev.getUTCMonth() + 1, 2) + "-" + pad(prev.getUTCDate(), 2);
    return date === yesterday ? "Yesterday" : "";
  }

  /* ---------- Category editor helpers ----------
     iconsInUse(cats): the distinct icon ids used by one type's categories
     ([{ icon, subs: [{ icon? }] }]) and by their sub-categories that have an
     icon of their own (a sub with none follows its category, so adds nothing).
     Blank / non-string icons are skipped; first-seen order. Pure.
  */
  function iconsInUse(cats) {
    if (!Array.isArray(cats)) return [];
    const out = [];
    const add = (id) => {
      if (typeof id === "string" && id && !out.includes(id)) out.push(id);
    };
    cats.forEach((c) => {
      if (!c) return;
      add(c.icon);
      (Array.isArray(c.subs) ? c.subs : []).forEach((s) => s && add(s.icon));
    });
    return out;
  }

  /* categoryDraftError(draft, cats): "" when the Edit-category draft
     ({ id, name, subs: [{ name }] }) can be saved, else the first problem, as
     the message to show. `cats` is that type's category list. Checked in
     order:
       1. category name blank (trimmed)
       2. another category (different id) has the same name — trimmed,
          case-insensitive; re-casing the category's own name is fine
       3. any sub-category name blank
       4. two sub-categories share a name — trimmed, case-insensitive
     Messages quote the trimmed name as typed. Pure.
  */
  function categoryDraftError(draft, cats) {
    const name = String((draft && draft.name) || "").trim();
    if (!name) return "Enter a category name.";
    const lc = (x) => String(x).trim().toLowerCase();
    const others = Array.isArray(cats) ? cats : [];
    if (others.some((c) => c && c.id !== draft.id && lc(c.name) === lc(name)))
      return `A category named "${name}" already exists.`;
    const subs = Array.isArray(draft.subs) ? draft.subs : [];
    const names = subs.map((s) => String((s && s.name) || "").trim());
    if (names.some((n) => !n)) return "Enter a name for every sub-category.";
    const seen = new Set();
    for (const n of names) {
      if (seen.has(n.toLowerCase())) return `Two sub-categories are both named "${n}".`;
      seen.add(n.toLowerCase());
    }
    return "";
  }

  // The colour sheet's preset swatches, in display order (6 per row).
  const COLOR_PRESETS = [
    "#7c5cff", "#9d7dff", "#b06bff", "#ff6b81", "#ff8fa3", "#ff5a5a",
    "#ff8a3d", "#ffb066", "#ffd166", "#3ddc97", "#00c2a8", "#00d2b4",
    "#5cd0ff", "#2f93ff", "#3b7dd8", "#2b2f45", "#5a6072", "#8b93a7",
  ];

  /* ---------- withTimeout ----------
     withTimeout(work, ms, env): runs work(signal) and settles with its result,
     or rejects with an Error named "TimeoutError" once `ms` have passed —
     even when work ignores the signal, so a stalled request can never keep a
     caller waiting longer than `ms`. The signal aborts the request at the
     same time: AbortSignal.timeout(ms) where the browser has it, otherwise
     (older Safari) an AbortController aborted by the same timer; with
     neither, work gets no signal and only the timer bounds the wait.
     env: { setTimeout, clearTimeout, AbortSignal, AbortController } —
     injectable for tests; makeRateService passes the browser's.
  */
  function withTimeout(work, ms, env) {
    const AS = env.AbortSignal;
    const AC = env.AbortController;
    let controller = null;
    let signal;
    if (AS && typeof AS.timeout === "function") signal = AS.timeout(ms);
    else if (typeof AC === "function") { controller = new AC(); signal = controller.signal; }
    return new Promise((resolve, reject) => {
      const timer = env.setTimeout(() => {
        if (controller) controller.abort();
        const err = new Error("Timed out after " + ms + " ms");
        err.name = "TimeoutError";
        reject(err);
      }, ms);
      // A settle after the timeout is a no-op (the promise already rejected).
      Promise.resolve().then(() => work(signal)).then(
        (v) => { env.clearTimeout(timer); resolve(v); },
        (e) => { env.clearTimeout(timer); reject(e); }
      );
    });
  }

  // Every FX request (each Frankfurter / currency-api URL, answer included)
  // gives up after this long; a timeout is treated as a network failure.
  const FX_TIMEOUT_MS = 8000;

  /* ---------- Rate service factory ----------
     deps:
       fetch        — fetch implementation; called as fetch(url, { signal })
       storage      — localStorage-like { getItem, setItem } (optional)
       now          — () => Date  (defaults to () => new Date())
       isEcb        — (currency) => boolean (both-ECB pairs use Frankfurter; others use currency-api)
       rateKey      — storage key (default "fin_rates")
       timeoutMs    — per-request timeout (default FX_TIMEOUT_MS, 8 s)
       setTimeout, clearTimeout, AbortSignal, AbortController — default to
                      the globals; injectable for tests (null = "missing")
  */
  function makeRateService(deps) {
    const {
      fetch: fetchFn,
      storage,
      now = () => new Date(),
      isEcb,          // (currency) => boolean — pairs with BOTH codes in the
                      // ECB set use Frankfurter; everything else currency-api
      rateKey = "fin_rates",
      timeoutMs = FX_TIMEOUT_MS,
    } = deps || {};
    const pick = (name, fallback) => (deps && name in deps ? deps[name] : fallback);
    const timerEnv = {
      setTimeout: pick("setTimeout", (fn, ms) => setTimeout(fn, ms)),
      clearTimeout: pick("clearTimeout", (t) => clearTimeout(t)),
      AbortSignal: pick("AbortSignal", typeof AbortSignal !== "undefined" ? AbortSignal : null),
      AbortController: pick("AbortController", typeof AbortController !== "undefined" ? AbortController : null),
    };
    // One FX request: the response's JSON (null for a non-OK answer). Throws
    // on a network failure or after timeoutMs — callers catch both alike.
    function fetchJson(url) {
      return withTimeout(async (signal) => {
        const res = await fetchFn(url, signal ? { signal } : undefined);
        if (!res || !res.ok) return null;
        return res.json();
      }, timeoutMs, timerEnv);
    }

    let rateCache = {};
    if (storage) {
      try { rateCache = JSON.parse(storage.getItem(rateKey) || "{}"); } catch { rateCache = {}; }
    }

    function todayStr() {
      return now().toISOString().slice(0, 10);
    }

    async function fetchFrankfurter(from, to, d) {
      try {
        const j = await fetchJson(
          `https://api.frankfurter.dev/v1/${d}?from=${from}&to=${to}`
        );
        const rate = Number(j && j.rates && j.rates[to]);
        return rate && isFinite(rate) ? rate : null;
      } catch { return null; }
    }

    // fawazahmed0 currency-api — ~200 ISO codes (VND, LAK, KHR, TWD, ...).
    // Lowercase codes; payload { date, {from}: { {to}: rate } }. jsDelivr
    // primary with a Cloudflare mirror, per the project's own guidance.
    async function fetchCurrencyApi(from, to, d, today) {
      const tag = d === today ? "latest" : d;
      const f = from.toLowerCase();
      const t = to.toLowerCase();
      const urls = [
        `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${tag}/v1/currencies/${f}.json`,
        `https://${tag}.currency-api.pages.dev/v1/currencies/${f}.json`,
      ];
      for (const url of urls) {
        try {
          const j = await fetchJson(url); // a timeout tries the mirror next
          if (!j) continue;
          const rate = Number(j && j[f] && j[f][t]);
          if (rate && isFinite(rate)) return rate;
        } catch {}
      }
      return null;
    }

    async function getRate(from, to, date) {
      if (from === to) return 1;
      const today = todayStr();
      const d = !date || date > today ? today : date;
      const key = `${d}:${from}:${to}`;
      if (rateCache[key] != null) return rateCache[key];
      const rate = (isEcb && isEcb(from) && isEcb(to))
        ? await fetchFrankfurter(from, to, d)
        : await fetchCurrencyApi(from, to, d, today);
      if (rate == null) return null; // graceful: offline / unavailable
      rateCache[key] = rate;
      if (storage) {
        try { storage.setItem(rateKey, JSON.stringify(rateCache)); } catch {}
      }
      return rate;
    }

    function pairAutoConvertible(from, to) {
      return !!from && !!to && from !== to;
    }

    async function attachConversion(r, manualRate, defaultCurrency, markupPct) {
      const def = defaultCurrency || "THB";
      clearConversionFields(r);
      if (!r.currency || r.currency === def) return r;

      const today = todayStr();
      const rateDate = !r.date || r.date > today ? today : r.date;

      // A user-typed rate (e.g. from a card statement) wins outright and
      // never gets the markup — it already reflects the real charge.
      const mr = Number(manualRate);
      if (Number.isFinite(mr) && mr > 0) {
        r.convertedCurrency = def;
        r.convertedAmount = Math.round(r.amount * mr * 100) / 100;
        r.rate = mr;
        r.rateDate = rateDate;
        r.manualRate = true;
        return r;
      }

      const base = await getRate(r.currency, def, r.date);
      if (base == null) { r.rateUnavailable = true; return r; }
      const pct = Number(markupPct) || 0;
      const effective = applyMarkup(base, pct);
      r.convertedCurrency = def;
      r.convertedAmount = Math.round(r.amount * effective * 100) / 100;
      r.rate = effective;
      r.rateDate = rateDate;
      if (pct > 0) r.fxMarkupPct = pct;
      return r;
    }

    return {
      getRate,
      attachConversion,
      pairAutoConvertible,
      _getCache: () => rateCache,
      _setCache: (c) => { rateCache = c || {}; },
    };
  }

  /* ---------- currencyChoices ----------
     An item keeps its own currency even after it was removed from the
     user's list — an editor must still be able to show and save it. Returns
     a NEW array: list, plus current appended when it's a non-empty string
     not already in list. Never mutates list.
  */
  function currencyChoices(list, current) {
    const l = Array.isArray(list) ? list.slice() : [];
    if (current && !l.includes(current)) l.push(current);
    return l;
  }

  /* ---------- iconHref ----------
     Generic icon-choice resolver shared by the home-screen icon and both
     header icons. "yoimiya" always wins; "custom" only resolves to the
     stored picture when it's a valid data:image/ string; anything else
     (including an unrecognized choice) falls back to walletSrc.
  */
  function iconHref(choice, custom, walletSrc) {
    if (choice === "yoimiya") return "./icon.png";
    if (choice === "custom" && typeof custom === "string" && custom.startsWith("data:image/")) {
      return custom;
    }
    return walletSrc;
  }

  /* ---------- homeIconHref ----------
     Picks the apple-touch-icon href for settings.homeIcon. Falls back to
     the wallet PNG (the default) for anything unrecognized, including a
     "custom" pick whose stored picture is missing or not a data:image/ URL.
  */
  function homeIconHref(s) {
    return iconHref(s && s.homeIcon, s && s.homeIconCustom, "./icon-wallet.png");
  }

  /* ---------- effectiveIconChoice ----------
     Which tile is really in effect for a (choice, custom) pair — the same
     resolution iconHref does, but naming the tile instead of the href. Used
     so a "custom" pick with no valid picture highlights "wallet" instead.
  */
  function effectiveIconChoice(choice, custom) {
    if (choice === "yoimiya") return "yoimiya";
    if (choice === "custom" && typeof custom === "string" && custom.startsWith("data:image/")) {
      return "custom";
    }
    return "wallet";
  }

  /* ---------- headerIconHref ----------
     Picks the header-icon href for the given mode ("debt" or anything else,
     treated as finance), reading that mode's choice + stored picture off
     settings `s` and defaulting to that mode's own wallet PNG (rose for
     debt).
  */
  function headerIconHref(s, mode) {
    if (mode === "debt") {
      return iconHref(s && s.headerIconDebtChoice, s && s.headerIconDebt, "./icon-wallet-red.png");
    }
    return iconHref(s && s.headerIconFinanceChoice, s && s.headerIconFinance, "./icon-wallet.png");
  }

  /* ---------- iconChoiceFromPicture ----------
     The header-choice inference rule, standalone: "custom" when `pic` is a
     data:image/ string, else "wallet". Shared by migrateIconChoices (below)
     and by buildSettingsPayload's fallback for a missing header choice, so
     the rule lives in exactly one place.
  */
  function iconChoiceFromPicture(pic) {
    return typeof pic === "string" && pic.startsWith("data:image/") ? "custom" : "wallet";
  }

  /* ---------- migrateIconChoices ----------
     Mutates and returns settings object `s` (no-op for null/non-object):
     for each header slot, an invalid/missing choice becomes "custom" when
     that slot's stored picture is a data:image/ string, else "wallet" — so
     a never-changed header (no choice field yet, no picture) lands on
     Wallet instead of the old implicit Yoimiya default. Also normalizes the
     home-icon fields the same way loadStore used to do inline.
  */
  function migrateIconChoices(s) {
    if (!s || typeof s !== "object") return s;
    const CHOICES = ["wallet", "yoimiya", "custom"];
    if (!CHOICES.includes(s.headerIconFinanceChoice)) {
      s.headerIconFinanceChoice = iconChoiceFromPicture(s.headerIconFinance);
    }
    if (!CHOICES.includes(s.headerIconDebtChoice)) {
      s.headerIconDebtChoice = iconChoiceFromPicture(s.headerIconDebt);
    }
    if (!CHOICES.includes(s.homeIcon)) s.homeIcon = "wallet";
    if (s.homeIconCustom === undefined) s.homeIconCustom = null;
    return s;
  }

  /* ---- Drive backup helpers (pure: time comes in as arguments) ---- */

  /* isStoreEmpty(store): true when there is nothing worth protecting —
     no records and no debts. Categories, people, settings and recurring
     rules alone do not count. Non-objects count as empty. */
  function isStoreEmpty(store) {
    if (!store || typeof store !== "object") return true;
    const has = (a) => Array.isArray(a) && a.length > 0;
    return !has(store.records) && !has(store.debts);
  }

  /* driveBackupName(date): "munitrakr-backup-YYYY-MM-DD.json" from the
     LOCAL calendar date of `date`. */
  function driveBackupName(date) {
    const p = (n) => String(n).padStart(2, "0");
    return "munitrakr-backup-" + date.getFullYear() + "-" + p(date.getMonth() + 1) + "-" + p(date.getDate()) + ".json";
  }

  /* parseDriveBackupName(name): "YYYY-MM-DD" for a daily backup name with a
     real calendar date; null for anything else (kept files, other files). */
  function parseDriveBackupName(name) {
    if (typeof name !== "string") return null;
    const m = /^munitrakr-backup-(\d{4}-\d{2}-\d{2})\.json$/.exec(name);
    if (!m) return null;
    const [y, mo, d] = m[1].split("-").map(Number);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return m[1];
  }

  /* keptBackupName(ymd): the name a "keep forever" copy gets. */
  function keptBackupName(ymd) {
    return "munitrakr-backup-" + ymd + "-kept.json";
  }

  /* sortedBackups(files): parseable daily backups as { file, ymd }, newest
     date first, ties in input order. Does not mutate the input. */
  function sortedBackups(files) {
    const out = [];
    (Array.isArray(files) ? files : []).forEach((file, i) => {
      const ymd = file ? parseDriveBackupName(file.name) : null;
      if (ymd) out.push({ file, ymd, i });
    });
    out.sort((a, b) => (a.ymd < b.ymd ? 1 : a.ymd > b.ymd ? -1 : a.i - b.i));
    return out;
  }

  /* pickBackupsToDelete(files, keep = 30): the file objects beyond the
     newest `keep` daily backups. Unparseable names are never returned. */
  function pickBackupsToDelete(files, keep) {
    const n = keep === undefined ? 30 : keep;
    return sortedBackups(files).slice(n).map((x) => x.file);
  }

  /* latestBackup(files): the newest daily backup file object, or null. */
  function latestBackup(files) {
    const s = sortedBackups(files);
    return s.length ? s[0].file : null;
  }

  /* shouldAutoBackup(o): the scheduler's gate. Hard blockers first, then the
     per-trigger rule: manual always; change/hidden only when dirty;
     visible/launch when dirty or the last success is over 24 h old. */
  function shouldAutoBackup(o) {
    if (!o.connected || !o.online || o.empty || o.running || o.checkPending) return false;
    switch (o.trigger) {
      case "manual": return true;
      case "change":
      case "hidden": return !!o.dirty;
      case "visible":
      case "launch":
        return !!(o.dirty || !o.lastSuccessAt || o.now - o.lastSuccessAt > 24 * 3600 * 1000);
      default: return false;
    }
  }

  /* relativeBackupTime(ms, now, fmtDate): "just now" / "N min ago" /
     "N h ago" (same local day) / "yesterday" / fmtDate(date). */
  function relativeBackupTime(ms, now, fmtDate) {
    const diff = now - ms;
    if (diff < 60 * 1000) return "just now";
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return mins + " min ago";
    const then = new Date(ms);
    const cur = new Date(now);
    const dayNo = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    const days = Math.round((dayNo(cur) - dayNo(then)) / 86400000);
    if (diff < 24 * 3600 * 1000 && days === 0) return Math.floor(diff / 3600000) + " h ago";
    if (days === 1) return "yesterday";
    return fmtDate(then);
  }

  /* syncButtonState(o): the cloud button's state. Order matters:
     hidden > problem > busy > offline > pending > ok. */
  function syncButtonState(o) {
    if (!o.connected && !o.revoked) return "hidden";
    const k = o.lastErrorKind;
    if (o.revoked || k === "drive" || k === "server" || k === "revoked") return "problem";
    if (o.running) return "busy";
    if (k === "offline" || (o.online === false && (o.dirty || o.checkPending))) return "offline";
    if (o.dirty || o.checkPending) return "pending";
    return "ok";
  }

  /* ---------- New / edited row flash (v102) ----------
     A save asks for its rows to be animated with a one-shot request; the
     first render after the save consumes it (app.js pendingFlash).
     flashRequest(ids, kind, scope, personIds): the request, or null when
     there is nothing to find. ids = record or debt ids (non-empty strings,
     de-duplicated); kind "edit" = glow only, anything else "new" (slide in +
     glow); scope "debts" (DebtTrakr lists) or "records" (MuniTrakr lists);
     personIds = the people whose debt-dashboard card glows. */
  function flashRequest(ids, kind, scope, personIds) {
    const clean = (a) => Array.from(new Set((Array.isArray(a) ? a : [])
      .filter((x) => typeof x === "string" && x !== "")));
    const rowIds = clean(ids);
    const people = clean(personIds);
    if (!rowIds.length && !people.length) return null;
    return {
      ids: rowIds,
      kind: kind === "edit" ? "edit" : "new",
      scope: scope === "debts" ? "debts" : "records",
      personIds: people,
    };
  }
  /* flashTarget(flash, o): where a render consuming `flash` plays it, or null.
     o = { scope, view, mode } of the consumer (refresh() is "records",
     the DebtTrakr re-render is "debts") and the screen being looked at. Only
     the list on that screen plays: dashboard Recent (#dashRecordsList) or the
     Records page (#bulkList) in MuniTrakr; the debt dashboard's person cards
     (#dbtPersonList, by person id, glow only), a person's history (#phList)
     or All debt records (#dbtRecList) in DebtTrakr.
     Returns { list, key: "id" | "personId", ids, kind }. */
  function flashTarget(flash, o) {
    if (!flash || !o || flash.scope !== o.scope) return null;
    const rows = (list) => (flash.ids.length
      ? { list, key: "id", ids: flash.ids.slice(), kind: flash.kind } : null);
    if (o.scope === "records") {
      if (o.mode !== "finance") return null;
      if (o.view === "dashboard") return rows("dashRecordsList");
      if (o.view === "records") return rows("bulkList");
      return null;
    }
    if (o.mode !== "debt") return null;
    if (o.view === "dashboard")
      return flash.personIds.length
        ? { list: "dbtPersonList", key: "personId", ids: flash.personIds.slice(), kind: "edit" }
        : null;
    if (o.view === "person-history") return rows("phList");
    if (o.view === "debt-records") return rows("dbtRecList");
    return null;
  }
  /* flashClass(kind, reduceMotion): the row's class — "rec-flash-new"
     (slide in + glow) for a new row, "rec-flash-glow" for an edit or when
     the phone asks for reduced motion. */
  function flashClass(kind, reduceMotion) {
    return kind === "new" && !reduceMotion ? "rec-flash-new" : "rec-flash-glow";
  }
  /* flashNeedsScroll(rect, band): true when the row's box ({top, bottom},
     viewport px) is not wholly inside the visible band ({top, bottom}: the
     viewport less the top bar + sticky day label and the bottom dock/FAB). */
  function flashNeedsScroll(rect, band) {
    return rect.top < band.top || rect.bottom > band.bottom;
  }

  /* ---------- Sheet and drag-handle accessibility (v102) ----------
     The pure parts of app.js's sheet focus handling (the a11y section next
     to syncModalLock) and makeDraggable's arrow keys. */
  /* focusTrapStep(count, current, shift): the index Tab (shift = Shift+Tab)
     moves to among a sheet's `count` focusable controls when `current` is
     focused (-1 = the sheet container itself, or focus is outside the
     sheet): one step, wrapping at both ends; from -1, Tab goes to the first
     and Shift+Tab to the last. -1 when the sheet has nothing to focus (focus
     stays on the container). */
  function focusTrapStep(count, current, shift) {
    if (!(count > 0)) return -1;
    if (!(current >= 0 && current < count)) return shift ? count - 1 : 0;
    return shift ? (current - 1 + count) % count : (current + 1) % count;
  }
  /* topSheetIndex(sheets): sheets = [{ open, z }] in page order → the index
     of the open one drawn on top (highest z; equal z → the later one, as
     the browser paints it), or -1 when none is open. */
  function topSheetIndex(sheets) {
    let best = -1;
    (sheets || []).forEach((s, i) => {
      if (!s || !s.open) return;
      if (best < 0 || (Number(s.z) || 0) >= (Number(sheets[best].z) || 0)) best = i;
    });
    return best;
  }
  /* reorderStep(index, length, key): where ArrowUp / ArrowDown moves the item
     at `index` of a `length`-long list — one place, never past either end;
     any other key, or an index outside the list, returns `index` (no move). */
  function reorderStep(index, length, key) {
    const d = key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0;
    if (!d || !(index >= 0 && index < length)) return index;
    const j = index + d;
    return j < 0 || j >= length ? index : j;
  }
  /* moveItem(arr, from, to): moves arr[from] to position `to` in place (the
     others keep their order) and returns arr; out-of-range → unchanged. */
  function moveItem(arr, from, to) {
    if (!Array.isArray(arr) || !(from >= 0 && from < arr.length) || !(to >= 0 && to < arr.length))
      return arr;
    const [it] = arr.splice(from, 1);
    arr.splice(to, 0, it);
    return arr;
  }
  /* isTextEntry(tagName, type, contentEditable): true for a field that brings
     up the phone's keyboard or a picker when focused (text-like inputs,
     date/number inputs, textarea, select, contenteditable) — app.js never
     moves focus into one of these by itself after a tap. */
  const NON_TEXT_INPUTS = ["button", "submit", "reset", "checkbox", "radio", "range", "color", "file", "image", "hidden"];
  function isTextEntry(tagName, type, contentEditable) {
    if (contentEditable) return true;
    const tag = String(tagName || "").toUpperCase();
    if (tag === "TEXTAREA" || tag === "SELECT") return true;
    if (tag !== "INPUT") return false;
    return !NON_TEXT_INPUTS.includes(String(type || "text").toLowerCase());
  }

  /* humanSize(bytes): "<1 KB", "N KB" or "N.N MB". */
  function humanSize(bytes) {
    if (bytes < 1024) return "<1 KB";
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  return {
    reconcileRenames, makeRateService, withTimeout, FX_TIMEOUT_MS, currencyChoices,
    iconHref, homeIconHref, effectiveIconChoice, headerIconHref,
    iconChoiceFromPicture, migrateIconChoices,
    amountInDefault, countNotCounted, applyMarkup, clearConversionFields,
    MAX_AMOUNT, roundCents, checkAmount, tooSmallToConvertError,
    planReconversion, summarizeTotals, summaryAverage, yearsAverage, categoryBreakdown, summaryBreakdown,
    reconversionMarkupPct, dedupeGetRate, mapLimit, recentPicks, labelSqueeze, labelWords, countCategoryUse, categoryUseMessage,
    recFilterKey, recFilterRows, recFilterToggle, recFilterMatch,
    iconsInUse, categoryDraftError, COLOR_PRESETS,
    normalizeCardAccent, cardAccentParts,
    groupByDay, dayLabelPrefix,
    isStoreEmpty, driveBackupName, parseDriveBackupName, keptBackupName,
    pickBackupsToDelete, latestBackup, shouldAutoBackup, relativeBackupTime,
    syncButtonState, humanSize,
    flashRequest, flashTarget, flashClass, flashNeedsScroll,
    focusTrapStep, topSheetIndex, reorderStep, moveItem, isTextEntry,
  };
});
