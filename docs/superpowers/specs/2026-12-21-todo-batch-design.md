# To-do batch (v102): design

Date: 2026-12-21. Base: `main` at `0b304ce` (v101). Mockups: `C:\Users\FosZ-Desktop\Desktop\mockups\todo-batch\index.html`.

## Intent

Bill asked to clear the whole to-do list (`TODO.md`) in **one release**. The list holds four data-safety bugs, one new feature (animate a new record), two open UI questions he has now answered, Drive hardening, polish, money edge cases and code tidy-ups. The app is a personal-finance PWA used on iPhones by Bill and a few friends, so the bar is: **no data is ever lost, duplicated or merged silently**, and visible changes match the approved mockups.

### Goals
- Remove every known way a save can be lost, duplicated or merged without the user being told.
- Animate a newly saved record so it is obvious where it landed.
- Close the remaining items in `TODO.md` (minus the ones listed under Dropped).

### Non-goals
- No new settings or toggles (the animation is always on, and follows the phone's Reduce Motion).
- No change to how data is stored (`fin_store` shape stays; no migration).
- No redesign of screens beyond the mockups.

### Anti-goals (a failure even if it "works")
- A fix that turns a silent loss into a silent *different* loss (for example a guard that drops the second tap of a genuinely new save without the first one ever completing).
- Focus moves that pop the iPhone keyboard when a sheet opens.
- Any change to what a backup file or Drive backup contains.

## Bill's decisions (2026-12-21)
- One release for everything.
- Statement equation: **no line limit**.
- Theme settings spacing: **tighten** (57px → 33px), mockup C.
- Animation: **Slide in + glow** (mockup A option 2). Edits get the glow only.
- Summary number buttons: **38px** tall (mockup D).
- Save-failure wording and category-delete wording: **as shown** in mockups B and E.
- Quick picks: a plain banner **Confirm counts as "recently added"** (reverses the earlier decision).

## Approaches considered

**Double-tap and silent failures (the core of the release).**
1. *Per-handler patches*: add a busy flag and a read-back check in each handler separately. Smallest diff per spot, but ~40 call sites each need their own correct copy, and the next new handler will forget.
2. *Shared helpers* (**chosen**): one error type thrown by `api()`/`saveStore` on a failed write, one helper that shows it (editor message or top banner), and one `runSave(button, fn)` guard for async editors. Every call site uses the same three pieces, and reviewers check one implementation.
3. *Write queue*: serialise every store write through a single async queue. Solves races and double taps at once, but rewrites the whole store layer (high risk for one release) and the races are better solved by re-reading the store after each `await` (below).

**Animation.** CSS keyframes on the row, triggered by a one-shot "flash these ids" set filled by the save path (**chosen**), versus a FLIP animation library (overkill, new dependency) or animating inside each render function (would replay on every range/type change).

## The design

Line numbers refer to v101 (`0b304ce`) and are hints; the function names are authoritative.

### 1. Saves never fail silently

**1.1 A failed write throws.** `saveStore()` (app.js ~757) keeps returning `false` on failure. Add `function commitStore()` that calls `saveStore()` and, when it returns `false`, calls `loadStore()` (so memory matches storage again) and throws `new StorageFullError()` (a small `Error` subclass, `name = "StorageFullError"`). Every route in `api()` that writes (`/account` PUT, `/settings` PUT, POST/PUT/DELETE `/records…`, `/records/bulk`) uses `commitStore()`, so `api()` rejects on a failed write instead of returning a success-shaped value. Every other direct `saveStore()` call site listed in the recon (debts, people, rules, banner, orphan dismiss, `processRecurring`, `createRuleFromAddRecord`, `savePaidByDebts`, split lends, settings saves, theme) switches to `commitStore()`. Call sites that already read back (`persistCategories`, `setCardAccent`, `_setIconChoice`, `runConversion`, `applyBackupData`) keep their existing behaviour and messages; they may switch to `commitStore()` only if their visible behaviour stays identical.

**1.2 Showing it.** Message text (Bill-approved): **"Couldn't save. Your phone's storage may be full. Nothing was changed."**
- *In an editor* (record `#modalError`, debt `#debtError`, rule `#ruleError`): the editor stays open with the user's input intact and the message appears in its existing error line above the buttons (mockup B, left).
- *Everywhere else* (deletes, bulk actions, pause/resume, person edits, Settings saves, banner Confirm/Skip, orphan dismiss, theme): a new top banner `#appToast` (fixed, just under the top bar, `role="alert"`, red style as in mockup B middle, ✕ to close, hides itself after 6 s). One helper `showSaveError(err, editorErrorEl?)` decides which. Settings saves that currently print "Saved." must not print it on failure.
- Errors that are not `StorageFullError` keep their current handling.

**1.3 Multi-step saves (Bill's decision, option a).** The record submit writes the record, then maybe debts (split/paid-by), then maybe a rule, then the banner callback. Rules:
- **Nothing landed** (the record step itself failed): the editor stays open, the approved message shows in `#modalError`, Save works again. A new category saved just before the record (colour detour) may already have landed; that is acceptable (a category with no record is harmless) and the message stays as approved.
- **The record landed but a later step failed:** do **not** roll back and do **not** leave the editor open (a second Save would duplicate the record). Close the editor, refresh the lists (the new record animates as usual) and show the top banner `#appToast` naming what is missing:
  - debts failed: "Saved the record, but couldn't save the debts. Your phone's storage may be full."
  - rule failed: "Saved the record, but couldn't make it recurring. Your phone's storage may be full."
  - banner Edit & Confirm link failed: "Saved the record, but couldn't link it to its recurring rule. Your phone's storage may be full."
  - Run the remaining steps in their usual order but stop at the first failure (later steps are skipped); the banner names the first failed step.
- The same rule applies to the debt editor's split confirm (two halves in one write: all or nothing, so it falls under "nothing landed").

**1.4 Stale-copy bugs (lose edits even with free storage).**
- People section (`renderPeopleSection`, app.js ~7554–7570): the colour, name and icon handlers must `loadStore()` and re-find the person by id before changing and committing, instead of mutating the `p` captured at render time.
- PUT `/records/:id` in `api()`: re-find the record's index by id **after** the `await attachConversion`, and throw "Record not found" if it vanished.
- `saveDebtFromModal` edit branch: same — re-find by id after the `await`.

### 2. Double-tap guard

**2.1 `runSave(button, fn)`.** If the button's save is already running, return immediately. Otherwise disable the button, swap its label for "Saving…" (the record editor's label is `#saveBtnLabel`; others use the button text), run `await fn()`, then restore the label and re-enable in `finally`. Mockup B right.

Apply to:
- Record form submit (Add, Edit, Edit & Confirm, split, paid-by, new-category colour detour). The Enter-key submit goes through the same guard. The colour-panel detour (first tap shows the panel and returns) must not leave the button stuck disabled, and a tap during the detour must not save with default colours.
- Debt modal Save (`#dbtSave`, `saveDebtFromModal`).
- Rule editor Save (`#ruleSave`, `saveRuleFromModal`).
- Banner Confirm (`confirmPending`) and Confirm all (`confirmAllPending`): one in-flight flag for the banner as a whole; while it runs, the banner's Confirm/Skip buttons ignore taps.

**2.2 Pause / resume.** `togglePauseRule` ignores a second toggle of the **same** rule within 600 ms of the previous one (a quick double tap no longer pauses-then-resumes and skips due occurrences).

**2.3 Bounded network waits.** FX fetches (`fetchFrankfurter`, `fetchCurrencyApi` in finance-helpers.js) get an 8-second timeout (`AbortSignal.timeout(8000)` with a fallback for older Safari: an `AbortController` plus `setTimeout`). A timeout behaves exactly like today's network failure (rate unavailable path). This bounds every race window below.

### 3. Recurring-run race

**3.1 `processRecurring` becomes single-flight.** Keep the current promise while a run is in progress; a second call (for example from `saveRuleFromModal`) awaits it and then starts one fresh run. `recurringProcessedThisBoot` keeps its meaning for boot.

**3.2 Re-read after the wait.** After the `await Promise.all(attachConversion…)`, call `loadStore()` and, for each draft, re-find its rule **by id** in the fresh store. Drop a draft when the rule is gone, now paused, or its `lastGeneratedDate`/`occurrenceCount` no longer equal the values the draft was built from (the rule changed meanwhile; the next run regenerates correctly). Advance the **fresh** rule objects, push into the fresh store, `commitStore()`.

**3.3 Banner Confirm** (`confirmPending`): same pattern — after its `await`, reload, re-find the rule by id and check the pending occurrence is still due (same rule, same date); otherwise drop it and re-render the banner.

**3.4 Restore during a run.** If `applyBackupData` replaced the store while a run waited, the run must not write into the restored data: the run records a generation counter at start (incremented by `applyBackupData`) and discards its drafts when it changed.

### 4. Category renames can't merge

**4.1 `reconcileRenames`** (finance-helpers.js:22–70) becomes order-independent: first decide, for every record and rule, which old category id and old sub id it belongs to (matching against the **old** names), then assign all the new names in a second pass. This applies to main categories and subs, so swaps (A↔B) and chains (A→B, B→C) work in any order.

**4.2 Case.** Matching becomes case-insensitive and trimmed, like `findCat`/`subColor`, so a record saved as "food" under "Food" is renamed with it.

**4.3 Tests** in `tests/finance-helpers.test.js`: sub swap, main swap, chain in both orders, case-insensitive match, other type untouched, rules renamed like records.

### 5. New-record animation (Slide in + glow)

**5.1 Targeting.** Both record list builders (`renderDashboard`'s and `renderBulk`'s `buildRow`) set `el.dataset.id = r.id`. A one-shot `pendingFlash = { ids: Set, kind: "new" | "edit" }` is set by the save paths: record submit (POST → "new", PUT → "edit"), banner Confirm (each confirmed record, "new"), Confirm all (all of them, "new"). The first `refresh()` after the save consumes and clears it, whether or not a row was found (so range/type changes never replay it).

**5.2 What plays.** In the list on the page the user is looking at (dashboard Recent or Records page):
- `"new"`: class `rec-flash-new` — the row opens from zero height (about 0.38 s, the rows below move down), then the glow.
- `"edit"`: class `rec-flash-glow` — glow only.
- Glow: background from the accent glow colour (`var(--accent-glow)`, so the Investments blue applies automatically) fading to transparent over about 1.6 s. Use the row's own `background`/`box-shadow`, not `::before`/`::after` (aero and the card-accent stripe already use those). Remove the class on `animationend`.
- Works in all three themes and inside day cards.
- If the row is off-screen, scroll it into view first (`scrollIntoView({ block: "nearest", behavior: "smooth" })`, with `scroll-margin-top` covering the top bar plus the sticky day label), then play.
- If it isn't in the current list (other type, out of range, filtered, beyond the dashboard's 10, chart drill), nothing plays and nothing scrolls.
- `prefers-reduced-motion: reduce`: no slide, no smooth scroll; glow only.

