# MuniTrakr — To-do list

Everything we've parked, in one place: the old session notes, reviewer findings and your requests, merged with duplicates removed. Each item gets a short design (and a mockup if it's visual) and your yes before it's built. Last tidied 2026-12-20 (v101).

## 1. Can lose or duplicate data (do these first)
- [ ] **Double-tap Save.** Save stays enabled while a save is still running, so a quick double tap can save a record twice. This affects every editor. **Recommended next.**
- [ ] **Swapped sub-category names.** If you swap two sub-category names in one Save on the Edit page, their records and rules get merged. Fix: a two-step rename in `reconcileRenames`.
- [ ] **Silent save failures.** When phone storage is full, most saves fail without telling you (`saveStore()` swallows the error). Only the icon pickers, category saves and the currency conversion warn you.
- [ ] **Boot race.** `processRecurring` holds an old copy of your data while it waits for exchange rates. A save made in the first seconds after the app opens can be overwritten.

## 2. New features / requests
- [ ] **Animate a newly added record** (asked 2026-12-20). A short animation on a newly saved record so it's easy to see where it landed. To decide: which screens (dashboard, Records page), the look, and whether edits, Save as new and Duplicate get it too.

## 3. Open questions for Bill (from earlier releases)
- [ ] **Statement equation.** The 3-line limit still hides most "−" terms when 25+ mixed items are selected. Options: allow more lines, or group the terms.
- [ ] **Theme settings spacing.** The gap between sections is about 57px. Is it too airy?

## 4. Google Drive backup (v100/v101)
- [ ] Check on a phone that a fresh connect shows a single Google screen with no checkbox (v101), and that friends' first connects work.
- [ ] Optional: rotate the Google client secret. It was visible in a setup screenshot.
- [ ] Add a timeout to the token exchange (`postForm`).
- [ ] Revoke the partial Google grant when a connect is refused.
- [ ] Optional: a Cloudflare rate-limit rule against KV write abuse on the public callback.

## 5. Smaller fixes and polish
- [ ] **Category delete** doesn't say how many records use the category.
- [ ] **Thai / hyphenated chip labels.** A name with no spaces counts as one word and gets squeezed, even though it could wrap.
- [ ] **Accessibility.** Sheets don't move keyboard focus, drag handles can't be used from a keyboard, and the Summary number buttons are only about 29px tall.
- [ ] **Quick picks.** A plain banner **Confirm** of a recurring record doesn't count as "recently added". This was a decision; it can be reversed in one line.
- [ ] **Banner "Edit & Confirm" → Save** can try to update a record that was never created, which shows "Record not found". Needs a manual check.
- [ ] **Orphan rule + Save as new / Duplicate.** When the rule is recreated from an orphan in the same save, the original record keeps its dead rule link, so the orphan chip comes back (it can be dismissed).
- [ ] **Remove the transition stub** `#v87CatStub` from `index.html`, once nobody can still be on v87.

## 6. Money-math edge cases (can't happen today, or need extreme numbers)
- [ ] **Very large amounts.** Whole-cent math loses precision above about 9e13. An amount near 9e305 passes the check and then overflows to Infinity, so it's stored as 0. The amount inputs have no upper limit.
- [ ] **Tiny foreign amounts.** A sub-cent foreign amount converts to 0, which creates a debt with no effect (same as Add Debt). Fix: require `convertedAmount > 0`.
- [ ] **Settled check uses float equality** (`isSettled`), so a 0.00 balance can still show as an unsettled dark card. Fix in whole cents, together with `debts.js`.
- [ ] **Same-day debts with equal or missing `createdAt`.** Add an `id` tiebreak to the four debt sort comparators.
- [ ] **`balanceAfterRecord`** lacks the missing-`personId` guard that `balanceBefore` has.

## 7. Code tidy-ups (no visible effect)
- [ ] `wrapText` can split an emoji or other surrogate pair at a line break on the debt card.
- [ ] Debt-card tests check locale-formatted numbers, so they could fail on a machine with another locale.
- [ ] Debt delete filters by the raw `debtSelected` instead of intersecting with `debtSelectRows()` (behaves the same).
- [ ] `blockSelect` uses an arrow-function helper, which doesn't match the code style.
- [ ] Canvas pixel rounding (DPR) can go a few pixels over 16M px (still under the iOS limit).
- [ ] A double blank line in `tests/finance-helpers.test.js`.
