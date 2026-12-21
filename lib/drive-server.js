/* Shared server code for the Google Drive backup Pages Functions
   (functions/api/drive/*.js). Lives outside functions/ so it is bundled into
   the handlers that import it but never becomes a route of its own.
   ESM, no dependencies. Never log tokens, codes or request bodies. */

export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
// drive.file ONLY: with a sign-in scope (openid/email) added Google shows a
// granular-consent checkbox that is easy to miss. The email comes from Drive.
export const SCOPES = DRIVE_SCOPE;
export const HANDOFF_TTL = 600; // seconds a one-time code waits in KV
export const MAX_BODY = 8192; // bytes accepted on POST

export const REASON_FAILED = "Google sign-in failed — try again";
export const REASON_CANCELLED = "You cancelled the Google sign-in";
export const REASON_NO_DRIVE = "Google didn't give MuniTrakr access to Drive. Tap Connect and allow access.";
export const REASON_NOT_LINKED = "Start connecting again from MuniTrakr on this phone";

const STATE_RE = /^[A-Za-z0-9_-]{22,128}$/;
const CHALLENGE_RE = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER_RE = /^[A-Za-z0-9\-._~]{43,128}$/;
// Google refresh tokens / auth codes: printable ASCII, no spaces.
const TOKEN_RE = /^[\x21-\x7e]{1,2048}$/;
const ERROR_CODE_RE = /^[a-z_]{1,64}$/;

export const validState = (s) => typeof s === "string" && STATE_RE.test(s);
export const validChallenge = (s) => typeof s === "string" && CHALLENGE_RE.test(s);
export const validVerifier = (s) => typeof s === "string" && VERIFIER_RE.test(s);
export const validToken = (s) => typeof s === "string" && TOKEN_RE.test(s);

export function isConfigured(env) {
  return !!(env && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET &&
    env.DRIVE_REDIRECT_URI && env.DRIVE_HANDOFF);
}

/* True when a navigation came from a page of this same origin (the app).
   Sec-Fetch-Site must be "same-origin" ("same-site" is not enough); only when
   a browser sends no Sec-Fetch-Site does a same-origin Referer stand in.
   Stops only the lazy phishing variant (a victim handed one of our start
   links built with the attacker's PKCE pair): Google's authorize URL can be
   built without /start at all. The binding cookie below is the real defence
   (spec §5.2 step 2b). */
export function fromApp(request) {
  const own = new URL(request.url).origin;
  const site = request.headers.get("Sec-Fetch-Site");
  if (site !== null) return site.trim().toLowerCase() === "same-origin";
  const referer = request.headers.get("Referer");
  if (!referer) return false;
  let ref;
  try { ref = new URL(referer); } catch (e) { return false; }
  return ref.origin === own && referer.toLowerCase().startsWith(own.toLowerCase() + "/");
}

/* ---- Binding cookie (spec §5.2 step 2b) ----
   /start sets BIND_COOKIE = "<state>.<base64url(HMAC-SHA256(GOOGLE_CLIENT_SECRET, state))>"
   on its 302; the callback is "bound" only when that cookie comes back with
   the same state and a valid HMAC, i.e. the sign-in finished in the browser
   that started it from the app. */
export const BIND_COOKIE = "__Host-mt_drive_bind";
const BIND_ATTRS = "Path=/; Secure; HttpOnly; SameSite=Lax";
const SIG_RE = /^[A-Za-z0-9_-]{43}$/; // 32 bytes, base64url without padding

function b64urlBytes(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function bytesFromB64url(s) {
  let b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4) b64 += "=";
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function hmacKey(secret, usage) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(String(secret)),
    { name: "HMAC", hash: "SHA-256" }, false, [usage]);
}

// The Set-Cookie value /start sends (10 minutes, like the KV handoff).
export async function bindCookie(state, secret) {
  const key = await hmacKey(secret, "sign");
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(state));
  return `${BIND_COOKIE}=${state}.${b64urlBytes(new Uint8Array(sig))}; ${BIND_ATTRS}; Max-Age=${HANDOFF_TTL}`;
}
// The Set-Cookie value that removes it (sent by every callback response).
export const clearBindCookie = () => `${BIND_COOKIE}=; ${BIND_ATTRS}; Max-Age=0`;