**5.3 DebtTrakr.** Rows in `renderPersonHistory` and `renderDebtRecords` get `data-id`. After Add Debt (single or both halves of a split) the new debt rows slide in + glow; after a debt edit, glow only. If the user is on the debt dashboard, the affected person card (`data-person-id`) gets the glow.

### 6. Statement equation: no line limit
Remove the 3-line cap (`SUBTOTAL_MATH_MAX_LINES` in debt-card.js; pass no limit to `wrapTerms`), so every term shows. The " …" truncation branch goes away; `clipText` still guards a single over-wide term. The net amount is drawn level with the "Subtotal" label line instead of centred on the whole block. The existing height guard (`STATEMENT_TOO_TALL`) stays. Update handover.md's description.

### 7. Theme settings spacing (mockup C)
`.theme-sec + .theme-sec{padding-top:16px}` and `.theme-sec > .muted:last-child{margin-bottom:16px}` (was 28px), and `.theme-sec .form-error:empty{min-height:0;margin-bottom:16px}` so an empty message line takes 16px, not 28px. Result: about 33px between sections. Update handover.md's numbers.

### 8. Summary number buttons (mockup D)
`button.sum-c` gets `min-height:38px` with the number vertically centred (bars stay full height of the button). Nothing else in the table changes.

### 9. Category delete says what uses it (mockup E)
- Main category (`deleteCatEdit`): count records and recurring rules of that type whose category matches the **saved** name (case-insensitive, all records, not just the visible range). Dialog text, Bill-approved:
  - In use: `Delete category "Food"?` then `23 records and 2 recurring rules use it. They keep the name "Food" but lose its colour and icon.` (Singular/plural correct; omit a part that is zero: "23 records use it." / "2 recurring rules use it.")
  - Not in use: `Delete category "Gifts"?` then `No records or rules use it.`
