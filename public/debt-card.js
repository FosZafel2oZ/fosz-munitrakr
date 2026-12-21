/* MuniTrakr debt share-card renderer.
   debtCardModel() is pure (every string + flag the card shows) and Node-testable.
   renderDebtCard() draws that model onto a canvas — browser only. */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory(require("./finance-helpers").amountInDefault);
  } else {
    // finance-helpers.js loads first in index.html and exports the global.
    Object.assign(root, factory(root.amountInDefault));
  }
})(typeof window !== "undefined" ? window : globalThis, function (sharedAmountInDefault) {

  // Transition guard (v86, mixed service-worker cache): with an older cached
  // finance-helpers.js (no amountInDefault global) or an older cached app.js
  // (no defaultCurrency passed), count every debt the pre-v86 way
  // (convertedAmount ?? amount) instead of throwing. That is the OLD
  // behaviour, not a second copy of the v86 rule.
  function amountInDefault(item, defaultCurrency) {
    if (typeof sharedAmountInDefault !== "function" || !defaultCurrency) {
      if (!item || typeof item !== "object") return null;
      return Number(item.convertedAmount != null ? item.convertedAmount : item.amount);
    }
    return sharedAmountInDefault(item, defaultCurrency);
  }

  // Money: whole amounts stay clean ("450"), fractional ones always show both
  // cents ("4,162.37", "11,111,111.10" — never a lone "….1").
  // The locale is the phone's (undefined) unless a test pins one.
  let numLocale;
  function setNumLocale(loc) { numLocale = loc; }
  function fmtNum(v) {
    const n = Number(v);
    const whole = Number.isInteger(n);
    return n.toLocaleString(numLocale, {
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    });
  }

  // Direction rule: which record types point money "out" (+1, they owe more /
  // I owe less) vs "in" (-1). Shared by the single card and the statement.
  function signOf(type) {
    return (type === "lend" || type === "pay-back") ? 1 : -1;
  }

  // Running balances are always expressed in the default currency, via the
  // shared finance-helpers amountInDefault (null = "not counted"). The app
  // refuses to share a not-counted debt; if one still reaches these models it
  // moves no balance (never a stale or raw foreign number).

  // Turns a debt + its context into every string the card draws. Pure: no
  // canvas, no DOM, no store access — so the wording and the running-balance
  // math can be tested in Node.
  function debtCardModel(o) {
    const opts = o || {};
    const debt = opts.debt || {};
    const lang = opts.language === "th" ? "th" : "en";
    const me = opts.userName || "Me";
    const them = opts.personName || "(deleted person)";
    const defaultCurrency = opts.defaultCurrency || "";
    const balanceBefore = Number(opts.balanceBefore) || 0;

    // Full sentence so the recipient knows who's involved without app context.
    const tagSentence = lang === "th"
      ? (debt.type === "lend"      ? them + " ยืมเงินจาก " + me :
         debt.type === "borrow"    ? me   + " ยืมเงินจาก " + them :
         debt.type === "paid-back" ? them + " คืนเงินให้ " + me :
         debt.type === "pay-back"  ? me   + " คืนเงินให้ " + them : "")
      : (debt.type === "lend"      ? them + " borrowed from " + me :
         debt.type === "borrow"    ? me   + " borrowed from " + them :
         debt.type === "paid-back" ? them + " paid back to "  + me :
         debt.type === "pay-back"  ? me   + " paid back to "  + them : "");

    const direction = signOf(debt.type) > 0 ? "out" : "in";

    const showConverted =
      debt.convertedAmount != null && debt.convertedCurrency &&
      debt.convertedCurrency !== debt.currency;
    const convertedText = showConverted
      ? "≈ " + fmtNum(debt.convertedAmount) + " " + debt.convertedCurrency +
        (debt.rate
          ? " @ " + Number(debt.rate).toLocaleString(undefined, { maximumFractionDigits: 4 })
          : "")
      : null;

    const recordAmtInDefault = amountInDefault(debt, defaultCurrency);
    const counted = recordAmtInDefault !== null;

    const delta = counted ? (direction === "out" ? 1 : -1) * recordAmtInDefault : 0;
    // In integer cents, the same way debts.js sums (each amount rounded to
    // cents, then added), so the card says "Settled" exactly when the debt
    // list does — 14.6 + 0.15 − 14.75 settles, and so does a legacy 0.005
    // (1 cent there) paid back against 0.01.
    const beforeCents = Math.round(balanceBefore * 100);
    const deltaCents = (direction === "out" ? 1 : -1) * Math.round(Math.abs(delta) * 100);
    const newCents = beforeCents + deltaCents;
    // Magnitudes only — the operator carries direction, so the equation reads
    // the same whether the cycle is "they owe me" or "I owe them". No math
    // line for a not-counted record (it would read "X − 0").
    const grows = balanceBefore === 0 ? true : (Math.sign(delta) === Math.sign(balanceBefore));
    const mathText = (balanceBefore === 0 || !counted)
      ? null
      : fmtNum(Math.abs(balanceBefore)) + (grows ? " + " : " − ") + fmtNum(Math.abs(delta));

    const rawNotes = debt.notes ? String(debt.notes).replace(/\s+/g, " ").trim() : "";

    return {
      name: them,
      tagSentence,
      direction,
      amountText: fmtNum(debt.amount),
      currencyText: debt.currency || "",
      dateText: debt.date || "",
      convertedText,
      notesText: rawNotes || null,
      notesLabel: lang === "th" ? "โน้ต" : "Notes",
      outstandingLabel: lang === "th" ? "ยอดคงค้าง" : "Outstanding",
      mathText,
      totalText: fmtNum(Math.abs(newCents) / 100),
      totalCurrency: defaultCurrency,
      isSettled: newCents === 0 && beforeCents !== 0,
      settledLabel: lang === "th" ? "เคลียร์แล้ว" : "Settled",
    };
  }

  // Content model for the multi-record statement image: several selected
  // debts with one person, rolled into oldest-first rows, a subtotal (the
  // net, with an equation listing every record) when every row is counted,
  // and a running-balance footer that mirrors debtCardModel's. Pure: no DOM,
  // canvas or store access, and never `new Date(str)`.
  function statementModel(o) {
    const opts = o || {};
    const lang = opts.language === "th" ? "th" : "en";
    const me = opts.userName || "Me";
    const them = opts.personName || "(deleted person)";
    const defaultCurrency = opts.defaultCurrency || "";
    const balanceAfter = Number(opts.balanceAfter) || 0;

    const EN_MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const TH_MONTHS = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];
    const months = lang === "th" ? TH_MONTHS : EN_MONTHS;
    const RANGE_SEP = " – ";

    // Split "YYYY-MM-DD" by hand — never `new Date(str)` (locale/timezone drift).
    function ymd(str) {
      const p = String(str || "").split("-");
      return { y: p[0] || "", m: Number(p[1]) || 1, d: Number(p[2]) || 1 };
    }
    function shortDate(str) {
      const p = ymd(str);
      return p.d + " " + months[p.m - 1];
    }
    function fullEdge(p) {
      return p.d + " " + months[p.m - 1] + " " + p.y;
    }

    // Chronological order: date asc, then createdAt asc, then id asc (string
    // compare) — the app's rule, debts.js debtChronoCmp.
    const debts = (opts.debts || []).slice().sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      const t = (a.createdAt || 0) - (b.createdAt || 0);
      if (t !== 0) return t;
      const ai = a.id == null ? "" : String(a.id);
      const bi = b.id == null ? "" : String(b.id);
      return ai < bi ? -1 : ai > bi ? 1 : 0;
    });

    function kindText(type) {
      if (lang === "th") {
        return type === "lend" ? them + " ยืม" :
               type === "paid-back" ? them + " คืน" :
               type === "borrow" ? me + " ยืม" :
               type === "pay-back" ? me + " คืน" : "";
      }
      return type === "lend" ? them + " borrowed" :
             type === "paid-back" ? them + " paid back" :
             type === "borrow" ? me + " borrowed" :
             type === "pay-back" ? me + " paid back" : "";
    }

    let netCents = 0;
    let allCounted = true;
    // Each side's counted amounts in whole cents, in row (chronological)
    // order — the terms of the subtotal equation.
    const outTerms = [];
    const inTerms = [];

    const rows = debts.map((d) => {
      const amt = amountInDefault(d, defaultCurrency);
      const sign = signOf(d.type);
      // A not-counted row shows its original amount + currency and is left
      // out of the net (and suppresses the subtotal, which would no longer be
      // the sum of the rows shown).
      if (amt === null) {
        allCounted = false;
      } else {
        const cents = Math.round(amt * 100);
        netCents += sign * cents;
        (sign > 0 ? outTerms : inTerms).push(cents);
      }

      const rawNotes = d.notes ? String(d.notes).replace(/\s+/g, " ").trim() : "";
      return {
        dateText: shortDate(d.date),
        kindText: kindText(d.type),
        direction: sign > 0 ? "out" : "in",
        // The renderer colours a counted row's amount by direction; a
        // not-counted one (original amount + currency) stays plain.
        counted: amt !== null,
        notesText: rawNotes || null,
        amountText: amt === null ? (fmtNum(d.amount) + " " + (d.currency || "")).trim() : fmtNum(amt),
      };
    });

    let rangeText = "";
    if (debts.length) {
      const firstDate = debts[0].date;
      const lastDate = debts[debts.length - 1].date;
      const first = ymd(firstDate);
      const last = ymd(lastDate);
      if (firstDate === lastDate) {
        rangeText = fullEdge(last);
      } else if (first.y === last.y && first.m === last.m) {
        rangeText = first.d + RANGE_SEP + fullEdge(last);
      } else if (first.y === last.y) {
        rangeText = first.d + " " + months[first.m - 1] + RANGE_SEP + fullEdge(last);
      } else {
        rangeText = fullEdge(first) + RANGE_SEP + fullEdge(last);
      }
    }

    // Subtotal = the selection's net, as a magnitude, whenever every row is
    // counted; subtotalDirection says which way it points (null at exactly 0).
    const hasSubtotal = debts.length > 0 && allCounted;
    const subtotalText = hasSubtotal ? fmtNum(Math.abs(netCents) / 100) : null;
    const subtotalLabel = hasSubtotal
      ? (lang === "th" ? "รวม " + debts.length + " รายการ"
                        : "Total of " + debts.length + " records")
      : null;
    const subtotalDirection = hasSubtotal && netCents !== 0
      ? (netCents > 0 ? "out" : "in")
      : null;

    // Every subtotal gets an equation that lists every record, magnitudes
    // only like the footer's mathText: the larger side's terms first (joined
    // with " + "), then each term of the smaller side after " − ";
    // chronological within a side, and the "out" side first when the two are
    // equal. A same-direction selection has one side, so it reads as a plain
    // " + " list.
    let subtotalMathText = null;
    if (hasSubtotal) {
      const outFirst = !inTerms.length || (outTerms.length > 0 && netCents >= 0);
      const plus = outFirst ? outTerms : inTerms;
      const minus = outFirst ? inTerms : outTerms;
      subtotalMathText =
        plus.map((c) => fmtNum(c / 100)).join(" + ") +
        minus.map((c) => " − " + fmtNum(c / 100)).join("");
    }

    // "Previous" is defined backwards from the caller-supplied balanceAfter so
    // the footer's math always adds up: previous + selected net = after.
    const afterCents = Math.round(balanceAfter * 100);
    const prevCents = afterCents - netCents;

    // No math line on a fresh cycle, and none if the balance crossed zero
    // inside the selection (magnitudes alone can't show a true sum then).
    const crossesZero = afterCents !== 0 && Math.sign(afterCents) !== Math.sign(prevCents);
    const mathText = (prevCents === 0 || crossesZero)
      ? null
      : fmtNum(Math.abs(prevCents) / 100) +
        ((netCents === 0 || Math.sign(netCents) === Math.sign(prevCents)) ? " + " : " − ") +
        fmtNum(Math.abs(netCents) / 100);

    return {
      name: them,
      pill: lang === "th" ? "สรุปรายการ" : "Statement",
      countText: lang === "th"
        ? debts.length + " รายการ"
        : debts.length + (debts.length === 1 ? " record" : " records"),
      rangeText,
      rows,
      subtotalLabel,
      subtotalText,
      subtotalDirection,
      subtotalMathText,
      outstandingLabel: lang === "th" ? "ยอดคงค้าง" : "Outstanding",
      mathText,
      totalText: fmtNum(Math.abs(afterCents) / 100),
      totalCurrency: defaultCurrency,
      isSettled: afterCents === 0,
      settledLabel: lang === "th" ? "เคลียร์แล้ว" : "Settled",
    };
  }

  /* ---------------- Canvas rendering (browser only) ---------------- */

  const WIDTH = 1080;
  const DPR = 2;
  const PAD = 64;
  // Vertical rhythm. Every block has a fixed height except the notes card,
  // which grows per wrapped line — so the height needs one measuring pass
  // (see the throwaway context in renderDebtCard) before the canvas is sized.
  const TOP = 56, BOTTOM = 56, GAP = 44, NOTE_GAP = 32, NOTE_H = 132, OUT_H = 140;
  // Notes wrap; the card grows by one NOTE_LINE per extra line, up to NOTE_MAX_LINES.
  const NOTE_LINE = 38, NOTE_MAX_LINES = 4;
  // Width available to the note text: card inner width minus the icon tile column.
  const NOTE_TEXT_W = WIDTH - PAD - 32 - (PAD + 28 + 60 + 24);

  const PALETTE = {
    bgTop:    "#f6fbfa",
    bgBot:    "#e7f2ee",
    edge:     "rgba(173,203,216,0.55)",
    card:     "#ffffff",
    line:     "rgba(140,180,205,0.28)",
    text:     "#132a3e",
    muted:    "#5b7488",
    faint:    "#93a6b5",
    out:      "#f2637a",
    in:       "#0fae5e",
    dark:     "#1d2f42",
    settled:  "#0c7a4d",
    noteTile: "#fdf1dd",
    noteInk:  "#c98a2e",
  };

  const FONT = (weight, size) =>
    weight + " " + size + "px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  // Pure canvas path — no Unicode glyph (iOS would swap in its emoji font).
  function drawCheckmark(ctx, x, y, size, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(3, size / 7);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x + size * 0.18, y + size * 0.55);
    ctx.lineTo(x + size * 0.42, y + size * 0.78);
    ctx.lineTo(x + size * 0.85, y + size * 0.25);
    ctx.stroke();
    ctx.restore();
  }

  // Small "document" mark for the notes tile — also a path, same reason.
  function drawNoteGlyph(ctx, tileX, tileY, tileSize, color) {
    const w = tileSize * 0.42, h = tileSize * 0.52;
    const x = tileX + (tileSize - w) / 2, y = tileY + (tileSize - h) / 2;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = "round";
    roundRect(ctx, x, y, w, h, 5);
    ctx.stroke();
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const ly = y + h * (0.32 + i * 0.2);
      ctx.moveTo(x + w * 0.24, ly);
      ctx.lineTo(x + w * (i === 2 ? 0.6 : 0.76), ly);
    }
    ctx.stroke();
    ctx.restore();
  }

  // True when a cut at index `cut` would split a surrogate pair (an emoji).
  function splitsPair(str, cut) {
    const c = str.charCodeAt(cut - 1);
    return cut > 0 && cut < str.length && c >= 0xD800 && c <= 0xDBFF;
  }

  // Truncates with an ellipsis so the rendered width fits maxW.
  // ctx.font must already be set.
  function clipText(ctx, str, maxW) {
    if (ctx.measureText(str).width <= maxW) return str;
    const ell = "…";
    let lo = 0, hi = str.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (ctx.measureText(str.slice(0, mid) + ell).width <= maxW) lo = mid;
      else hi = mid - 1;
    }
    if (splitsPair(str, lo)) lo--;
    return str.slice(0, lo) + ell;
  }

  // Greedy wrap into at most maxLines. Prefers breaking at a space, but falls
  // back to a mid-"word" break, which is what makes Thai (no inter-word
  // spaces) wrap at all. The final line ellipsises if text remains.
  // ctx.font must already be set.
  function wrapText(ctx, str, maxW, maxLines) {
    const lines = [];
    let rest = String(str);
    while (rest.length && lines.length < maxLines) {
      if (ctx.measureText(rest).width <= maxW) { lines.push(rest); rest = ""; break; }
      let lo = 1, hi = rest.length;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (ctx.measureText(rest.slice(0, mid)).width <= maxW) lo = mid;
        else hi = mid - 1;
      }
      let cut = lo;
      const sp = rest.lastIndexOf(" ", cut);
      if (sp > 0) cut = sp;
      else if (splitsPair(rest, cut)) cut = cut > 1 ? cut - 1 : cut + 1; // never strand half an emoji; always advance
      lines.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).replace(/^\s+/, "");
    }
    if (rest.length && lines.length) {
      lines[lines.length - 1] = clipText(ctx, lines[lines.length - 1] + " " + rest, maxW);
    }
    return lines;
  }

  // Wraps an equation ("1,200 + 399.50 − 500") onto as many lines as it
  // needs (no line limit since v102, so every term shows), breaking only
  // between terms: a continuation line starts with its operator ("− 500"), so
  // a number is never split from its sign or cut in half. (wrapText would
  // break at any space and clip mid-number.) Pure apart from
  // ctx.measureText, so Node tests pass a fake ctx.
  // ctx.font must already be set.
  function wrapTerms(ctx, str, maxW) {
    const terms = String(str).split(/ (?=[+−] )/);
    const fits = (s) => ctx.measureText(s).width <= maxW;
    const lines = [];
    let i = 0;
    while (i < terms.length) {
      let line = terms[i++];
      while (i < terms.length && fits(line + " " + terms[i])) line += " " + terms[i++];
      lines.push(line);
    }
    // A single term wider than the column (not reachable with real amounts)
    // still never runs under the net.
    return lines.map((ln) => clipText(ctx, ln, maxW));
  }

  // Rasterizes an SVG string into an Image at the given pixel size.
  function loadImageFromSvg(svgStr, sizePx) {
    return new Promise((resolve, reject) => {
      let s = svgStr;
      if (!/xmlns=/.test(s)) s = s.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
      s = s.replace("<svg ", '<svg width="' + sizePx + '" height="' + sizePx + '" ');
      const url = URL.createObjectURL(new Blob([s], { type: "image/svg+xml" }));
      const img = new Image();
      img.onload = () => { resolve(img); URL.revokeObjectURL(url); };
      img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
      img.src = url;
    });
  }

  // Outstanding footer: dark card, green + checkmark once the cycle closes.
  // Shared by renderDebtCard and renderStatementCard — their models expose
  // the same field names (outstandingLabel, mathText, totalText,
  // totalCurrency, isSettled), so this needs no per-card branching.
  // Draws at the given y; caller advances past OUT_H afterward.
  function drawOutstanding(ctx, y, m) {
    const P = PALETTE;
    const rightEdge = WIDTH - PAD;

    ctx.fillStyle = m.isSettled ? P.settled : P.dark;
    roundRect(ctx, PAD, y, WIDTH - PAD * 2, OUT_H, 26);
    ctx.fill();

    ctx.textBaseline = "middle";
    ctx.font = FONT(800, 46);
    const totW = ctx.measureText(m.totalText).width;
    ctx.font = FONT(700, 26);
    const totCurW = m.totalCurrency ? ctx.measureText(m.totalCurrency).width + 10 : 0;
    const totalX = rightEdge - 34 - totW - totCurW;
    ctx.fillStyle = "#ffffff";
    ctx.font = FONT(800, 46);
    ctx.fillText(m.totalText, totalX, y + OUT_H / 2);
    if (m.totalCurrency) {
      ctx.font = FONT(700, 26);
      ctx.fillStyle = "rgba(255,255,255,0.78)";
      ctx.fillText(m.totalCurrency, totalX + totW + 10, y + OUT_H / 2 + 2);
    }
    if (m.isSettled) drawCheckmark(ctx, totalX - 54, y + OUT_H / 2 - 18, 36, "#ffffff");

    ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(255,255,255,0.62)";
    ctx.font = FONT(600, 22);
    ctx.fillText(m.outstandingLabel, PAD + 34, m.mathText ? y + 34 : y + 56);
    if (m.mathText) {
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.font = FONT(600, 30);
      const mathMaxW = totalX - (m.isSettled ? 60 : 0) - 24 - (PAD + 34);
      ctx.fillText(clipText(ctx, m.mathText, mathMaxW), PAD + 34, y + 74);
    }
  }

  // Draws the card and resolves with a PNG Blob.
  // opts: { debt, person: {name, color}, personIconSvg, balanceBefore,
  //         defaultCurrency, userName, language }
  async function renderDebtCard(opts) {
    const o = opts || {};
    const person = o.person || {};
    const m = debtCardModel({
      debt: o.debt,
      personName: person.name,
      userName: o.userName,
      defaultCurrency: o.defaultCurrency,
      balanceBefore: o.balanceBefore,
      language: o.language,
    });
    const P = PALETTE;

    const headerH = m.convertedText ? 142 : 112;
    // Measure the wrap on a throwaway context — the real canvas can't be sized
    // until we know how many note lines there are.
    let noteLines = [];
    if (m.notesText) {
      const measure = document.createElement("canvas").getContext("2d");
      measure.font = FONT(700, 30);
      noteLines = wrapText(measure, m.notesText, NOTE_TEXT_W, NOTE_MAX_LINES);
    }
    const noteH = noteLines.length ? NOTE_H + (noteLines.length - 1) * NOTE_LINE : 0;
    const HEIGHT =
      TOP + headerH + GAP + (noteH ? noteH + NOTE_GAP : 0) + OUT_H + BOTTOM;

    const canvas = document.createElement("canvas");
    canvas.width = WIDTH * DPR;
    canvas.height = HEIGHT * DPR;
    const ctx = canvas.getContext("2d");
    ctx.scale(DPR, DPR);

    // ---- Background: white bleed behind a rounded gradient card ----
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const grad = ctx.createLinearGradient(0, 0, WIDTH * 0.6, HEIGHT);
    grad.addColorStop(0, P.bgTop);
    grad.addColorStop(1, P.bgBot);
    ctx.fillStyle = grad;
    roundRect(ctx, 10, 10, WIDTH - 20, HEIGHT - 20, 40);
    ctx.fill();
    ctx.strokeStyle = P.edge;
    ctx.lineWidth = 2;
    roundRect(ctx, 10, 10, WIDTH - 20, HEIGHT - 20, 40);
    ctx.stroke();

    let y = TOP;

    // ---- Header, right column first: its width bounds the left column ----
    ctx.textBaseline = "top";
    ctx.font = FONT(800, 64);
    // The amount is the one string that would otherwise never clip; without a
    // cap a huge figure (the editors allow up to 999,999,999,999.99, older data
    // may hold more) runs over the name and pill.
    // Leave room for the icon tile plus a readable stub of the name.
    const amountMaxW = WIDTH - PAD * 2 - 112 - 28 - 120;
    const amountClipped = clipText(ctx, m.amountText, amountMaxW);
    const amtW = ctx.measureText(amountClipped).width;
    ctx.font = FONT(700, 30);
    const curW = m.currencyText ? ctx.measureText(m.currencyText).width + 12 : 0;
    ctx.font = FONT(500, 26);
    const dateW = ctx.measureText(m.dateText).width;
    ctx.font = FONT(500, 24);
    const fxW = m.convertedText ? ctx.measureText(m.convertedText).width : 0;
    const rightW = Math.max(amtW + curW, dateW, fxW);
    const rightEdge = WIDTH - PAD;

    ctx.fillStyle = P.text;
    ctx.font = FONT(800, 64);
    ctx.fillText(amountClipped, rightEdge - amtW - curW, y + 2);
    if (m.currencyText) {
      ctx.font = FONT(700, 30);
      ctx.fillStyle = P.muted;
      ctx.fillText(m.currencyText, rightEdge - curW + 12, y + 27);
    }
    ctx.textAlign = "right";
    ctx.fillStyle = P.faint;
    ctx.font = FONT(500, 26);
    ctx.fillText(m.dateText, rightEdge, y + 84);
    if (m.convertedText) {
      ctx.font = FONT(500, 24);
      ctx.fillText(clipText(ctx, m.convertedText, WIDTH - PAD * 2), rightEdge, y + 118);
    }
    ctx.textAlign = "left";

    // ---- Header, left column: icon tile + name + direction pill ----
    const ICON = 112;
    ctx.fillStyle = person.color || "#8a97a6";
    roundRect(ctx, PAD, y, ICON, ICON, 30);
    ctx.fill();
    if (o.personIconSvg) {
      try {
        const svg = String(o.personIconSvg).replace('stroke="currentColor"', 'stroke="#ffffff"');
        const img = await loadImageFromSvg(svg, ICON - 26);
        ctx.drawImage(img, PAD + 13, y + 13, ICON - 26, ICON - 26);
      } catch (_e) { /* the coloured tile alone still reads fine */ }
    }

    const textX = PAD + ICON + 28;
    const leftMaxW = Math.max(120, rightEdge - textX - rightW - 28);

    ctx.fillStyle = P.text;
    ctx.font = FONT(700, 48);
    ctx.fillText(clipText(ctx, m.name, leftMaxW), textX, y + 2);

    ctx.font = FONT(700, 24);
    const pillPadX = 20, pillH = 46;
    const tag = clipText(ctx, m.tagSentence, leftMaxW - pillPadX * 2);
    const pillW = ctx.measureText(tag).width + pillPadX * 2;
    ctx.fillStyle = m.direction === "out" ? P.out : P.in;
    roundRect(ctx, textX, y + 62, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    ctx.fillText(tag, textX + pillPadX, y + 62 + pillH / 2 + 1);
    ctx.textBaseline = "top";

    y += headerH + GAP;

    // ---- Notes card ----
    if (noteLines.length) {
      ctx.fillStyle = P.card;
      roundRect(ctx, PAD, y, WIDTH - PAD * 2, noteH, 26);
      ctx.fill();
      ctx.strokeStyle = P.line;
      ctx.lineWidth = 1.5;
      roundRect(ctx, PAD, y, WIDTH - PAD * 2, noteH, 26);
      ctx.stroke();

      // Tile stays anchored to the label row so it doesn't drift down as the
      // note grows taller.
      const tile = 60, tileX = PAD + 28, tileY = y + (NOTE_H - tile) / 2;
      ctx.fillStyle = P.noteTile;
      roundRect(ctx, tileX, tileY, tile, tile, 18);
      ctx.fill();
      drawNoteGlyph(ctx, tileX, tileY, tile, P.noteInk);

      const nx = tileX + tile + 24;
      ctx.fillStyle = P.muted;
      ctx.font = FONT(600, 22);
      ctx.fillText(m.notesLabel, nx, y + 34);
      ctx.fillStyle = P.text;
      ctx.font = FONT(700, 30);
      noteLines.forEach((ln, i) => ctx.fillText(ln, nx, y + 72 + i * NOTE_LINE));

      y += noteH + NOTE_GAP;
    }

    // ---- Outstanding footer ----
    drawOutstanding(ctx, y, m);

    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
  }

  // Statement-card layout constants. Rows card lives between the header and
  // the shared Outstanding footer; ROW_LINE doubles as both the wrapped-note
  // line advance and the gap from a row's kind line down to its first note
  // line, so a row's reserved height and its drawn content always agree.
  const ROW_PAD = 22, ROW_DATE_W = 104, ROW_GAP = 24, ROW_LINE = 34, ROW_NOTE_MAX_LINES = 2;
  // The subtotal row grows by one SUBTOTAL_MATH_LINE per equation line (no
  // line limit; the STATEMENT_TOO_TALL guard still bounds the whole image).
  const SUBTOTAL_H = 72, SUBTOTAL_MATH_LINE = 32;

  // Draws the multi-record statement and resolves with a PNG Blob.
  // opts: { debts, person: {name, color}, personIconSvg, balanceAfter,
  //         defaultCurrency, userName, language }
  async function renderStatementCard(opts) {
    const o = opts || {};
    const person = o.person || {};
    const m = statementModel({
      debts: o.debts,
      personName: person.name,
      userName: o.userName,
      defaultCurrency: o.defaultCurrency,
      balanceAfter: o.balanceAfter,
      language: o.language,
    });
    const P = PALETTE;

    const headerH = 112;
    const rowsPadX = PAD + 32;
    const rowsRightEdge = WIDTH - PAD - 32;
    const midX = rowsPadX + ROW_DATE_W + ROW_GAP;

    // Measure everything that affects HEIGHT on a throwaway context — the
    // real canvas can't be sized until every row's height (and thus the
    // rows card's height) is known, same pattern as renderDebtCard's notes.
    const measure = document.createElement("canvas").getContext("2d");
    const rowLayouts = m.rows.map((row) => {
      measure.font = FONT(800, 30);
      const amtW = measure.measureText(row.amountText).width;
      measure.font = FONT(700, 22);
      const curW = m.totalCurrency ? measure.measureText(m.totalCurrency).width + 8 : 0;
      return { amtW, curW, rightW: amtW + curW };
    });
    const rightColW = rowLayouts.reduce((mx, r) => Math.max(mx, r.rightW), 0);
    const noteMaxW = Math.max(80, rowsRightEdge - midX - rightColW - ROW_GAP);
    measure.font = FONT(500, 26);
    rowLayouts.forEach((layout, i) => {
      const row = m.rows[i];
      layout.noteLines = row.notesText
        ? wrapText(measure, row.notesText, noteMaxW, ROW_NOTE_MAX_LINES)
        : [];
      const contentH = layout.noteLines.length ? ROW_LINE * (1 + layout.noteLines.length) : ROW_LINE;
      layout.rowH = ROW_PAD * 2 + contentH;
    });
    // Subtotal row: the net column's x bounds the equation, whose wrapped
    // lines set the row's height — measured here, drawn from the same values.
    let subW = 0, subCurW = 0, subX = 0, mathLines = [];
    if (m.subtotalText) {
      measure.font = FONT(800, 32);
      subW = measure.measureText(m.subtotalText).width;
      measure.font = FONT(700, 22);
      subCurW = m.totalCurrency ? measure.measureText(m.totalCurrency).width + 8 : 0;
      subX = rowsRightEdge - subW - subCurW;
      if (m.subtotalMathText) {
        measure.font = FONT(500, 22);
        mathLines = wrapTerms(measure, m.subtotalMathText, subX - ROW_GAP - rowsPadX);
      }
    }
    const subtotalH = m.subtotalText ? SUBTOTAL_H + mathLines.length * SUBTOTAL_MATH_LINE : 0;
    const rowsCardH = rowLayouts.reduce((sum, r) => sum + r.rowH, 0) + subtotalH;

    const HEIGHT = TOP + headerH + GAP + rowsCardH + NOTE_GAP + OUT_H + BOTTOM;

    // Even at 1× the canvas would exceed iPhone's area limit — refuse up front
    // with a typed error rather than let WebKit fail with a generic one.
    if (WIDTH * HEIGHT > 16e6) {
      const err = new Error("Statement too tall for one image");
      err.code = "STATEMENT_TOO_TALL";
      throw err;
    }

    const canvas = document.createElement("canvas");
    // iOS caps canvas area at 16M px; a long statement backs off DPR to stay
    // under it instead of clipping or refusing to render.
    const dpr = Math.max(1, Math.min(DPR, Math.sqrt(16e6 / (WIDTH * HEIGHT))));
    canvas.width = Math.floor(WIDTH * dpr);
    canvas.height = Math.floor(HEIGHT * dpr);
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    // ---- Background: white bleed behind a rounded gradient card ----
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const grad = ctx.createLinearGradient(0, 0, WIDTH * 0.6, HEIGHT);
    grad.addColorStop(0, P.bgTop);
    grad.addColorStop(1, P.bgBot);
    ctx.fillStyle = grad;
    roundRect(ctx, 10, 10, WIDTH - 20, HEIGHT - 20, 40);
    ctx.fill();
    ctx.strokeStyle = P.edge;
    ctx.lineWidth = 2;
    roundRect(ctx, 10, 10, WIDTH - 20, HEIGHT - 20, 40);
    ctx.stroke();

    let y = TOP;

    // ---- Header, right column first: its width bounds the left column ----
    ctx.textBaseline = "top";
    ctx.font = FONT(800, 44);
    const countW = ctx.measureText(m.countText).width;
    ctx.font = FONT(500, 26);
    const rangeW = m.rangeText ? ctx.measureText(m.rangeText).width : 0;
    const rightW = Math.max(countW, rangeW);
    const rightEdge = WIDTH - PAD;

    // countText/rangeText can contain Thai. WebKit (Safari/iOS) mispositions
    // complex-shaped text such as Thai when textAlign isn't left/start, so
    // this column is placed by measuring instead — draw left-aligned at
    // rightEdge minus the measured width, the same technique the amount
    // column above uses. Never draw text that can contain Thai with a
    // right/centre textAlign.
    ctx.fillStyle = P.text;
    ctx.font = FONT(800, 44);
    ctx.fillText(m.countText, rightEdge - countW, y + 6);
    if (m.rangeText) {
      ctx.fillStyle = P.faint;
      ctx.font = FONT(500, 26);
      ctx.fillText(m.rangeText, rightEdge - rangeW, y + 60);
    }

    // ---- Header, left column: icon tile + name + statement pill ----
    const ICON = 112;
    ctx.fillStyle = person.color || "#8a97a6";
    roundRect(ctx, PAD, y, ICON, ICON, 30);
    ctx.fill();
    if (o.personIconSvg) {
      try {
        const svg = String(o.personIconSvg).replace('stroke="currentColor"', 'stroke="#ffffff"');
        const img = await loadImageFromSvg(svg, ICON - 26);
        ctx.drawImage(img, PAD + 13, y + 13, ICON - 26, ICON - 26);
      } catch (_e) { /* the coloured tile alone still reads fine */ }
    }

    const textX = PAD + ICON + 28;
    const leftMaxW = Math.max(120, rightEdge - textX - rightW - 28);

    ctx.fillStyle = P.text;
    ctx.font = FONT(700, 48);
    ctx.fillText(clipText(ctx, m.name, leftMaxW), textX, y + 2);

    ctx.font = FONT(700, 24);
    const pillPadX = 20, pillH = 46;
    const pillLabel = clipText(ctx, m.pill, leftMaxW - pillPadX * 2);
    const pillW = ctx.measureText(pillLabel).width + pillPadX * 2;
    ctx.fillStyle = P.text;
    roundRect(ctx, textX, y + 62, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    ctx.fillText(pillLabel, textX + pillPadX, y + 62 + pillH / 2 + 1);
    ctx.textBaseline = "top";

    y += headerH + GAP;

    // ---- Rows card: one continuous sheet holding every row + the subtotal ----
    const rowsY = y;
    ctx.fillStyle = P.card;
    roundRect(ctx, PAD, rowsY, WIDTH - PAD * 2, rowsCardH, 26);
    ctx.fill();
    ctx.strokeStyle = P.line;
    ctx.lineWidth = 1.5;
    roundRect(ctx, PAD, rowsY, WIDTH - PAD * 2, rowsCardH, 26);
    ctx.stroke();

    let rowY = rowsY;
    m.rows.forEach((row, i) => {
      const layout = rowLayouts[i];
      const contentTop = rowY + ROW_PAD;

      ctx.fillStyle = P.text;
      ctx.font = FONT(700, 26);
      ctx.fillText(row.dateText, rowsPadX, contentTop);

      ctx.font = FONT(700, 20);
      ctx.fillStyle = row.direction === "out" ? P.out : P.in;
      ctx.fillText(clipText(ctx, row.kindText, noteMaxW), midX, contentTop);

      if (layout.noteLines.length) {
        ctx.font = FONT(500, 26);
        ctx.fillStyle = P.muted;
        layout.noteLines.forEach((ln, li) => ctx.fillText(ln, midX, contentTop + ROW_LINE * (li + 1)));
      }

      // Counted amounts take their direction's colour, like the kind text.
      ctx.fillStyle = row.counted ? (row.direction === "out" ? P.out : P.in) : P.text;
      ctx.font = FONT(800, 30);
      const amtX = rowsRightEdge - layout.amtW - layout.curW;
      ctx.fillText(row.amountText, amtX, contentTop);
      if (m.totalCurrency) {
        ctx.font = FONT(700, 22);
        ctx.fillStyle = P.muted;
        ctx.fillText(m.totalCurrency, amtX + layout.amtW + 8, contentTop + 4);
      }

      rowY += layout.rowH;
      if (i < m.rows.length - 1) {
        ctx.strokeStyle = P.line;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(rowsPadX, rowY);
        ctx.lineTo(rowsRightEdge, rowY);
        ctx.stroke();
      }
    });

    // ---- Subtotal row: every all-counted selection, with the equation
    // under the label ----
    if (m.subtotalText) {
      ctx.strokeStyle = P.line;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(rowsPadX, rowY);
      ctx.lineTo(rowsRightEdge, rowY);
      ctx.stroke();

      ctx.textBaseline = "middle";
      ctx.fillStyle = P.muted;
      ctx.font = FONT(700, 26);
      ctx.fillText(m.subtotalLabel, rowsPadX, rowY + SUBTOTAL_H / 2);

      // subW / subCurW / subX / mathLines come from the measuring pass.
      // The net sits level with the label line (v102), not centred on the
      // whole row, so it stays beside the label however long the equation is.
      ctx.fillStyle = m.subtotalDirection === "out" ? P.out
        : m.subtotalDirection === "in" ? P.in : P.text;
      ctx.font = FONT(800, 32);
      ctx.fillText(m.subtotalText, subX, rowY + SUBTOTAL_H / 2);
      if (m.totalCurrency) {
        ctx.font = FONT(700, 22);
        ctx.fillStyle = P.muted;
        ctx.fillText(m.totalCurrency, subX + subW + 8, rowY + SUBTOTAL_H / 2 + 2);
      }

      // The equation's wrapped lines (term-boundary breaks, ROW_GAP short of
      // the net column), one SUBTOTAL_MATH_LINE apart under the label.
      if (mathLines.length) {
        ctx.fillStyle = P.faint;
        ctx.font = FONT(500, 22);
        mathLines.forEach((ln, li) => ctx.fillText(ln, rowsPadX,
          rowY + SUBTOTAL_H / 2 + SUBTOTAL_MATH_LINE * (li + 1) + 2));
      }
      ctx.textBaseline = "top";
      rowY += subtotalH;
    }

    y = rowsY + rowsCardH + NOTE_GAP;

    // ---- Outstanding footer ----
    drawOutstanding(ctx, y, m);

    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
  }

  return { debtCardModel, statementModel, renderDebtCard, renderStatementCard, wrapTerms, wrapText, clipText, setNumLocale };
});
