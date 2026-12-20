# Automatic Google Drive backup — design (v100)

Status: **approved by Bill** · 2026-12-20 (builder check done; Bill's answers, the cloud button and compact files folded in)

## 1. Intent

MuniTrakr / DebtTrakr keeps every byte in the phone's `localStorage` (`fin_store`), inside one iPhone home-screen copy of the app. Deleting the home-screen icon, replacing or losing the phone, or (rarely) iOS evicting storage loses everything. The existing Settings → Backup & Restore makes a JSON file by hand (share sheet / download) and restores from a file — it works, but only when someone remembers.

Bill and a handful of friends use the same deployment (`https://fosz-munitrakr.pages.dev`). Each person wants their data backed up **automatically** to **their own** Google Drive, with no step each time.

## 2. Goals, non-goals, anti-goals

**Goals**
- Each person connects their own Google account **once** (Settings → Backup & Restore → Connect Google Drive). After that, backups happen with no taps while the app is in use.
- Backups are **visible** files in a **"MuniTrakr Backups"** folder in that person's My Drive, so they can see, open, download or share them without the app.
- **History:** one file per calendar day; the newest **30** daily files are kept, older ones deleted automatically.
- **Restore from Drive** inside the app: pick a date from the list, confirm, the app's data is replaced.
- Clear status: which account, when the last backup succeeded, and a plain error when it didn't.

**Non-goals**
- Sync between devices or between people. One device per Google account is the supported setup; a second device connected to the same Google account writes the same day's file (last writer wins for that day; earlier days are untouched).
- Background backups while the app is closed — iOS home-screen apps cannot run anything then (no Background Sync / Periodic Sync in WebKit). "Automatic" means while the app is open, and when it is being left.
- Encryption with a separate password (Bill decided: a forgotten password would lose the backup). The files rely on Google account security, like the person's photos.
- Android / desktop specifics beyond "it works in a normal browser too".

**Anti-goals (failure even if it "works")**
- **An empty or near-new app overwriting a good backup.** A re-added home-screen icon starts empty; auto-backup must never upload an empty store, and connecting on a device whose Drive already holds backups must ask before anything is uploaded (Bill: Restore from Drive / Upload from this phone / Cancel).
- Google credentials ending up inside a backup file (the visible files can be shared by hand).
- Our server becoming a store of people's Google credentials or of their financial data.
- Breaking the existing manual Back up / Restore, or any existing feature, for people who never connect.

## 3. Constraints

- Static vanilla-JS PWA on Cloudflare Pages, auto-deployed from `main` (Git integration). No build step. Data model in `handover.md` §3.
- iOS home-screen (standalone) web app is the main target. Facts that shape the design (researched 2026-12-20, sources in the conversation): Google's browser-only token flow cannot renew access silently (a gesture + popup every hour) and popups are unreliable in iOS standalone apps; Google's **authorization-code flow with a refresh token** needs a server holding the client secret; full-page redirects are the reliable OAuth navigation on iOS; an out-of-scope navigation from a standalone app may complete in an in-app browser that does **not** share the app's `localStorage`.
- Google scopes: `https://www.googleapis.com/auth/drive.file` (only files the app created; non-sensitive) is the only scope requested (v101); the account email comes from Drive `about`. With non-sensitive scopes only, the Google Cloud app can be **"In production"** (avoids the 7-day refresh-token expiry of "Testing") and needs no security assessment; brand verification is optional under 100 users.
- Cloudflare Pages Functions (free plan: 100k requests/day, 10 ms CPU, secrets via environment, KV bindings) live in `/functions` at the project root and deploy with the site.
- The service worker (`public/sw.js`) caches every same-origin GET (stale-while-revalidate). **`/api/` must be excluded**, or claim/status calls would be served stale.
- Node only on Bill's PC (never Python). Tests: `node tests/run.js`.

## 4. Approaches (Bill chose A)

- **A. Connect once, then fully automatic (chosen).** Authorization-code flow + PKCE via a tiny Cloudflare Pages Function. The long-lived refresh token is stored on the phone; the server only mints short-lived access tokens and never stores tokens or data. Automatic, survives app restarts, works in iOS standalone.
- **B. No server, one tap per backup.** Google's browser token flow; a tap (and often a sign-in popup) for most backups; popups misbehave in iOS standalone apps. Not automatic — rejected.
- **C. Reminder only.** The app nags after N days; one tap opens the share sheet to save to Drive. No Google setup, but manual — rejected.

## 5. Design

### 5.1 Pieces

| Piece | Where | Role |
|---|---|---|
| Pages Functions | `functions/api/drive/*.js` (ESM, `onRequestGet` / `onRequestPost`) | OAuth start / callback / claim, access-token minting, revoke |
| KV namespace (binding `DRIVE_HANDOFF`) | Cloudflare | Holds a one-time authorization **code** for ≤ 10 minutes between the OAuth callback and the app claiming it. Nothing else. |
| Secrets / vars | Cloudflare Pages → Settings → Variables and Secrets | `GOOGLE_CLIENT_ID` (var), `GOOGLE_CLIENT_SECRET` (secret), `DRIVE_REDIRECT_URI` (var, `https://fosz-munitrakr.pages.dev/api/drive/callback`), `DRIVE_BACKUP_PUBLIC` (var, `on` to show the feature to everyone — §5.9) |
| Drive client | `public/app.js` (+ pure helpers in `public/finance-helpers.js`) | Connect UI, auto-backup scheduler, Drive REST calls with `fetch` + Bearer token, restore list |
| Connection state | `localStorage["fin_drive"]` (**separate key**, never part of `fin_store`) | `{ refreshToken, email, folderId, lastSuccessAt, lastError, dirty, pending, checkPending, config }` |
| Setup guide | `docs/google-drive-setup.md` | Step-by-step for Bill: Google Cloud project, consent screen, OAuth client, Drive API, Cloudflare KV + vars/secrets |
| Privacy page | `public/privacy.html` | Short plain statement (data stays on the phone and in the user's own Drive; the server keeps nothing); linked from the consent screen |

### 5.2 Connect flow (handoff through the server, robust to iOS's in-app browser)

1. **Tap "Connect Google Drive".** The app makes `connectId` (random, 128-bit+, base64url) and a PKCE `verifier` (random 43–128 chars), computes `challenge = base64url(SHA-256(verifier))` (WebCrypto), stores `pending = { connectId, verifier, startedAt }` in `fin_drive`, then navigates the page (`location.href`) to `/api/drive/start?state=<connectId>&challenge=<challenge>`.
2. **`GET /api/drive/start`** first refuses any navigation that did not come from the app itself (anti-phishing: otherwise anyone could send a victim a genuine start link built with the attacker's own PKCE pair and then claim the victim's Drive access): it requires the `Sec-Fetch-Site` request header to be `same-origin`; when that header is absent (older browsers) it requires the `Referer` header to start with the request's own origin + `/`; otherwise **403** with a plain page "Start connecting from MuniTrakr → Settings → Backup & Restore." (The app sets no referrer policy, so a same-origin navigation carries both headers on iOS 16.4+.) Then it validates the two params (shape/length) and answers **302** to `https://accounts.google.com/o/oauth2/v2/auth` with `client_id`, `redirect_uri`, `response_type=code`, `scope=https://www.googleapis.com/auth/drive.file` (only that one scope — v101: asking for openid/email too makes Google show Drive as an easy-to-miss checkbox on its granular-consent screen; a single non-sign-in scope gets no checkbox), `access_type=offline`, `prompt=consent`, `include_granted_scopes=true`, `state`, `code_challenge`, `code_challenge_method=S256`. If the env is not configured it answers **503** with a plain page (the app never sends people there in that state — see the config check in §5.7).
2b. **Binding the sign-in to the phone that started it.** The same-origin check in step 2 only stops a lazy attacker: anyone can build the Google authorize URL directly (client id and redirect URI are public) with their own `state` + PKCE pair, phish a victim into approving, and claim the code. The real defence is a binding cookie: `/api/drive/start` sets `__Host-mt_drive_bind = <state>.<HMAC-SHA256(GOOGLE_CLIENT_SECRET, state) base64url>` (`Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600`) on its 302; the callback computes `bound` = the cookie is present, its state part equals the query `state`, and its HMAC verifies. **Whether iOS returns from Google to a context that has this cookie is unknown until Bill's phone test**, so: the callback page shows a small line "Linked to this phone ✓" or "Not linked to this phone ✗" (diagnostic for the test); when env `DRIVE_REQUIRE_BINDING` is `"on"` an unbound callback stores `{ error: "not_linked" }` instead of the code (claim → `denied` with reason "Start connecting again from MuniTrakr on this phone"); otherwise the code is stored either way. Bill turns `DRIVE_REQUIRE_BINDING=on` once his test shows ✓, **before** opening the feature to friends. If his test shows ✗, the residual risk (a phished friend's MuniTrakr backup files exposed) is documented and decided with Bill.
3. **Google → `GET /api/drive/callback?code&state`** (or `?error&state` when the person cancels). The function stores `KV[state] = { code }` or `{ error }` with a **600 s** TTL and returns a tiny self-contained HTML page. Its wording depends on where it opened (checked in the page with `navigator.standalone === true` or `matchMedia("(display-mode: standalone)")`): inside the home-screen app it shows "✓ Google Drive connected" and a **Back to MuniTrakr** button (link to `/`); anywhere else (iOS in-app browser sheet, Safari) it shows "✓ Google Drive connected — tap **Done** (top left) to return to MuniTrakr" and **no** link, because a link there would open a separate, empty copy of the app. A cancelled sign-in shows "Not connected: <reason>" the same way. It does **not** exchange the code: the code is useless without the PKCE verifier, which never left the phone.
4. **The app claims** whenever it has a `pending` younger than 10 minutes — at launch, on `visibilitychange → visible`, when Settings opens, and on a "Finish connecting" button shown while pending: **`POST /api/drive/claim { connectId, verifier }`**. The function reads and deletes `KV[connectId]`; on `{ code }` it exchanges `code + verifier + client secret + redirect_uri` at `https://oauth2.googleapis.com/token`, checks that `drive.file` is in the granted `scope`, gets `email` from `GET https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)` with the new access token (v101; any failure → `""`, never fails the claim; an `id_token` email is still used if one is present), and returns `{ refreshToken, accessToken, expiresIn, email }`. Not found yet → `{ status: "waiting" }`; expired/unknown → `{ status: "expired" }`; `{ error }` → `{ status: "denied", reason }`; `drive.file` not granted → `{ status: "denied", reason: "Google didn't give MuniTrakr access to Drive. Tap Connect and allow access." }`.
5. The app stores `refreshToken` + `email`, clears `pending`, keeps the access token in memory only, and runs the **connect check** (§5.5) before any upload.

Works whether Google's redirect lands back in the standalone app (it claims on load) or in an in-app browser sheet (the person closes it; the app claims on `visible`).

### 5.3 Access tokens, disconnect, revoked access

- **`POST /api/drive/token { refreshToken }`** → Google token endpoint (`grant_type=refresh_token`) → `{ accessToken, expiresIn }`. Google `invalid_grant` → **`{ status: "revoked" }`** (HTTP 200 with that status, so the app can tell it apart from a network failure).
- The app caches the access token in memory until 60 s before expiry; a Drive call answering **401** fetches a new one once and retries.
- **Revoked** (person removed access in their Google account, or 6 months unused): the app keeps `email` but drops `refreshToken`, shows "Google access was removed — Reconnect", and stops trying.
- **Disconnect** button: `POST /api/drive/revoke { refreshToken }` (server calls `https://oauth2.googleapis.com/revoke`), then clears `fin_drive` **regardless** of the revoke result. Files already in Drive stay.
- All `/api/drive/*` handlers: JSON in/out, same-origin only (no CORS headers), reject bodies over 8 KB, never log tokens, generic error messages.

### 5.4 Drive layout and calls (browser → Drive REST v3, `fetch` with Bearer)

- **Folder** "MuniTrakr Backups" in My Drive root. Found with `files.list` `q = name='MuniTrakr Backups' and mimeType='application/vnd.google-apps.folder' and trashed=false` (with `drive.file` only app-created folders are visible); created if none. `folderId` cached in `fin_drive`; a 404 / trashed folder → look up again / recreate.
- **Daily file** `munitrakr-backup-YYYY-MM-DD.json` (**local** date of the backup). Content = the same store the manual "Back up" saves, but **compact** (exactly the saved `localStorage["fin_store"]` text, which `saveStore()` writes as `JSON.stringify(store)` — the Drive code reads that text and never reloads or reassigns the in-memory `store`; no indentation — about 30% smaller; Bill approved). `JSON.parse` reads both forms, so a file downloaded from Drive restores through the existing file Restore too.
- **Upload:** today's file exists (look up by name in the folder, or cached id for today) → `PATCH https://www.googleapis.com/upload/drive/v3/files/{id}?uploadType=media`; else `POST …/upload/drive/v3/files?uploadType=multipart` with `{ name, parents: [folderId], mimeType: "application/json" }`.
- **Retention:** after creating a **new** day's file, list the folder's `munitrakr-backup-*.json` files and delete all but the newest **30** by the date in the name (pure helper decides; ignore files whose name doesn't parse). Files the person put in the folder themselves are invisible to `drive.file` and never touched.

### 5.5 When it backs up (the scheduler)

Preconditions for any automatic run: connected (has `refreshToken`), `navigator.onLine`, **store not empty** (helper `isStoreEmpty`: no records **and** no debts), no run in progress, and the connect check finished (below).

- **Any write of `fin_store`** (every `saveStore()` and the direct `localStorage.setItem(STORE_KEY, …)` writes) sets `dirty = true` in `fin_drive` and (re)starts a **10 s** debounce timer → run.
- **`visibilitychange → hidden` / `pagehide`:** if dirty, run now (best effort; iOS may suspend the page mid-upload — `dirty` stays set and the next trigger retries).
- **Launch and `visibilitychange → visible`:** run if `dirty`, or if the last success is older than **24 h**.
- A change arriving during a run leaves `dirty` set, and a run starts again after the current one finishes.
- **Success:** `lastSuccessAt = now`, `dirty = false`, `lastError = null`. **Failure:** `lastError = { at, kind, message }` (`offline` / `revoked` / `drive` / `server`); `dirty` stays; the next trigger retries. No retry loops or timers beyond the triggers above.
- **"Back up now"** button runs immediately (still refuses an empty store, with the message "Nothing to back up yet").

**Connect check** (the anti-goal guard; Bill's rule). Right after a successful claim, and **before anything is uploaded**, the app lists the folder:
- **Drive has backups:** one dialog, no "Not now": "Your Google Drive has MuniTrakr backups (latest <date>)." with **Restore from Drive** (restore the latest, §5.6), **Upload from this phone** (shown only when the store is not empty), and **Cancel**. Cancel = do not connect: revoke the token (as Disconnect does) and clear `fin_drive`, so nothing is uploaded and Settings is back to "Not connected". Until a button is chosen the connection is not finished (`fin_drive.checkPending = true`); if the app is closed with the dialog open, the dialog shows again next time Settings opens (or at launch) and auto-backup stays off meanwhile.
- **Upload from this phone** first makes a **kept copy** of the newest existing backup: `files.copy` to `munitrakr-backup-YYYY-MM-DD-kept.json` (date = the copied file's date) in the same folder. The retention helper never deletes it (its name does not parse as a daily file). Then the normal backup runs and overwrites/creates today's file. So the old device's last state can always be restored.
- **Drive has no backups:** connect finishes and a backup runs immediately (unless the store is empty).

### 5.6 Restore from Drive

"Restore from Drive" lists the folder's backup files, newest first, as e.g. "Sat 19 Dec 2026 · 84 KB" (date from the name, size from `files.list` `size`). Picking one → the existing confirm text ("Restore will REPLACE all current data on this device with the backup. Continue?") → download (`files.get?alt=media`) → the **same** validation + apply path as the file Restore (factor the current `#restoreInput` handler's body into `applyBackupData(data)`), → reload. `fin_drive` is not touched by a restore except one flag: every restore (file or Drive, including the connect check's Restore) sets `keepBeforeNext: true`, so the **next successful backup first `files.copy`s today's daily file (if it exists) to the next free `-kept` / `-kept-N` name** and then clears the flag — restoring an older date never silently replaces today's backup (anti-goal). The restored data then backs up as today's file. If the phone's storage refuses the restored data (`saveStore()` returns false), the restore stops with an error message, nothing else changes (no reload, `checkPending` stays set during a connect check).

### 5.7 Settings UI (Backup & Restore block)

The block keeps its title. New top part "Google Drive"; the existing two buttons move under a small "Backup file" sub-heading, unchanged in behaviour. Intro text becomes: "Your data lives on this device. Connect Google Drive to back it up automatically, or save a backup file by hand." States:

- **Not connected:** one line "Back up automatically to your own Google Drive." + **Connect Google Drive** button.
- **Connecting** (pending): "Finishing connection…" + **Finish connecting** button; after 10 min: "Connection timed out — try again" + Connect button.
- **Connected:** "Google Drive · bill@gmail.com" then a status line — green "Backed up 2 min ago" / muted "Backing up…" / muted "Nothing to back up yet" / red "Not backed up — no internet. Will retry." / red "Google access was removed." — and buttons **Back up now**, **Restore from Drive**, **Disconnect** (Disconnect asks to confirm). Relative times: "just now", "N min ago", "N h ago", "yesterday", then the date.
- **Hidden** (default until Bill opens it to everyone, §5.9): the whole Google Drive part is not shown; the block looks as it does today except for the "Backup file" sub-heading.
- **Not configured** (config check says the server lacks its settings): "Drive backup isn't set up on this site yet." and no button.

All three themes (default, aero, yoimiya) use the existing `.settings-block` / `.btn-primary` / `.muted` / `.form-error` styles; no new visual language. (Mockup: `C:\Users\FosZ-Desktop\Desktop\mockups\drive-backup\`.)

### 5.8 Service worker and stale caches

- `sw.js` fetch handler: `if (url.pathname.startsWith("/api/")) return;` before the cache logic.
- `privacy.html` is not added to the precache list.
- Mixed cache (new `app.js`, old `finance-helpers.js` without the new helpers): `typeof` guards like the existing ones; the Drive section hides itself instead of failing. Old `app.js` with new files: nothing references the new code.

### 5.9 Rollout gate (hidden until Bill has tested it)

- **`GET /api/drive/config`** → `{ configured, public }`: `configured` = the three env values are present; `public` = env var `DRIVE_BACKUP_PUBLIC` equals `"on"`. Called when Settings opens (not cached by the service worker, §5.8). On a network failure the app keeps the last answer it got (stored in `fin_drive`), or treats it as hidden when it never had one.
- **The Drive part shows** when `public` is true **or** this device is unlocked. Unlock: tap the "App version" line (`#appVer`) **5 times within 3 seconds** → the flag `driveUnlocked: true` is saved in `localStorage["fin_drive_unlock"]` (its own key; never in `fin_store` or a backup) and the message line says "Google Drive backup unlocked on this device." Tapping 5 times again locks it (only while not connected).
- A connected device always shows its Drive part (and keeps backing up) even if the gate later closes — the gate controls who can **start** connecting, not existing connections.
- Bill's steps: deploy → set up Google + Cloudflare (`docs/google-drive-setup.md`) → unlock on his iPhone → test → set `DRIVE_BACKUP_PUBLIC=on` in Cloudflare and redeploy (Cloudflare applies variable changes to new deployments) → friends see it.

### 5.10 Pure helpers (in `finance-helpers.js`, unit-tested)

`isStoreEmpty(store)`, `driveBackupName(date)` / `parseDriveBackupName(name)`, `pickBackupsToDelete(names, keep)` (ignores names that are not exactly `munitrakr-backup-YYYY-MM-DD.json`, so `-kept` copies are never deleted), `shouldAutoBackup({ connected, online, empty, running, checkPending, dirty, lastSuccessAt, now, trigger })`, `relativeBackupTime(ms, now)`. Function logic (state validation, id_token email extraction, Google error mapping) is unit-tested in Node by importing the ESM handlers with a fake `fetch` and an in-memory KV.

### 5.11 Cloud button (top-right status + quick backup)

- A third floating button `#syncBtn` (same `.float-btn` look and per-theme styling as `#summaryBtn` / `#settingsBtn`), **shown only while this device is connected** to Drive (has a refresh token, or has just lost access — see Problem). Placement: MuniTrakr — left of the chart button (`right` offset = the settings offset + 100px); DebtTrakr (no chart button) — left of the gear (+ 50px). Hidden on the same pages as the chart button (Settings, Summary, category Edit). While it shows, `.topbar` gets enough right padding (about 168px instead of 118px) so the long date ellipsises before the three buttons, never under them.
- **Icon** (Bill's pick, mockup `C:\Users\FosZ-Desktop\Desktop\mockups\drive-backup\cloud-f.png`): a line cloud open at its bottom-right, with the state symbol in that gap. 24×24 viewBox, stroke 2, round caps/joins. Cloud `M12 18H7a5 5 0 0 1-.7-9.95A6 6 0 0 1 17.7 9a4 4 0 0 1 3.1 2.6`; ✓ `M14.6 17.4l2.3 2.3 4.6-4.8` (stroke 2.3, colour `var(--in)`); ↑ `M18 21.5v-7.5M15.1 16.8 18 13.9l2.9 2.9` (2.2); ✕ `M14.8 14.8l6 6M20.8 14.8l-6 6` (2.2); ! `M18 13.8v4.4M18 21.2v.1` (2.4).
- **States** (from `fin_drive` + whether a run is in progress):
  - **Up to date** (not dirty, last run succeeded): normal button colours, cloud + green ✓. Tap → a small bubble under the button for 3 s: "✓ Backed up <relative time>" and the account email on a second muted line.
  - **Changes waiting** (dirty, including during the 10 s debounce, or never backed up yet): accent colour (`color` and `border-color: var(--accent)`), cloud + ↑. Tap → back up now.
  - **Uploading**: as Changes waiting, the ↑ pulses (opacity animation, off under `prefers-reduced-motion`). Tap → nothing new (the bubble says "Backing up…").
  - **No internet** (last error `offline`, or `navigator.onLine` false with changes waiting): red (`var(--out)`), cloud + ✕. Tap → try now; still offline → bubble "No internet — will back up when you're online" (red border).
  - **Problem** (`revoked`, `drive` or `server` error): red, cloud + !. Tap → `revoked` opens Settings at the Backup & Restore block (expanded); other problems try again, and on a new failure the bubble shows the error line from §5.7.
- The connect check (§5.5) waiting for a choice counts as **Changes waiting**, and a tap opens that dialog. `aria-label` follows the state ("Backed up", "Back up now", "Backing up", "Backup failed — no internet", "Backup problem").
- The button reflects state changes immediately (every scheduler transition re-renders it). It exists in all three themes; check that the green ✓ and the accent/red borders read on aero's light buttons.

## 6. Decided by Bill (verbatim intent)

- Approach A; each person's own Google Drive; automatic.
- Never let an empty app overwrite a good backup; offer "Restore from Drive" when connecting on an empty app.
- Keep history: one file per day, last 30 days, cleaned up automatically; restore picks a date.
- No extra password.
- Files visible in a "MuniTrakr Backups" folder.
- When connecting and Drive already has backups: ask **Restore from Drive / Upload from this phone / Cancel** — no "Not now"; Cancel goes back and does not connect Drive.
- Keep the feature hidden until Bill has tested it on his phone; then he opens it to everyone.
- A cloud button next to the chart button: shows pending / up to date (and problems); tap backs up immediately when changes are waiting. Icon: option F with the symbol at the bottom-right.
- Compact JSON for the Drive files.

**Controller's calls (Bill can overrule):** the "-kept" copy of the newest old backup before "Upload from this phone"; the callback page says "tap Done" outside the app window instead of linking to `/`; unlock by tapping the version line 5 times; `DRIVE_BACKUP_PUBLIC` as the switch; the 10 s debounce, 24 h staleness, 30-file retention by date in the name; `isStoreEmpty` = no records and no debts.

## 7. Left to the builder

Exact module/file split inside `functions/`, helper signatures beyond the names above, debounce plumbing, markup details within the existing styles, test harness mechanics (fake Google endpoints in the browser harness), wording of error lines not quoted here. Version bump to **v100** (`APP_VERSION` + `CACHE`), `handover.md` refresh, and `docs/google-drive-setup.md`.

## 8. Risks to confirm

- **iOS redirect landing context** — handled either way by the server handoff, but confirm on Bill's iPhone (home-screen app) before calling it done.
- **Authorized domain** — `fosz-munitrakr.pages.dev` must be accepted on the Google consent screen (pages.dev is a public suffix, so the subdomain is its own registrable domain). If Google refuses, fallback: a custom domain (Bill's call then).
- **Unverified-app screen** — expected not to appear for non-sensitive scopes "In production"; if it does, people tap "Advanced → Go to MuniTrakr", or Bill submits the free brand verification.
- **Free-plan limits** — far above need (a few function calls per person per day; KV ≤ 1 write per connect).