- Sub-category (tap ✕ on the Edit page): if the **saved** sub is used by any record or rule, confirm: `Remove sub-category "Drinks"?` then `9 records use it. They keep the name "Drinks". It's removed when you tap Save.` (rules counted the same way). A sub that's unused, or one added in this edit session, is removed without asking, like today.
- Uses `confirm()` (the native dialog, as today).

### 10. Quick picks count a banner Confirm
`confirmPending` stamps `rec.manual = true` on the record it creates (also covers Confirm all). Boot auto-confirm stays excluded. Update the `recentPicks` doc comment and handover.

### 11. Chip labels (Thai, hyphenated)
`labelWords` (finance-helpers.js) also splits after a hyphen, en dash, em dash or slash (the character stays with the left part), and, when `Intl.Segmenter` exists, splits remaining runs into word segments (`granularity: "word"`, so Thai gets real word boundaries). `squeezeFreqLabels` then measures the widest real segment, so a label is squeezed only when a single unbreakable piece is wider than the chip. Tests for hyphen, slash, Thai (with and without `Intl.Segmenter`), and plain spaces unchanged.

### 12. Duplicate after "Recreate rule"
In the orphan state, once the user taps "Make a new rule from this record", hide the Duplicate button for the rest of that editor session (it would silently drop the recreate). Plain Save behaves as today.

