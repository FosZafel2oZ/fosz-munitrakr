# MuniTrakr — To-do list

Everything we've parked, in one place. Each new item gets a short design (and a mockup if it's visual) and your yes before it's built. Last tidied 2026-12-22 (v102).

## Still open (needs your hands)
- [ ] Check on a phone that a fresh connect shows a single Google screen with no checkbox (v101), and that friends' first connects work.
- [ ] Optional: rotate the Google client secret. It was visible in a setup screenshot.
- [ ] Optional: a Cloudflare rate-limit rule against KV write abuse on the public callback.

## Done in v102
- [x] **Data safety:** double-tap Save guard on every editor; swapped sub-category names no longer merge; a failed save (phone storage full) now tells you; the boot race in `processRecurring` is fixed.
- [x] **Animation** when a record is added or edited (slide in + glow).
- [x] **Statement equation** shows every term (no line limit).
- [x] **Theme settings** spacing tightened.
- [x] **Category delete** says how many records use the category.
- [x] **Chip labels:** Thai and hyphenated names wrap instead of being squeezed.
- [x] **Accessibility:** sheets move keyboard focus, drag handles work from a keyboard, Summary number buttons are 38px tall.
- [x] **Quick picks:** a plain banner Confirm of a recurring record now counts as "recently added".
- [x] **Duplicate:** the orphan-rule case (original record keeps a dead rule link) is handled.
- [x] **Money edge cases:** very large amounts, tiny foreign amounts, the settled check in whole cents, debt sort tiebreak, `balanceAfterRecord` guard.
- [x] **Drive:** timeout on the token exchange; the partial Google grant is revoked when a connect is refused.
- [x] **Code tidy-ups:** `wrapText` surrogate pairs, locale-proof debt-card tests, debt delete intersect, `blockSelect` style, canvas DPR rounding, test-file blank line.
- [x] Removed the `#v87CatStub` transition stub.
