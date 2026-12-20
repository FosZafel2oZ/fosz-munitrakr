# Google Drive backup — setup guide

For the owner. No coding needed; it is a lot of clicking in two websites (Google Cloud and Cloudflare), once. Allow about 30 minutes.

What you are building: MuniTrakr can back itself up to each person's own Google Drive. For that, Google needs to know about the app (an "OAuth client"), and your Cloudflare site needs three settings and one small storage box so the sign-in can be handed from Google to the phone.

Google and Cloudflare rename buttons now and then. The names below are from their documentation (links at the end). If a button looks slightly different, look for the closest match.

You will copy a few values between the two sites. Keep a notepad open for them:

- Client ID (from Google, step 4)
- Client secret (from Google, step 4 — shown only once)

Your site address, used everywhere below: `https://fosz-munitrakr.pages.dev`

---

## Part A — Google Cloud

### 1. Create a project
1. Open https://console.cloud.google.com and sign in with the Google account you want to own this (your own).
2. Click the project picker at the top (next to "Google Cloud"), then **New project**.
3. Project name: `MuniTrakr`. Click **Create**.
4. Make sure `MuniTrakr` is now the selected project in the top bar.

You should see: the project name in the top bar.

### 2. Turn on the Google Drive API
1. Open the menu (three lines, top left) → **APIs & Services** → **Library**.
2. Search for `Google Drive API`, open it, click **Enable**.

You should see: a Google Drive API page with a **Manage** button instead of Enable. (**APIs & Services → Enabled APIs & services** also lists it.)

### 3. Set up the consent screen ("Google Auth Platform")
This is the screen people see when they connect. Open the menu → **Google Auth Platform**. If it says "not configured yet", click **Get started** and fill in the wizard. The pages below are also reachable in the left menu: **Branding**, **Audience**, **Clients**, **Data access**.

**Branding**
1. Add the authorized domain first: in **Authorized domains** click **Add domain** and enter `fosz-munitrakr.pages.dev` (no `https://`, no slash). Google asks for this before it accepts the links below.
2. **App name:** `MuniTrakr`
3. **User support email:** choose your email from the list.
4. **App domain → Application home page:** `https://fosz-munitrakr.pages.dev`
5. **Application privacy policy link:** `https://fosz-munitrakr.pages.dev/privacy.html`
6. Leave the terms of service link and the logo empty.
7. **Developer contact information:** your email.
8. Save / continue. If the page shows a **Publish branding** or **Verify Branding** button, you can leave it for now (see "If something goes wrong").

**Audience**
1. Choose **External** (so friends with ordinary Gmail accounts can use it).
2. Click **Publish app** and confirm. Status must change from **Testing** to **In production**.

   This matters: in "Testing" mode Google expires the backup key after 7 days and the backup silently stops.

**Data access**
1. Click **Add or remove scopes**.
2. Tick (or, in the "Manually add scopes" box, paste) this one, then click **Update**:
   - `https://www.googleapis.com/auth/drive.file` ("See, edit, create and delete only the specific Google Drive files you use with this app")
3. Check that it appears in the **Non-sensitive** table, then save.

   Only this one. (If `openid` and `.../auth/userinfo.email` are already listed in an existing project, leave them: they are harmless, the app no longer asks for them.) Do not add any other Drive scope: wider ones need Google's review.

You should see: Audience shows **External** and **In production**; Data access lists the `drive.file` scope (older projects may also show openid/email; harmless).

### 4. Create the OAuth client
1. Left menu → **Clients** → **Create client**.
2. Application type: **Web application**. Name: `MuniTrakr web`.
3. **Authorized JavaScript origins:** leave empty. The app does not need them.
4. **Authorized redirect URIs** → **Add URI**:
   `https://fosz-munitrakr.pages.dev/api/drive/callback`
   Copy it exactly: https, no trailing slash.
5. Click **Create**.
6. A box shows the **Client ID** and **Client secret**. Copy both into your notepad now. The secret is shown only once. If you lose it you can make a new one on the same client page later.

You should see: the client listed under Clients with your Client ID.

---

## Part B — Cloudflare

Open https://dash.cloudflare.com and sign in.

### 5. Create the storage box (KV namespace)
1. In the left menu open **Storage & Databases** → **Workers KV** (if you do not see that menu, search the dashboard for "KV").
2. Click **Create instance** (older dashboards say **Create a namespace**).
3. Name: `munitrakr-drive-handoff`. Click **Create**.