### 13. Accessibility
- Every sheet (`.modal-overlay > .modal`) gets `role="dialog"`, `aria-modal="true"` and `aria-labelledby` pointing at its title.
- On open, focus moves to the sheet container itself (`tabindex="-1"`), **never to an input** (no keyboard pop-up on iPhone). Tab and Shift+Tab stay inside the open sheet. Escape closes it the same way its Cancel/✕ does (including the "Discard changes?" checks where they exist). On close, focus returns to the element that opened it if it still exists.
- `#modalClose` and every other icon-only ✕ get an `aria-label` ("Close").
- Drag handles (`.cur-drag`, `.cl-drag`, `.ce-sub-drag`): `aria-label="Reorder <name>"`; ArrowUp/ArrowDown move the item one place, using the same array update and save path as a drag (`saveCatOrder` for categories); focus stays on the moved item's handle after the re-render. Handle size unchanged.
- Implement once in shared helpers (`openSheet`/`closeSheet` wrappers or hooks inside the existing open/close functions); don't copy per sheet.

### 14. Money edge cases
- **Amount limits.** Record, debt and rule amounts must be finite, ≥ 0 for records (> 0 for debts and rules, as today) and **at most 999,999,999,999.99**; above that the editor shows "Amount is too large." All three round to cents **before** the checks. `sanitizeRecord` runs its finiteness check after rounding. Rule amounts and debt amounts get cent rounding (they have none today).
- **Tiny foreign amounts.** When a foreign amount converts successfully to `convertedAmount` 0 (sub-cent after conversion), block the save with "This amount is too small to convert to <default currency>." in: Add Debt, paid-by, split-owe, split-lends. (Records themselves are unaffected.)
- **`isSettled` in cents.** debt-card.js computes the single card's new balance in integer cents, the same way debts.js does.
- **Tiebreak.** All six debt comparators (debts.js `_chronoCmp`, debt-card.js statement sort, app.js `shareDebtRecords`, `shareDebtStatement`, `renderPersonHistory`, `renderDebtRecords`) break equal `createdAt` by `id` (string compare), chronological ones ascending and newest-first ones descending, so the display order is the exact reverse of the walk order.
- **`balanceAfterRecord`** returns 0 when the target has no `personId`, and uses `_signOf` like `balanceBefore`.
- Tests for each in the existing test files.