// One cookie's value from the Cookie header, or null.
function cookieValue(request, name) {
  const header = request.headers.get("Cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

/* True when the request carries a binding cookie for exactly `state` whose
   HMAC verifies (crypto.subtle.verify compares in constant time). */
export async function isBound(request, state, secret) {
  const v = cookieValue(request, BIND_COOKIE);
  if (!v || !validState(state)) return false;
  const dot = v.lastIndexOf(".");
  if (dot < 0) return false;
  const st = v.slice(0, dot);
  const sig = v.slice(dot + 1);
  if (st !== state || !SIG_RE.test(sig)) return false;
  try {
    const key = await hmacKey(secret, "verify");
    return await crypto.subtle.verify("HMAC", key, bytesFromB64url(sig), new TextEncoder().encode(state));
  } catch (e) {
    return false;
  }
}

/* Inside the home-screen app: show the Back button. Anywhere else (iOS
   in-app browser sheet, Safari): tell them to tap Done — a link there would
   open a separate, empty copy of the app. Default (no script) = elsewhere.
   Used by the callback's pages with backLinks(). */
export const STANDALONE_SCRIPT = `(function () {
  var standalone = window.navigator.standalone === true ||
    (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
  if (standalone) {
    document.getElementById("inApp").classList.remove("hidden");
    document.getElementById("elsewhere").classList.add("hidden");
  }
})();`;
export const backLinks = () =>
  `<div id="inApp" class="hidden"><a class="btn" href="/">Back to MuniTrakr</a></div>
<div id="elsewhere"><p>Tap <b>Done</b> (top left) to return to MuniTrakr.</p></div>`;

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

export function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export function text(msg, status) {
  return new Response(msg, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

/* A small self-contained HTML page in the app's dark look. `bodyHtml` must
   already be escaped; `script` is a fixed inline script (never user text);
   `setCookie` an optional Set-Cookie header value. */
export function htmlPage(title, bodyHtml, status = 200, script = "", setCookie = "") {
  const doc = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0b0d12">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(title)}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%;background:#0b0d12}
body{color:#eef1f6;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;
  -webkit-font-smoothing:antialiased;display:flex;align-items:center;justify-content:center;
  padding:24px calc(20px + env(safe-area-inset-right,0px)) 24px calc(20px + env(safe-area-inset-left,0px))}
.card{width:100%;max-width:420px;background:#161a24;border:1px solid #262c3a;border-radius:18px;
  padding:26px 22px;text-align:center}
h1{font-size:20px;font-weight:700;line-height:1.35}
h1.ok{color:#3ddc97}
h1.bad{color:#ff6b81}
p{color:#8b93a7;font-size:15px;line-height:1.5;margin-top:12px}
p b{color:#eef1f6}
p.bind{font-size:13px;margin-top:8px}
.btn{display:inline-block;margin-top:20px;padding:13px 22px;border-radius:14px;background:#7c5cff;
  color:#fff;font-weight:600;font-size:16px;text-decoration:none}
.hidden{display:none}
</style>
</head>
<body>
<main class="card">
${bodyHtml}
</main>${script ? `\n<script>\n${script}\n</script>` : ""}
</body>
</html>
`;
  const headers = new Headers({
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy":
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; " +
      "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  });
  if (setCookie) headers.append("Set-Cookie", setCookie);
  return new Response(doc, { status, headers });
}

/* Guards every POST: same origin (when an Origin header is sent), JSON
   content type, body at most MAX_BODY bytes, a JSON object.
   Returns { body } or { response } (an error response to send as is). */
export async function readJsonBody(request) {
  const origin = request.headers.get("Origin");
  if (origin !== null && origin !== new URL(request.url).origin) {
    return { response: json({ status: "error", message: "Forbidden" }, 403) };
  }
  const type = (request.headers.get("Content-Type") || "").toLowerCase();
  if (!type.startsWith("application/json")) {
    return { response: json({ status: "error", message: "Bad request" }, 400) };
  }
  const declared = Number(request.headers.get("Content-Length"));
  if (declared > MAX_BODY) {
    return { response: json({ status: "error", message: "Too large" }, 413) };
  }
  let bytes;
  try {
    bytes = await readCapped(request, MAX_BODY);
  } catch (e) {
    return { response: json({ status: "error", message: "Bad request" }, 400) };
  }
  if (bytes === null) {
    return { response: json({ status: "error", message: "Too large" }, 413) };
  }
  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch (e) {
    return { response: json({ status: "error", message: "Bad request" }, 400) };
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { response: json({ status: "error", message: "Bad request" }, 400) };
  }
  return { body };
}

// Reads the body, giving up (null) as soon as it passes `max` bytes.
async function readCapped(request, max) {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      try { await reader.cancel(); } catch (e) { /* ignore */ }
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out;
}

export const badRequest = () => json({ status: "error", message: "Bad request" }, 400);

/* POSTs a form to a Google endpoint. Returns { ok, status, data } where data
   is the parsed JSON (or {}); throws only on network failure or a 10 s timeout. */
export async function postForm(url, fields) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
    signal: AbortSignal.timeout(10000),
  });
  let data = {};
  try { data = await res.json(); } catch (e) { data = {}; }
  if (!data || typeof data !== "object") data = {};
  return { ok: res.ok, status: res.status, data };
}

/* The email claim from a Google id_token (payload decoded, not re-verified:
   it came straight from Google's token endpoint over TLS). "" when absent. */
export function emailFromIdToken(idToken) {
  if (typeof idToken !== "string") return "";
  const parts = idToken.split(".");
  if (parts.length < 2 || !parts[1]) return "";
  try {
    let b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    return payload && typeof payload.email === "string" ? payload.email : "";
  } catch (e) {
    return "";
  }
}

/* The account email via the Drive API (the access token carries drive.file
   only, so there is no id_token). "" on ANY failure: this must never fail a
   claim. The token goes only in the Authorization header, never in a URL or log. */
export async function emailFromDrive(accessToken) {
  try {
    const res = await fetch("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)", {
      headers: { Authorization: "Bearer " + accessToken },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return "";
    const data = await res.json();
    const e = data && data.user && data.user.emailAddress;
    return typeof e === "string" ? e : "";
  } catch (e) {
    return "";
  }
}

export const hasDriveScope = (scope) =>
  typeof scope === "string" && scope.split(/\s+/).includes(DRIVE_SCOPE);

// Google's ?error= on the callback, reduced to a short known code for KV.
export const cleanErrorCode = (s) =>
  typeof s === "string" && ERROR_CODE_RE.test(s) ? s : "unknown";

export const reasonForError = (code) =>
  code === "access_denied" ? REASON_CANCELLED
    : code === "not_linked" ? REASON_NOT_LINKED : REASON_FAILED;
