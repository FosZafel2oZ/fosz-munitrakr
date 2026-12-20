/* GET /api/drive/start?state=&challenge= → 302 to Google's consent screen
   (authorization-code flow with PKCE, spec §5.2 step 2) with the binding
   cookie that ties the sign-in to this browser (step 2b). */
import {
  GOOGLE_AUTH_URL, SCOPES, isConfigured, validState, validChallenge,
  fromApp, bindCookie, escapeHtml, text, htmlPage,
} from "../../../lib/drive-server.js";

const START_FROM_APP = "Start connecting from MuniTrakr → Settings → Backup & Restore.";
// These pages are reached from inside the app (a same-origin navigation), so
// a plain link back is right here (unlike the callback's pages).
const BACK_LINK = '<a class="btn" href="/">Back to MuniTrakr</a>';

export async function onRequestGet({ request, env }) {
  if (!isConfigured(env)) {
    return htmlPage(
      "MuniTrakr",
      `<h1 class="bad">Drive backup isn't set up on this site yet.</h1>
<p>Your data is safe on your device.</p>
${BACK_LINK}`,
      503
    );
  }
  // Same-origin check: stops only a start link handed to a victim; the
  // binding cookie below is the real anti-phishing defence (spec §5.2 2b).
  if (!fromApp(request)) {
    return htmlPage(
      "MuniTrakr",
      `<h1 class="bad">${escapeHtml(START_FROM_APP)}</h1>
${BACK_LINK}`,
      403
    );
  }
  const q = new URL(request.url).searchParams;
  const state = q.get("state");
  const challenge = q.get("challenge");
  if (!validState(state) || !validChallenge(challenge)) {
    return text("Bad request", 400);
  }
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: env.DRIVE_REDIRECT_URI,
    response_type: "code",
    scope: SCOPES,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  return new Response(null, {
    status: 302,
    headers: {
      Location: GOOGLE_AUTH_URL + "?" + params.toString(),
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Set-Cookie": await bindCookie(state, env.GOOGLE_CLIENT_SECRET),
    },
  });
}
