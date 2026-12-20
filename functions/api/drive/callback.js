/* GET /api/drive/callback?code&state (or ?error&state) — Google lands here.
   Parks { code } or { error } in KV under `state` for HANDOFF_TTL seconds for
   the app to claim with its PKCE verifier; does NOT exchange the code
   (spec §5.2 step 3). The binding cookie set by /start (step 2b) decides
   "Linked to this phone ✓ / ✗"; with DRIVE_REQUIRE_BINDING = "on" an unbound
   code is not parked — { error: "not_linked" } is, so the claim is denied.
   Every response clears the binding cookie. */
import {
  HANDOFF_TTL, isConfigured, validState, validToken, cleanErrorCode,
  reasonForError, escapeHtml, htmlPage, isBound, clearBindCookie,
  STANDALONE_SCRIPT, backLinks,
} from "../../../lib/drive-server.js";

const LINKED = "Linked to this phone ✓";
const NOT_LINKED = "Not linked to this phone ✗";

function resultPage(heading, ok, bound) {
  const h = escapeHtml(heading);
  return htmlPage(
    ok ? "Google Drive connected" : "Not connected",
    `<h1 class="${ok ? "ok" : "bad"}">${h}</h1>
<p class="bind">${escapeHtml(bound ? LINKED : NOT_LINKED)}</p>
${backLinks()}`,
    200,
    STANDALONE_SCRIPT,
    clearBindCookie()
  );
}

function errorPage(message, status) {
  return htmlPage(
    "Not connected",
    `<h1 class="bad">Not connected</h1>
<p>${escapeHtml(message)}</p>
${backLinks()}`,
    status,
    STANDALONE_SCRIPT,
    clearBindCookie()
  );
}

export async function onRequestGet({ request, env }) {
  if (!isConfigured(env)) {
    return errorPage("Drive backup isn't set up on this site yet.", 503);
  }
  const q = new URL(request.url).searchParams;
  const state = q.get("state");
  if (!validState(state)) {
    return errorPage("This sign-in link isn't valid. Try again from MuniTrakr.", 400);
  }
  const code = q.get("code");
  const error = q.get("error");
  const bound = await isBound(request, state, env.GOOGLE_CLIENT_SECRET);
  let entry;
  if (code !== null && validToken(code)) {
    entry = bound || env.DRIVE_REQUIRE_BINDING !== "on" ? { code } : { error: "not_linked" };
  } else if (error !== null) {
    entry = { error: cleanErrorCode(error) };
  } else {
    return errorPage("This sign-in link isn't valid. Try again from MuniTrakr.", 400);
  }
  try {
    await env.DRIVE_HANDOFF.put(state, JSON.stringify(entry), { expirationTtl: HANDOFF_TTL });
  } catch (e) {
    return errorPage("Could not finish connecting. Try again from MuniTrakr.", 500);
  }
  return entry.code
    ? resultPage("✓ Google Drive connected", true, bound)
    : resultPage("Not connected: " + reasonForError(entry.error), false, bound);
}