You should see: the new name in the list of namespaces. It only ever holds a one-time sign-in code for at most 10 minutes.

### 6. Connect the box to the site
1. Left menu → **Workers & Pages** → click your project (`fosz-munitrakr`).
2. **Settings** → **Bindings** → **Add** → **KV namespace**.
3. **Variable name:** `DRIVE_HANDOFF` (exactly, capitals and underscore).
4. **KV namespace:** pick `munitrakr-drive-handoff`.
5. Set it for **Production** (the binding page offers Production and Preview; production is the one that matters). Save.

### 7. Add the three settings
Still in your project: **Settings** → **Variables and Secrets** → **Add**. Add these one by one, each for **Production**:

| Name | Type | Value |
|---|---|---|
| `GOOGLE_CLIENT_ID` | Text (variable) | the Client ID from step 4 |
| `DRIVE_REDIRECT_URI` | Text (variable) | `https://fosz-munitrakr.pages.dev/api/drive/callback` |
| `GOOGLE_CLIENT_SECRET` | **Secret** (click **Encrypt**) | the Client secret from step 4 |

Click **Save** after each.

Do **not** add `DRIVE_BACKUP_PUBLIC` or `DRIVE_REQUIRE_BINDING` yet. Without the first, the feature stays hidden for everyone except phones you unlock yourself. That is what you want while testing. The second is decided by your phone test (Part C, step 6).

### 8. Check the project layout (one time)
The server code lives in the `functions/` and `lib/` folders at the top of the repository. Cloudflare only finds them if, under **Settings → Build** (or Build configuration):
- **Root directory** is empty / the repository root (not `public`), and
- **Build output directory** is `public`.

This is how the site is already set up, so normally there is nothing to change.

### 9. Deploy again so the new settings take effect
New bindings and variables only reach a new deployment.
1. Project → **Deployments** tab.
2. On the newest deployment, open its **⋯** menu → **Retry deployment**. (If the menu has no such item, make any small commit on `main` and push it. Cloudflare then builds and deploys by itself.)
3. Wait until the deployment says **Success**.

If the next check still says `configured: false` after a retry, use the second route: push a new commit (for example `git commit --allow-empty -m "redeploy"` then push). A retry may reuse the old settings; a fresh build always uses the current ones.

### 10. Check that the server sees its settings
Open https://fosz-munitrakr.pages.dev/api/drive/config in a browser.

You should see: `{"configured":true,"public":false,"binding":false}`

- `configured: true` means all four things are in place (the three settings and the storage box).
- `public: false` and `binding: false` are right for now.

---

## Part C — Test on your phone

1. Open MuniTrakr on your iPhone (the home-screen app). Settings → **App version** → **Check for updates** until the version line says `MuniTrakr v101`.
2. Unlock the feature on this phone: in Settings, tap the version line (**MuniTrakr v101**) **5 times quickly** (within 3 seconds). A green line says "Google Drive backup unlocked on this device."
3. Scroll to **Backup & Restore**. You should now see a **Google Drive** part with **Connect Google Drive**.
4. Tap **Connect Google Drive** and sign in with the Google account whose Drive should hold the backups. Google lists what MuniTrakr may do. There is no box to tick; just tap Continue / Allow.
5. Google sends you to a MuniTrakr page: "✓ Google Drive connected". Under it is a small line: **"Linked to this phone ✓"** or **"Not linked to this phone ✗"**. Read it and note which one you got before you leave the page (step 6 needs it). Then tap **Back to MuniTrakr** (inside the home-screen app), or tap **Done** (top left) if it opened in a sheet. Back in MuniTrakr, if the screen still says "Finishing connection…", tap **Finish connecting**.
6. **The anti-phishing switch.** That line tells whether the sign-in could be tied to this phone. Why it matters: the check that the sign-in started inside MuniTrakr only stops a lazy trick. Someone could build a Google sign-in link of their own, send it to a friend of yours, and if the friend approves it, that person could read and change the friend's MuniTrakr backup files in Drive. The real protection is a small cookie that MuniTrakr's sign-in start page puts on the phone and checks when Google sends the person back. Whether iPhones bring that cookie back is what step 5 showed:
   - **✓ Linked to this phone** — turn the protection on: Cloudflare → project → **Settings** → **Variables and Secrets** → **Add**: name `DRIVE_REQUIRE_BINDING`, value `on` (exactly that, lower case), **Production**. Save, then **deploy again** as in Part B step 9. Check that https://fosz-munitrakr.pages.dev/api/drive/config now shows `"binding":true`. Then Disconnect in the app and connect once more: it must still say "Linked to this phone ✓" and connect normally. Do this **before** Part D.
   - **✗ Not linked to this phone** — leave `DRIVE_REQUIRE_BINDING` unset (with it on, nobody could connect) and tell your developer (Claude) before opening the feature to friends, so the remaining risk can be decided together.