### 15. Drive hardening
- `postForm` (lib/drive-server.js) gets `signal: AbortSignal.timeout(10000)`; a timeout throws like a network failure (callers already map that to `REASON_FAILED`).
- In `functions/api/drive/claim.js`, when Google returned tokens but `hasDriveScope` fails, revoke them (best effort, POST to `GOOGLE_REVOKE_URL` with the refresh token, errors ignored) before answering "denied".
- Tests in `tests/drive-functions.test.js`.

### 16. Code tidy-ups
- `wrapText` and `clipText` (debt-card.js) never cut inside a surrogate pair (step the cut back one when it would split one).
- `fmtNum` (debt-card.js) uses a module locale that defaults to the phone's (`undefined`, as today) and tests set to `"en-US"` through a small exported test hook, so the debt-card tests pass on any machine.
- `#dbtMsDelete` deletes `debtSelectRows().filter(r => debtSelected.has(r.id))`, like Share.
- debts.js `blockSelect`: the arrow helper becomes a plain inner `function`.
- debt-card.js DPR step-down uses `Math.floor` so the canvas never exceeds 16M pixels.
- tests/finance-helpers.test.js: one blank line (not two) before each section banner.
- Remove the `#v87CatStub` block from index.html and its two handover paragraphs (nobody can still be on v87; the current cache name is v101).

### Dropped from TODO.md
- Banner "Edit & Confirm → Record not found": fixed in v80 (`369bc63`); the flow POSTs a new record.
- "Save as new" references: the button was replaced by Duplicate; item 12 covers the remaining case.

## Release bookkeeping
- Version **v102**: `APP_VERSION` (public/app.js line 6), `CACHE` (public/sw.js line 2), and the cache-name pin in `tests/drive-functions.test.js`.
- handover.md updated so every sentence is true of the new code (store errors, `runSave`, `#appToast`, animation, a11y helpers, renames, money limits, statement, spacing numbers).
- `TODO.md`: tick everything done; leave the items that need Bill's hands (v101 phone check, client-secret rotation, Cloudflare rate-limit rule).
- `node tests/run.js` passes with the new tests. Not pushed until Bill says "push".

## Calls made by the designer after the builder check
- **Colour detour double tap:** after the first tap opens the new-category colour panel, Save ignores taps for 600 ms and the colour panel's own confirm is what continues the save (through `runSave`).
- **Stacked sheets** (colour sheet over the record editor, floodgate over the rule editor, icon pickers over Settings): Escape and the Tab trap apply to the **topmost** open sheet only; closing it returns focus inside the sheet underneath.
- **Failed category save:** keep `persistCategories`' existing restore of `settings` and its existing message; do not add the new banner there.
- **Storage failure during the startup recurring run:** show the top banner once ("Couldn't save. Your phone's storage may be full. Nothing was changed."); nothing is lost because the store reloads and the next launch retries.
- **Split-lends "too small to convert":** run the split-lend currency conversion and its check **before** the record is saved, so a blocked save writes nothing.

## Left to the builder
- Exact keyframe curves and durations within the stated ranges.
- Internal names of helpers beyond those named here.
- How `#appToast` stacks with the existing sync bubble (it must not cover the top bar's buttons).
