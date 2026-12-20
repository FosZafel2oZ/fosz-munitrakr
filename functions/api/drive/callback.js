/* GET /api/drive/callback?code&state (or ?error&state) — Google lands here.
   Parks { code } or { error } in KV under `state` for HANDOFF_TTL seconds for
   the app to claim with its PKCE verifier; does NOT exchange the code
   (spec §5.2 step 3). */
import {
  HANDOFF_TTL, isConfigured, validState, validToken, cleanErrorCode,
  reasonForError, escapeHtml, htmlPage,
} from "../../../lib/drive-server.js";

// Inside the home-screen app: show the Back button. Anywhere else (iOS
// in-app browser sheet, Safari): tell them to tap Done — a link there would
// open a separate, empty copy of the app. Default (no script) = elsewhere.
const STANDALONE_SCRIPT = `(function () {
  var standalone = window.navigator.standalone === true ||
    (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
  if (standalone) {
    document.getElementById("inApp").classList.remove("hidden");
    document.getElementById("elsewhere").classList.add("hidden");
  }
})();`;

function resultPage(heading, ok) {
  const h = escapeHtml(heading);
  return htmlPage(
    ok ? "Google Drive connected" : "Not connected",
    `<h1 class="${ok ? "ok" : "bad"}">${h}</h1>
<div id="inApp" class="hidden"><a class="btn" href="/">Back to MuniTrakr</a></div>
<div id="elsewhere"><p>Tap <b>Done</b> (top left) to return to MuniTrakr.</p></div>`,
    200,
    STANDALONE_SCRIPT
  );
}

function errorPage(message, status) {
  return htmlPage(
    "Not connected",
    `<h1 class="bad">Not connected</h1>
<p>${escapeHtml(message)}</p>`,
    status
  );
}

export async function onRequestGet({ request, env }) {
  if (!isConfigured(env)) {
    return errorPage("Drive backup isn't set up on this site yet.", 503);
  }
  const q = new URL(request.url).searchParams;
  const state = q.get("state");
  if (!validState(state)) {
    return errorPage("This sign-in link isn't valid. Go back to MuniTrakr and try again.", 400);
  }
  const code = q.get("code");
  const error = q.get("error");
  let entry;
  if (code !== null && validToken(code)) entry = { code };
  else if (error !== null) entry = { error: cleanErrorCode(error) };
  else {
    return errorPage("This sign-in link isn't valid. Go back to MuniTrakr and try again.", 400);
  }
  try {
    await env.DRIVE_HANDOFF.put(state, JSON.stringify(entry), { expirationTtl: HANDOFF_TTL });
  } catch (e) {
    return errorPage("Could not finish connecting. Go back to MuniTrakr and try again.", 500);
  }
  return entry.code
    ? resultPage("✓ Google Drive connected", true)
    : resultPage("Not connected: " + reasonForError(entry.error), false);
}