7. If your Drive already has MuniTrakr backups, a window asks **Restore from Drive**, **Upload from this phone** or **Cancel**. For a first test on a fresh Drive you will not see it. Cancel does not connect.
8. The part now shows your email and "✓ Backed up just now". A cloud button with a green tick appears at the top right, left of the chart button.
9. Make a change (add a record). The cloud turns to the accent colour with an up arrow ("changes waiting"). About 10 seconds later it goes back to the green tick. Tap the cloud: a small bubble says when the last backup was, and shows the account.
10. Open Google Drive (drive.google.com, or the Drive app). You should see a folder **MuniTrakr Backups** with a file `munitrakr-backup-YYYY-MM-DD.json` (today's date).
11. Optional: Settings → **Restore from Drive** shows the list of days. Do not pick one unless you want to replace this phone's data.

Notes while testing:
- Backups happen while the app is open, and when you leave it (home button / switch apps). iOS does not let a closed app do anything.
- If you swipe the app away during an upload, the change stays marked as waiting and uploads the next time you open it.
- If a backup hangs (for example the phone woke up with a half-dead connection), the app gives up on it after at most 90 seconds (20 seconds for the small requests around it), shows the red cloud, and tries again at the next chance (a change, opening the app, coming back online, or a tap on the cloud).
- One phone per Google account. Two phones on one account write the same day's file; the last one wins for that day.

---

## Part D — Open it to friends (later)

When you are happy with it, and **only after** Part C step 6 (`DRIVE_REQUIRE_BINDING` = `on`, or a decision with your developer if your phone showed ✗):
1. Cloudflare → project → **Settings** → **Variables and Secrets** → **Add**: name `DRIVE_BACKUP_PUBLIC`, value `on` (exactly that, lower case), **Production**. Save.
2. **Deploy again** exactly as in step 9: **Deployments** → newest deployment → **⋯** → **Retry deployment**, or push a new commit.
3. Check https://fosz-munitrakr.pages.dev/api/drive/config now shows `"public":true`.
4. Friends see the **Google Drive** part after their app updates and they open Settings. Nothing to unlock.

To hide it again: delete the variable (or set it to anything other than `on`) and deploy again. People who are already connected keep their connection and their backups.

---

## If something goes wrong

**Google says "Google hasn't verified this app".** Unlikely: with only the one non-sensitive permission and the app **In production** it normally does not appear. If it does: tap **Advanced** → **Go to MuniTrakr (unsafe)** to continue (it is your own app). To remove the warning for everyone, on Google Auth Platform click **Verify Branding** / **Publish branding** and send Google the branding details (free, for under 100 users). Also check that the Audience page really says **In production**, not Testing.

**Google refuses `fosz-munitrakr.pages.dev` as an authorized domain** (an error such as "Invalid domain" or "must be a top private domain"). Google may not accept a pages.dev address. The fix is a custom domain you own (for example `munitrakr.yourname.com`), added to the Cloudflare Pages project under **Custom domains**. Then repeat with the new address: authorized domain, home page, privacy link, the redirect URI in the OAuth client, and `DRIVE_REDIRECT_URI` in Cloudflare. The app itself must also be opened from the new address, because each address has its own stored data. Decide this with your developer first: it also needs the app's own data moved.

**`/api/drive/config` shows `"configured":false`.** One of the four is missing or the site was not redeployed:
- the binding is named exactly `DRIVE_HANDOFF` and points at your namespace (step 6);
- `GOOGLE_CLIENT_ID`, `DRIVE_REDIRECT_URI`, `GOOGLE_CLIENT_SECRET` are set for **Production** (step 7);
- you deployed after adding them (step 9, use a fresh commit if a retry did not help).
If the page shows an error or a "not found" instead of JSON, the functions did not deploy: check step 8 (root directory = repository root, output = `public`) and look at the deployment's build log.

**Tapping Connect shows "Start connecting from MuniTrakr → Settings → Backup & Restore."** The sign-in start page only accepts being opened from inside MuniTrakr itself. (That stops someone from passing around MuniTrakr's own start link; it does not stop a sign-in link built directly at Google — that is what `DRIVE_REQUIRE_BINDING`, Part C step 6, is for.) You probably opened the `/api/drive/start` address by hand, or from a bookmark or another app. Tap **Back to MuniTrakr** on that page, then Settings → Backup & Restore → **Connect Google Drive** in the app. If it happens even from the button, note the device and iOS version and ask your developer.

**"Not connected: Start connecting again from MuniTrakr on this phone".** `DRIVE_REQUIRE_BINDING` is on and this sign-in could not be tied to the phone that started it (the page said "Not linked to this phone ✗"). Start again from the app's **Connect Google Drive** button on the same phone, and finish the Google sign-in in the window that opens from it. If it keeps happening on an iPhone that showed ✓ before, turn `DRIVE_REQUIRE_BINDING` off again (delete it, deploy again) and ask your developer.

**Google says "redirect_uri_mismatch" (Error 400).** The redirect address in the OAuth client (step 4) and the `DRIVE_REDIRECT_URI` value in Cloudflare (step 7) must be identical to `https://fosz-munitrakr.pages.dev/api/drive/callback`. Fix either one; after changing the Cloudflare value, deploy again.

**"Not connected: Google didn't give MuniTrakr access to Drive. Tap Connect and allow access."** Google did not grant the Drive permission. Connect again and allow access on Google's screen. If it keeps happening, check that `drive.file` is in the Data Access list (step above).

**It stays on "Finishing connection…" / "Still waiting for Google".** Finish the sign-in at Google first, then come back and tap **Finish connecting**. After 10 minutes it says "Connection timed out — try again" (also if Settings was left open the whole time); tap **Connect Google Drive** again.

**The cloud button shows a red exclamation mark.** The last backup failed ("Google Drive didn't accept the backup" or "the backup server didn't answer"). Tap the cloud to try again. If Settings says "Google access was removed.", tap **Reconnect** (this also happens if you remove MuniTrakr in your Google Account, or after 6 months without use).

**Someone keeps hitting the sign-in return address (advanced, optional).** `/api/drive/callback` is public and every hit writes a small entry into the storage box. The Cloudflare free plan allows only about 1,000 such writes a day, so a flood could stop *new* connections for that day (existing backups keep working). If it ever matters, add a rate limit in Cloudflare (the site's **Security** → **WAF** → **Rate limiting rules**, for the path `/api/drive/callback`).

---

## Sources

Google
- Create an OAuth client (Google Auth Platform → Clients): https://support.google.com/cloud/answer/15549257
- Branding (app name, support email, app domain links, authorized domains, Publish branding): https://support.google.com/cloud/answer/15549049
- Audience (External, Testing vs In production, Publish app, 7-day token expiry): https://support.google.com/cloud/answer/15549945
- Data access (Add or remove scopes, Update, non-sensitive classification): https://support.google.com/cloud/answer/15549135
- Enable the Drive API: https://developers.google.com/workspace/drive/api/guides/enable-sdk
- Menu path **APIs & Services → Library** and the project picker are standard Cloud Console navigation (not spelled out step by step on the pages above).

Cloudflare
- Pages Functions bindings (KV binding, variables, secrets, redeploy so a binding takes effect): https://developers.cloudflare.com/pages/functions/bindings/
- Create a KV namespace (Workers KV → Create instance): https://developers.cloudflare.com/kv/get-started/
- Pages Functions get started (`functions/` at the project root, not in the output folder): https://developers.cloudflare.com/pages/functions/get-started/
- Git integration (a push to `main` deploys): https://developers.cloudflare.com/pages/configuration/git-integration/
- Rate limiting rules (not re-checked while writing): https://developers.cloudflare.com/waf/rate-limiting-rules/

Not confirmed in the docs: that **Retry deployment** picks up changed variables (hence the "push a new commit" fallback), the exact wording of Cloudflare's Production/Preview toggle on the binding, and whether pages.dev is accepted as an authorized domain (spec §8 risk).
