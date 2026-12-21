/* Drive backup Pages Functions (functions/api/drive/*.js, lib/drive-server.js).
   The handlers are ESM; Node 24 loads them through dynamic import() by syntax
   detection (the repo's package.json has no "type"). Fake env: in-memory KV
   and a fake global fetch that records calls. Tests run one after another
   because they swap globalThis.fetch. */
const { test, assert } = require("./_lib");
const path = require("path");
const fs = require("fs");
const { pathToFileURL } = require("url");

const ROOT = path.join(__dirname, "..");
const ORIGIN = "https://app.test";

// Node warns once that the typeless package.json made it reparse the handler
// files as ESM; that is expected here (Cloudflare bundles them as ESM).
function quietImport(rel) {
  const orig = process.emitWarning;
  process.emitWarning = function (w, ...rest) {
    const opt = rest[0];
    const code = opt && typeof opt === "object" ? opt.code : rest[1];
    if (code === "MODULE_TYPELESS_PACKAGE_JSON") return;
    return orig.call(process, w, ...rest);
  };
  return import(pathToFileURL(path.join(ROOT, rel)).href).finally(() => {
    process.emitWarning = orig;
  });
}

let modsP = null;
function mods() {
  if (!modsP) {
    modsP = (async () => ({
      lib: await quietImport("lib/drive-server.js"),
      config: await quietImport("functions/api/drive/config.js"),
      start: await quietImport("functions/api/drive/start.js"),
      callback: await quietImport("functions/api/drive/callback.js"),
      claim: await quietImport("functions/api/drive/claim.js"),
      token: await quietImport("functions/api/drive/token.js"),
      revoke: await quietImport("functions/api/drive/revoke.js"),
    }))();
  }
  return modsP;
}

// ---- fakes -----------------------------------------------------------------

function fakeKV() {
  const data = new Map();
  const kv = {
    puts: [],
    deletes: [],
    now: () => Date.now(),
    async get(key) {
      const e = data.get(key);
      if (!e) return null;
      if (e.expiresAt && kv.now() >= e.expiresAt) { data.delete(key); return null; }
      return e.value;
    },
    async put(key, value, opts) {
      kv.puts.push({ key, value, opts });
      const ttl = opts && opts.expirationTtl;
      data.set(key, { value: String(value), expiresAt: ttl ? kv.now() + ttl * 1000 : 0 });
    },
    async delete(key) { kv.deletes.push(key); data.delete(key); },
    has: (key) => data.has(key),
    raw: (key) => (data.get(key) || {}).value,
  };
  return kv;
}

function fakeEnv(over = {}) {
  return Object.assign({
    GOOGLE_CLIENT_ID: "cid-123.apps.googleusercontent.com",
    GOOGLE_CLIENT_SECRET: "sec-XYZ",
    DRIVE_REDIRECT_URI: "https://app.test/api/drive/callback",
    DRIVE_HANDOFF: fakeKV(),
  }, over);
}

// Replaces global fetch; `reply(call)` returns { status, body } or throws.
function fakeFetch(reply) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const call = {
      url: String(url),
      method: init.method || "GET",
      headers: init.headers || {},
      body: typeof init.body === "string" ? init.body : "",
      signal: init.signal || null,
    };
    call.form = new URLSearchParams(call.body);
    calls.push(call);
    const r = await reply(call);
    return new Response(typeof r.body === "string" ? r.body : JSON.stringify(r.body || {}), {
      status: r.status || 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  return calls;
}

function get(p, headers = {}) {
  return new Request(ORIGIN + p, { headers });
}

// A navigation from the app itself (what a browser sends for location.href).
function startReq(p, headers = { "Sec-Fetch-Site": "same-origin", Referer: ORIGIN + "/" }) {
  return get(p, headers);
}

function post(p, body, headers = {}) {
  return new Request(ORIGIN + p, {
    method: "POST",
    headers: Object.assign({ "Content-Type": "application/json", Origin: ORIGIN }, headers),
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function b64url(s) {
  return Buffer.from(s, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function idToken(payload) {
  return b64url(JSON.stringify({ alg: "RS256" })) + "." + b64url(JSON.stringify(payload)) + ".sig";
}

const STATE = "AbCdEfGhIjKlMnOpQrStUv_-12"; // 26 chars
const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"; // 43
const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk.~"; // 45

// Serialise tests (shared global fetch) and fail any test that logs.
const origFetch = globalThis.fetch;
let chain = Promise.resolve();
function stest(name, fn) {
  const run = chain.then(async () => {
    const logged = [];
    const saved = {};
    for (const k of ["log", "info", "warn", "error", "debug"]) {
      saved[k] = console[k];
      console[k] = (...a) => logged.push(a.join(" "));
    }
    try {
      await fn(await mods());
    } finally {
      for (const k of Object.keys(saved)) console[k] = saved[k];
      globalThis.fetch = origFetch;
    }
    assert.deepEqual(logged, [], "handlers must not log");
  });
  chain = run.catch(() => {});
  test(name, () => run);
}

const isNoStore = (res) => assert.equal(res.headers.get("Cache-Control"), "no-store");
// The HTML pages keep their strict headers.
function pageHeaders(res) {
  isNoStore(res);
  assert.equal(res.headers.get("Referrer-Policy"), "no-referrer");
  assert.match(res.headers.get("Content-Security-Policy"), /^default-src 'none'; /);
}

// ---- config ----------------------------------------------------------------

stest("config: configured + public when everything is set", async (m) => {
  const res = await m.config.onRequestGet({ request: get("/api/drive/config"), env: fakeEnv({ DRIVE_BACKUP_PUBLIC: "on" }) });
  assert.equal(res.status, 200);
  isNoStore(res);
  assert.deepEqual(await res.json(), { configured: true, public: true, binding: false });
});

stest("config: binding reflects DRIVE_REQUIRE_BINDING === \"on\" exactly", async (m) => {
  const on = await m.config.onRequestGet({ request: get("/api/drive/config"), env: fakeEnv({ DRIVE_REQUIRE_BINDING: "on" }) });
  assert.deepEqual(await on.json(), { configured: true, public: false, binding: true });
  const caps = await m.config.onRequestGet({ request: get("/api/drive/config"), env: fakeEnv({ DRIVE_REQUIRE_BINDING: "ON" }) });
  assert.equal((await caps.json()).binding, false);
});

stest("config: not configured / not public when values are missing", async (m) => {
  for (const missing of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "DRIVE_REDIRECT_URI", "DRIVE_HANDOFF"]) {
    const res = await m.config.onRequestGet({ request: get("/api/drive/config"), env: fakeEnv({ [missing]: undefined }) });
    assert.deepEqual(await res.json(), { configured: false, public: false, binding: false }, missing);
  }
  const off = await m.config.onRequestGet({ request: get("/api/drive/config"), env: fakeEnv({ DRIVE_BACKUP_PUBLIC: "On" }) });
  assert.deepEqual(await off.json(), { configured: true, public: false, binding: false });
  const empty = await m.config.onRequestGet({ request: get("/api/drive/config"), env: {} });
  assert.deepEqual(await empty.json(), { configured: false, public: false, binding: false });
});

// ---- start -----------------------------------------------------------------

stest("start: 302 to Google with every PKCE / offline parameter", async (m) => {
  const env = fakeEnv();
  const res = await m.start.onRequestGet({ request: startReq(`/api/drive/start?state=${STATE}&challenge=${CHALLENGE}`), env });
  assert.equal(res.status, 302);
  isNoStore(res);
  const loc = new URL(res.headers.get("Location"));
  assert.equal(loc.origin + loc.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  const q = loc.searchParams;
  assert.equal(q.get("client_id"), env.GOOGLE_CLIENT_ID);
  assert.equal(q.get("redirect_uri"), env.DRIVE_REDIRECT_URI);
  assert.equal(q.get("response_type"), "code");
  assert.equal(q.get("scope"), "https://www.googleapis.com/auth/drive.file");
  assert.equal(q.get("access_type"), "offline");
  assert.equal(q.get("prompt"), "consent");
  assert.equal(q.get("include_granted_scopes"), "true");
  assert.equal(q.get("state"), STATE);
  assert.equal(q.get("code_challenge"), CHALLENGE);
  assert.equal(q.get("code_challenge_method"), "S256");
  assert.ok(!res.headers.get("Location").includes(" "), "URL-encoded");
  assert.ok(!res.headers.get("Location").includes(env.GOOGLE_CLIENT_SECRET), "secret never in the URL");
});

stest("start: bad state / challenge → 400 plain text", async (m) => {
  const bad = [
    "",
    `?challenge=${CHALLENGE}`,
    `?state=${STATE}`,
    `?state=short&challenge=${CHALLENGE}`,
    `?state=${STATE}%3Cx&challenge=${CHALLENGE}`,
    `?state=${"a".repeat(129)}&challenge=${CHALLENGE}`,
    `?state=${STATE}&challenge=${CHALLENGE.slice(1)}`,
    `?state=${STATE}&challenge=${CHALLENGE}x`,
    `?state=${STATE}&challenge=${CHALLENGE.slice(1)}.`,
  ];
  for (const qs of bad) {
    const res = await m.start.onRequestGet({ request: startReq("/api/drive/start" + qs), env: fakeEnv() });
    assert.equal(res.status, 400, qs);
    assert.match(res.headers.get("Content-Type"), /^text\/plain/);
    assert.equal(res.headers.get("Location"), null);
  }
});

stest("start: unconfigured → 503 page with a link back to the app", async (m) => {
  const res = await m.start.onRequestGet({
    request: startReq(`/api/drive/start?state=${STATE}&challenge=${CHALLENGE}`),
    env: fakeEnv({ GOOGLE_CLIENT_SECRET: "" }),
  });
  assert.equal(res.status, 503);
  assert.match(res.headers.get("Content-Type"), /^text\/html/);
  assert.equal(res.headers.get("Set-Cookie"), null);
  pageHeaders(res);
  const html = await res.text();
  assert.match(html, /isn't set up on this site yet/);
  assert.match(html, /<a class="btn" href="\/">Back to MuniTrakr<\/a>/);
  assertSelfContained(html);
});

stest("start: only navigations from the app itself are accepted (anti-phishing)", async (m) => {
  const URL_OK = `/api/drive/start?state=${STATE}&challenge=${CHALLENGE}`;
  const cases = [
    [{ "Sec-Fetch-Site": "same-origin" }, 302, "same-origin header"],
    [{ "Sec-Fetch-Site": "Same-Origin " }, 302, "same-origin, case/space-insensitive"],
    [{ "Sec-Fetch-Site": "none" }, 403, "none (typed / pasted link)"],
    [{ "Sec-Fetch-Site": "cross-site" }, 403, "cross-site"],
    [{ "Sec-Fetch-Site": "same-site" }, 403, "same-site"],
    [{ "Sec-Fetch-Site": "cross-site", Referer: ORIGIN + "/" }, 403, "header wins over Referer"],
    [{ Referer: ORIGIN + "/" }, 302, "no header + same-origin Referer"],
    [{ Referer: ORIGIN + "/index.html?x=1" }, 302, "no header + same-origin Referer with path"],
    [{ Referer: "https://evil.test/" }, 403, "no header + other-origin Referer"],
    [{ Referer: ORIGIN + ".evil.test/" }, 403, "no header + look-alike host"],
    [{ Referer: ORIGIN }, 403, "no header + Referer without trailing /"],
    [{ Referer: "http://app.test/" }, 403, "no header + other scheme"],
    [{ Referer: "not a url" }, 403, "no header + junk Referer"],
    [{}, 403, "both absent"],
  ];
  for (const [headers, status, label] of cases) {
    const res = await m.start.onRequestGet({ request: startReq(URL_OK, headers), env: fakeEnv() });
    assert.equal(res.status, status, label);
    isNoStore(res);
    if (status === 403) {
      assert.equal(res.headers.get("Location"), null, label);
      assert.match(res.headers.get("Content-Type"), /^text\/html/);
      assert.equal(res.headers.get("Set-Cookie"), null, label);
      pageHeaders(res);
      const html = await res.text();
      assert.match(html, /Start connecting from MuniTrakr → Settings → Backup &amp; Restore\./);
      assert.match(html, /<a class="btn" href="\/">Back to MuniTrakr<\/a>/);
    } else {
      assert.match(res.headers.get("Location"), /^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
    }
  }
  // Order: config (503) before the origin check; origin check (403) before params (400).
  const r503 = await m.start.onRequestGet({ request: startReq(URL_OK, {}), env: fakeEnv({ DRIVE_HANDOFF: undefined }) });
  assert.equal(r503.status, 503);
  const r403 = await m.start.onRequestGet({ request: startReq("/api/drive/start?state=bad", {}), env: fakeEnv() });
  assert.equal(r403.status, 403);
});

// ---- callback --------------------------------------------------------------

function assertSelfContained(html) {
  assert.ok(!/\b(src|href)\s*=\s*["']?(https?:)?\/\//i.test(html), "no external resources");
  assert.ok(!/<link\b/i.test(html), "no <link>");
  assert.ok(!/@import|url\(/i.test(html), "no CSS imports / urls");
}

stest("callback: stores { code } for 600 s and returns the connected page", async (m) => {
  const env = fakeEnv();
  const res = await m.callback.onRequestGet({ request: get(`/api/drive/callback?state=${STATE}&code=4%2F0AbC-def_123`), env });
  assert.equal(res.status, 200);
  isNoStore(res);
  assert.equal(res.headers.get("Referrer-Policy"), "no-referrer");
  const kv = env.DRIVE_HANDOFF;
  assert.equal(kv.puts.length, 1);
  assert.equal(kv.puts[0].key, STATE);
  assert.deepEqual(kv.puts[0].opts, { expirationTtl: 600 });
  assert.deepEqual(JSON.parse(kv.puts[0].value), { code: "4/0AbC-def_123" });
  const html = await res.text();
  assert.match(html, /✓ Google Drive connected/);
  assert.match(html, /<a class="btn" href="\/">Back to MuniTrakr<\/a>/);
  assert.match(html, /Tap <b>Done<\/b> \(top left\) to return to MuniTrakr/);
  assert.match(html, /navigator\.standalone === true/);
  assert.match(html, /display-mode: standalone/);
  assert.ok(!html.includes("0AbC-def_123"), "code not echoed into the page");
  assertSelfContained(html);
});

stest("callback: stores { error } and shows Not connected; unknown errors are not reflected", async (m) => {
  const env = fakeEnv();
  const res = await m.callback.onRequestGet({ request: get(`/api/drive/callback?state=${STATE}&error=access_denied`), env });
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(env.DRIVE_HANDOFF.raw(STATE)), { error: "access_denied" });
  assert.deepEqual(env.DRIVE_HANDOFF.puts[0].opts, { expirationTtl: 600 });
  assert.match(await res.text(), /Not connected: You cancelled the Google sign-in/);

  const env2 = fakeEnv();
  const evil = encodeURIComponent("<script>alert(1)</script>");
  const res2 = await m.callback.onRequestGet({ request: get(`/api/drive/callback?state=${STATE}&error=${evil}`), env: env2 });
  assert.deepEqual(JSON.parse(env2.DRIVE_HANDOFF.raw(STATE)), { error: "unknown" });
  const html2 = await res2.text();
  assert.ok(!html2.includes("alert(1)"));
  assert.match(html2, /Not connected: Google sign-in failed — try again/);
});

stest("callback: missing / bad state or no code+error → error page, nothing stored", async (m) => {
  for (const qs of [
    "?code=abc",
    "?state=short&code=abc",
    `?state=${STATE}%22%3E%3Cb%3E&code=abc`,
    `?state=${STATE}`,
    `?state=${STATE}&code=has%20space`,
  ]) {
    const env = fakeEnv();
    const res = await m.callback.onRequestGet({ request: get("/api/drive/callback" + qs), env });
    assert.equal(res.status, 400, qs);
    assert.match(res.headers.get("Content-Type"), /^text\/html/);
    const html = await res.text();
    assert.match(html, /Not connected/);
    assert.ok(!html.includes("<b>\">"));
    assert.equal(env.DRIVE_HANDOFF.puts.length, 0, qs);
    assertBackLinks(html, qs);
    pageHeaders(res);
    assertClearsCookie(res, qs);
  }
});

stest("callback: unconfigured → 503 page; KV failure → 500 page", async (m) => {
  const res = await m.callback.onRequestGet({ request: get(`/api/drive/callback?state=${STATE}&code=abc`), env: fakeEnv({ DRIVE_HANDOFF: undefined }) });
  assert.equal(res.status, 503);
  const env = fakeEnv();
  env.DRIVE_HANDOFF.put = async () => { throw new Error("kv down"); };
  const res2 = await m.callback.onRequestGet({ request: get(`/api/drive/callback?state=${STATE}&code=abc`), env });
  assert.equal(res2.status, 500);
  for (const r of [res, res2]) {
    pageHeaders(r);
    assertClearsCookie(r, String(r.status));
    assertBackLinks(await r.text(), String(r.status));
  }
});

// ---- binding cookie (spec §5.2 step 2b) -----------------------------------

const BIND = "__Host-mt_drive_bind";
function hmac(secret, msg) {
  return require("crypto").createHmac("sha256", secret).update(msg).digest("base64")
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
// Inside the home-screen app a Back link; elsewhere "tap Done" (script decides).
function assertBackLinks(html, label) {
  assert.match(html, /<div id="inApp" class="hidden"><a class="btn" href="\/">Back to MuniTrakr<\/a><\/div>/, label);
  assert.match(html, /<div id="elsewhere"><p>Tap <b>Done<\/b> \(top left\) to return to MuniTrakr\.<\/p><\/div>/, label);
  assert.match(html, /navigator\.standalone === true/, label);
  assert.match(html, /display-mode: standalone/, label);
}
function assertClearsCookie(res, label) {
  assert.deepEqual(res.headers.getSetCookie(), [BIND + "=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0"], label);
}
// What /start set, as the browser would send it back.
async function startCookie(m, env, state = STATE) {
  const res = await m.start.onRequestGet({ request: startReq(`/api/drive/start?state=${state}&challenge=${CHALLENGE}`), env });
  assert.equal(res.status, 302);
  const sc = res.headers.getSetCookie();
  assert.equal(sc.length, 1);
  return sc[0].split(";")[0]; // "name=value"
}
const cbReq = (qs, cookie) => get("/api/drive/callback" + qs, cookie ? { Cookie: cookie } : {});

stest("start: 302 sets the binding cookie <state>.<HMAC(secret, state)> with every attribute", async (m) => {
  const env = fakeEnv();
  const res = await m.start.onRequestGet({ request: startReq(`/api/drive/start?state=${STATE}&challenge=${CHALLENGE}`), env });
  assert.equal(res.status, 302);
  const sc = res.headers.getSetCookie();
  assert.deepEqual(sc, [`${BIND}=${STATE}.${hmac("sec-XYZ", STATE)}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600`]);
  assert.ok(!sc[0].includes("sec-XYZ"), "secret not in the cookie");
  assert.ok(!/Domain=/i.test(sc[0]), "__Host- cookies have no Domain");
  // a different state → a different signature
  const env2 = fakeEnv();
  const other = STATE.slice(0, -1) + "X";
  const c2 = await startCookie(m, env2, other);
  assert.equal(c2, `${BIND}=${other}.${hmac("sec-XYZ", other)}`);
});

stest("callback: bound (cookie from /start, same state, HMAC ok) → code stored, \"Linked to this phone ✓\", cookie cleared", async (m) => {
  for (const req of ["off", "on", undefined]) {
    const env = fakeEnv({ DRIVE_REQUIRE_BINDING: req });
    const cookie = await startCookie(m, env);
    const res = await m.callback.onRequestGet({ request: cbReq(`?state=${STATE}&code=4%2Fgood`, "other=1; " + cookie + "; x=y"), env });
    assert.equal(res.status, 200, String(req));
    assert.deepEqual(JSON.parse(env.DRIVE_HANDOFF.raw(STATE)), { code: "4/good" }, String(req));
    const html = await res.text();
    assert.match(html, /✓ Google Drive connected/);
    assert.match(html, /<p class="bind">Linked to this phone ✓<\/p>/);
    assert.ok(!html.includes("Not linked"));
    assertBackLinks(html, String(req));
    assertClearsCookie(res, String(req));
    pageHeaders(res);
  }
});

function unboundCookies(m) {
  const sig = hmac("sec-XYZ", STATE);
  const otherState = STATE.slice(0, -1) + "X";
  const flip = (c) => (c === "A" ? "B" : "A");
  return [
    ["no cookie", null],
    ["other cookies only", "a=1; b=2"],
    ["wrong state", `${BIND}=${otherState}.${hmac("sec-XYZ", otherState)}`],
    ["bad HMAC (tampered)", `${BIND}=${STATE}.${flip(sig[0]) + sig.slice(1)}`],
    ["bad HMAC (other secret)", `${BIND}=${STATE}.${hmac("not-the-secret", STATE)}`],
    ["signature too short", `${BIND}=${STATE}.${sig.slice(1)}`],
    ["junk signature", `${BIND}=${STATE}.${"%".repeat(43)}`],
    ["no dot", `${BIND}=${STATE}${sig}`],
    ["empty", `${BIND}=`],
    ["state only", `${BIND}=${STATE}.`],
  ];
}

stest("callback: unbound (no cookie / wrong state / bad HMAC), binding not required → code stored anyway, \"Not linked to this phone ✗\"", async (m) => {
  for (const req of [undefined, "off", "On"]) {
    for (const [label, cookie] of unboundCookies(m)) {
      const env = fakeEnv({ DRIVE_REQUIRE_BINDING: req });
      const res = await m.callback.onRequestGet({ request: cbReq(`?state=${STATE}&code=4%2Fc`, cookie), env });
      assert.equal(res.status, 200, label);
      assert.deepEqual(JSON.parse(env.DRIVE_HANDOFF.raw(STATE)), { code: "4/c" }, label);
      const html = await res.text();
      assert.match(html, /✓ Google Drive connected/, label);
      assert.match(html, /<p class="bind">Not linked to this phone ✗<\/p>/, label);
      assert.ok(!html.includes("Linked to this phone ✓"), label);
      assertClearsCookie(res, label);
    }
  }
});

stest("callback: unbound + DRIVE_REQUIRE_BINDING on → { error: \"not_linked\" } stored (not the code); claim denied with the restart reason", async (m) => {
  for (const [label, cookie] of unboundCookies(m)) {
    const env = fakeEnv({ DRIVE_REQUIRE_BINDING: "on" });
    const res = await m.callback.onRequestGet({ request: cbReq(`?state=${STATE}&code=4%2FSECRETCODE`, cookie), env });
    assert.equal(res.status, 200, label);
    const raw = env.DRIVE_HANDOFF.raw(STATE);
    assert.deepEqual(JSON.parse(raw), { error: "not_linked" }, label);
    assert.ok(!raw.includes("SECRETCODE"), label);
    assert.deepEqual(env.DRIVE_HANDOFF.puts[0].opts, { expirationTtl: 600 });
    const html = await res.text();
    assert.match(html, /<h1 class="bad">Not connected: Start connecting again from MuniTrakr on this phone<\/h1>/, label);
    assert.match(html, /<p class="bind">Not linked to this phone ✗<\/p>/, label);
    assert.ok(!html.includes("Google Drive connected"), label);
    assert.ok(!html.includes("SECRETCODE"), label);
    assertBackLinks(html, label);
    assertClearsCookie(res, label);

    const calls = fakeFetch(() => { throw new Error("should not be called"); });
    const cl = await m.claim.onRequestPost({ request: post("/api/drive/claim", { connectId: STATE, verifier: VERIFIER }), env });
    assert.deepEqual(await cl.json(), { status: "denied", reason: "Start connecting again from MuniTrakr on this phone" }, label);
    assert.equal(calls.length, 0, label);
    assert.equal(env.DRIVE_HANDOFF.has(STATE), false, label);
  }
});

stest("callback: a cancelled sign-in keeps its own error whether bound or not", async (m) => {
  const env = fakeEnv({ DRIVE_REQUIRE_BINDING: "on" });
  const res = await m.callback.onRequestGet({ request: cbReq(`?state=${STATE}&error=access_denied`, null), env });
  assert.deepEqual(JSON.parse(env.DRIVE_HANDOFF.raw(STATE)), { error: "access_denied" });
  const html = await res.text();
  assert.match(html, /Not connected: You cancelled the Google sign-in/);
  assert.match(html, /Not linked to this phone ✗/);

  const env2 = fakeEnv({ DRIVE_REQUIRE_BINDING: "on" });
  const cookie = await startCookie(m, env2);
  const res2 = await m.callback.onRequestGet({ request: cbReq(`?state=${STATE}&error=access_denied`, cookie), env: env2 });
  assert.deepEqual(JSON.parse(env2.DRIVE_HANDOFF.raw(STATE)), { error: "access_denied" });
  assert.match(await res2.text(), /Linked to this phone ✓/);
});

// ---- claim -----------------------------------------------------------------

async function parkCode(env, entry) {
  await env.DRIVE_HANDOFF.put(STATE, JSON.stringify(entry), { expirationTtl: 600 });
}

stest("claim: ok — exchanges code + verifier, returns tokens + email, deletes the KV entry", async (m) => {
  const env = fakeEnv();
  await parkCode(env, { code: "4/code-1" });
  const calls = fakeFetch(() => ({
    status: 200,
    body: {
      access_token: "ya29.access",
      refresh_token: "1//refresh",
      expires_in: 3599,
      scope: "https://www.googleapis.com/auth/drive.file",
      id_token: idToken({ email: "bill.ü@gmail.com", sub: "1" }),
    },
  }));
  const res = await m.claim.onRequestPost({ request: post("/api/drive/claim", { connectId: STATE, verifier: VERIFIER }), env });
  assert.equal(res.status, 200);
  isNoStore(res);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
  assert.deepEqual(await res.json(), {
    status: "ok", refreshToken: "1//refresh", accessToken: "ya29.access", expiresIn: 3599, email: "bill.ü@gmail.com",
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://oauth2.googleapis.com/token");
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].headers["Content-Type"], "application/x-www-form-urlencoded");
  const f = calls[0].form;
  assert.equal(f.get("grant_type"), "authorization_code");
  assert.equal(f.get("code"), "4/code-1");
  assert.equal(f.get("code_verifier"), VERIFIER);
  assert.equal(f.get("client_id"), env.GOOGLE_CLIENT_ID);
  assert.equal(f.get("client_secret"), env.GOOGLE_CLIENT_SECRET);
  assert.equal(f.get("redirect_uri"), env.DRIVE_REDIRECT_URI);
  assert.equal(env.DRIVE_HANDOFF.has(STATE), false);
  assert.deepEqual(env.DRIVE_HANDOFF.deletes, [STATE]);

  // A second claim with the same id finds nothing (one-time).
  const again = await m.claim.onRequestPost({ request: post("/api/drive/claim", { connectId: STATE, verifier: VERIFIER }), env });
  assert.deepEqual(await again.json(), { status: "waiting" });
  assert.equal(calls.length, 1);
});

stest("claim: no id_token → email from the Drive about call (Bearer header, no token in the URL)", async (m) => {
  const env = fakeEnv();
  await parkCode(env, { code: "c" });
  const calls = fakeFetch((c) => c.url.startsWith("https://oauth2.googleapis.com/token")
    ? { body: { access_token: "ya29.acc", refresh_token: "1//r", expires_in: 3599, scope: "https://www.googleapis.com/auth/drive.file" } }
    : { body: { user: { emailAddress: "bill@gmail.com" } } });
  const res = await m.claim.onRequestPost({ request: post("/api/drive/claim", { connectId: STATE, verifier: VERIFIER }), env });
  assert.deepEqual(await res.json(), {
    status: "ok", refreshToken: "1//r", accessToken: "ya29.acc", expiresIn: 3599, email: "bill@gmail.com",
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)");
  assert.equal(calls[1].method, "GET");
  assert.equal(calls[1].headers.Authorization, "Bearer ya29.acc");
});

stest("claim: the Drive about call failing (non-200, bad JSON, no field, network) still claims ok with email \"\"", async (m) => {
  for (const about of [
    () => ({ status: 403, body: { error: "x" } }),
    () => ({ body: "not json" }),
    () => ({ body: { user: {} } }),
    () => ({ body: { user: { emailAddress: 5 } } }),
    () => { throw new Error("network"); },
  ]) {
    const env = fakeEnv();
    await parkCode(env, { code: "c" });
    fakeFetch((c) => c.url.startsWith("https://oauth2.googleapis.com/token")
      ? { body: { access_token: "a", refresh_token: "r", expires_in: 3600, scope: "https://www.googleapis.com/auth/drive.file" } }
      : about());
    const res = await m.claim.onRequestPost({ request: post("/api/drive/claim", { connectId: STATE, verifier: VERIFIER }), env });
    assert.deepEqual(await res.json(), { status: "ok", refreshToken: "r", accessToken: "a", expiresIn: 3600, email: "" });
  }
});

stest("claim: waiting when nothing is parked (or it expired), no Google call", async (m) => {
  const env = fakeEnv();
  const calls = fakeFetch(() => { throw new Error("should not be called"); });
  const res = await m.claim.onRequestPost({ request: post("/api/drive/claim", { connectId: STATE, verifier: VERIFIER }), env });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: "waiting" });

  const kv = env.DRIVE_HANDOFF;
  await parkCode(env, { code: "old" });
  const t0 = Date.now();
  kv.now = () => t0 + 601 * 1000;
  const res2 = await m.claim.onRequestPost({ request: post("/api/drive/claim", { connectId: STATE, verifier: VERIFIER }), env });
  assert.deepEqual(await res2.json(), { status: "waiting" });
  assert.equal(calls.length, 0);
});

stest("claim: denied when the sign-in was cancelled; entry deleted", async (m) => {
  const env = fakeEnv();
  await parkCode(env, { error: "access_denied" });
  const calls = fakeFetch(() => { throw new Error("should not be called"); });
  const res = await m.claim.onRequestPost({ request: post("/api/drive/claim", { connectId: STATE, verifier: VERIFIER }), env });
  assert.deepEqual(await res.json(), { status: "denied", reason: "You cancelled the Google sign-in" });
  assert.equal(env.DRIVE_HANDOFF.has(STATE), false);
  assert.equal(calls.length, 0);

  const env2 = fakeEnv();
  await parkCode(env2, { error: "unknown" });
  const res2 = await m.claim.onRequestPost({ request: post("/api/drive/claim", { connectId: STATE, verifier: VERIFIER }), env: env2 });
  assert.deepEqual(await res2.json(), { status: "denied", reason: "Google sign-in failed — try again" });
});

stest("claim: denied when drive.file was not granted (or refresh token missing)", async (m) => {
  const env = fakeEnv();
  await parkCode(env, { code: "c" });
  fakeFetch(() => ({ body: { access_token: "a", refresh_token: "r", expires_in: 3600, scope: "https://www.googleapis.com/auth/drive.filex" } }));
  const res = await m.claim.onRequestPost({ request: post("/api/drive/claim", { connectId: STATE, verifier: VERIFIER }), env });
  assert.deepEqual(await res.json(), { status: "denied", reason: "Google didn't give MuniTrakr access to Drive. Tap Connect and allow access." });
  assert.equal(env.DRIVE_HANDOFF.has(STATE), false);

  const env2 = fakeEnv();
  await parkCode(env2, { code: "c" });
  fakeFetch(() => ({ body: { access_token: "a", expires_in: 3600, scope: "https://www.googleapis.com/auth/drive.file" } }));
  const res2 = await m.claim.onRequestPost({ request: post("/api/drive/claim", { connectId: STATE, verifier: VERIFIER }), env: env2 });
  assert.deepEqual(await res2.json(), { status: "denied", reason: "Google sign-in failed — try again" });
});

stest("claim: no drive scope → the tokens are revoked (best effort) before answering denied", async (m) => {
  const env = fakeEnv();
  await parkCode(env, { code: "c" });
  const calls = fakeFetch((c) => c.url.includes("/revoke")
    ? { status: 200, body: {} }
    : { body: { access_token: "a", refresh_token: "1//rt", expires_in: 3600, scope: "email" } });
  const res = await m.claim.onRequestPost({ request: post("/api/drive/claim", { connectId: STATE, verifier: VERIFIER }), env });
  assert.deepEqual(await res.json(), { status: "denied", reason: "Google didn't give MuniTrakr access to Drive. Tap Connect and allow access." });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, "https://oauth2.googleapis.com/revoke");
  assert.equal(calls[1].form.get("token"), "1//rt");

  // A failing revoke (network error) changes nothing for the caller.
  const env2 = fakeEnv();
  await parkCode(env2, { code: "c" });
  fakeFetch((c) => { if (c.url.includes("/revoke")) throw new TypeError("down"); return { body: { access_token: "a", refresh_token: "r", scope: "email" } }; });
  const res2 = await m.claim.onRequestPost({ request: post("/api/drive/claim", { connectId: STATE, verifier: VERIFIER }), env: env2 });
  assert.deepEqual(await res2.json(), { status: "denied", reason: "Google didn't give MuniTrakr access to Drive. Tap Connect and allow access." });
});

stest("postForm: every Google call carries a 10 s abort signal", async (m) => {
  const env = fakeEnv();
  await parkCode(env, { code: "c" });
  const calls = fakeFetch(() => ({ body: { access_token: "a", refresh_token: "r", scope: "https://www.googleapis.com/auth/drive.file", id_token: idToken({ email: "x@y.z" }) } }));
  await m.claim.onRequestPost({ request: post("/api/drive/claim", { connectId: STATE, verifier: VERIFIER }), env });
  assert.ok(calls[0].signal && typeof calls[0].signal.aborted === "boolean");
  // A timeout rejects like a network failure → generic denied.
  const env2 = fakeEnv();
  await parkCode(env2, { code: "c" });
  fakeFetch(() => { const e = new Error("timed out"); e.name = "TimeoutError"; throw e; });
  const res = await m.claim.onRequestPost({ request: post("/api/drive/claim", { connectId: STATE, verifier: VERIFIER }), env: env2 });
  assert.deepEqual(await res.json(), { status: "denied", reason: "Google sign-in failed — try again" });
});

stest("claim: Google token error / network failure → generic denied, Google text not echoed", async (m) => {
  const env = fakeEnv();
  await parkCode(env, { code: "c" });
  fakeFetch(() => ({ status: 400, body: { error: "invalid_grant", error_description: "Bad <b>verifier</b> SECRETDETAIL" } }));
  const res = await m.claim.onRequestPost({ request: post("/api/drive/claim", { connectId: STATE, verifier: VERIFIER }), env });
  const txt = await res.text();
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(txt), { status: "denied", reason: "Google sign-in failed — try again" });
  assert.ok(!txt.includes("SECRETDETAIL") && !txt.includes("invalid_grant"));
  assert.equal(env.DRIVE_HANDOFF.has(STATE), false);

  const env2 = fakeEnv();
  await parkCode(env2, { code: "c" });
  fakeFetch(() => { throw new TypeError("network down"); });
  const res2 = await m.claim.onRequestPost({ request: post("/api/drive/claim", { connectId: STATE, verifier: VERIFIER }), env: env2 });
  assert.deepEqual(await res2.json(), { status: "denied", reason: "Google sign-in failed — try again" });

  const env3 = fakeEnv();
  await env3.DRIVE_HANDOFF.put(STATE, "not json", { expirationTtl: 600 });
  const res3 = await m.claim.onRequestPost({ request: post("/api/drive/claim", { connectId: STATE, verifier: VERIFIER }), env: env3 });
  assert.deepEqual(await res3.json(), { status: "expired" });
});

stest("claim: invalid ids / verifier → 400; email \"\" when the id_token is unusable", async (m) => {
  for (const body of [
    {},
    { connectId: STATE },
    { connectId: "short", verifier: VERIFIER },
    { connectId: STATE, verifier: "x".repeat(42) },
    { connectId: STATE, verifier: "x".repeat(129) },
    { connectId: STATE, verifier: "x".repeat(42) + "+" },
    { connectId: 5, verifier: VERIFIER },
  ]) {
    const res = await m.claim.onRequestPost({ request: post("/api/drive/claim", body), env: fakeEnv() });
    assert.equal(res.status, 400, JSON.stringify(body));
    isNoStore(res);
  }
  assert.equal(m.lib.emailFromIdToken("garbage"), "");
  assert.equal(m.lib.emailFromIdToken(undefined), "");
  assert.equal(m.lib.emailFromIdToken("a.!!!.c"), "");
  assert.equal(m.lib.emailFromIdToken(idToken({ sub: "1" })), "");
  assert.equal(m.lib.emailFromIdToken(idToken({ email: "a@b.co" })), "a@b.co");
});

// ---- token -----------------------------------------------------------------

stest("token: ok — refresh grant, returns access token", async (m) => {
  const env = fakeEnv();
  const calls = fakeFetch(() => ({ body: { access_token: "ya29.new", expires_in: 3599, scope: "x", token_type: "Bearer" } }));
  const res = await m.token.onRequestPost({ request: post("/api/drive/token", { refreshToken: "1//refresh" }), env });
  assert.equal(res.status, 200);
  isNoStore(res);
  assert.deepEqual(await res.json(), { status: "ok", accessToken: "ya29.new", expiresIn: 3599 });
  assert.equal(calls[0].url, "https://oauth2.googleapis.com/token");
  const f = calls[0].form;
  assert.equal(f.get("grant_type"), "refresh_token");
  assert.equal(f.get("refresh_token"), "1//refresh");
  assert.equal(f.get("client_id"), env.GOOGLE_CLIENT_ID);
  assert.equal(f.get("client_secret"), env.GOOGLE_CLIENT_SECRET);
});

stest("token: invalid_grant → revoked (200); other failures → 502 error", async (m) => {
  fakeFetch(() => ({ status: 400, body: { error: "invalid_grant", error_description: "Token has been expired or revoked." } }));
  const res = await m.token.onRequestPost({ request: post("/api/drive/token", { refreshToken: "1//r" }), env: fakeEnv() });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: "revoked" });

  fakeFetch(() => ({ status: 500, body: { error: "internal_failure" } }));
  const res2 = await m.token.onRequestPost({ request: post("/api/drive/token", { refreshToken: "1//r" }), env: fakeEnv() });
  assert.equal(res2.status, 502);
  isNoStore(res2);
  assert.deepEqual(await res2.json(), { status: "error" });

  fakeFetch(() => ({ status: 200, body: "<html>not json" }));
  const res3 = await m.token.onRequestPost({ request: post("/api/drive/token", { refreshToken: "1//r" }), env: fakeEnv() });
  assert.equal(res3.status, 502);

  fakeFetch(() => { throw new TypeError("network"); });
  const res4 = await m.token.onRequestPost({ request: post("/api/drive/token", { refreshToken: "1//r" }), env: fakeEnv() });
  assert.equal(res4.status, 502);
  assert.deepEqual(await res4.json(), { status: "error" });

  const res5 = await m.token.onRequestPost({ request: post("/api/drive/token", { refreshToken: "" }), env: fakeEnv() });
  assert.equal(res5.status, 400);
  const res6 = await m.token.onRequestPost({ request: post("/api/drive/token", { refreshToken: "has space" }), env: fakeEnv() });
  assert.equal(res6.status, 400);
});

// ---- revoke ----------------------------------------------------------------

stest("revoke: posts token= to Google; ok even when Google fails; bad body 400", async (m) => {
  const calls = fakeFetch(() => ({ status: 200, body: {} }));
  const res = await m.revoke.onRequestPost({ request: post("/api/drive/revoke", { refreshToken: "1//r" }), env: fakeEnv() });
  assert.equal(res.status, 200);
  isNoStore(res);
  assert.deepEqual(await res.json(), { status: "ok" });
  assert.equal(calls[0].url, "https://oauth2.googleapis.com/revoke");
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].body, "token=1%2F%2Fr");

  fakeFetch(() => ({ status: 400, body: { error: "invalid_token" } }));
  const res2 = await m.revoke.onRequestPost({ request: post("/api/drive/revoke", { refreshToken: "1//r" }), env: {} });
  assert.deepEqual(await res2.json(), { status: "ok" });

  fakeFetch(() => { throw new TypeError("network"); });
  const res3 = await m.revoke.onRequestPost({ request: post("/api/drive/revoke", { refreshToken: "1//r" }), env: fakeEnv() });
  assert.deepEqual(await res3.json(), { status: "ok" });

  const res4 = await m.revoke.onRequestPost({ request: post("/api/drive/revoke", { token: "1//r" }), env: fakeEnv() });
  assert.equal(res4.status, 400);
});

// ---- POST guards -----------------------------------------------------------

stest("POST guards: foreign Origin 403; no Origin allowed", async (m) => {
  const calls = fakeFetch(() => ({ body: { access_token: "a", expires_in: 1 } }));
  for (const h of ["claim", "token", "revoke"]) {
    const body = h === "claim" ? { connectId: STATE, verifier: VERIFIER } : { refreshToken: "1//r" };
    for (const origin of ["https://evil.test", "null", "http://app.test", "https://app.test:8443"]) {
      const res = await m[h].onRequestPost({ request: post("/api/drive/" + h, body, { Origin: origin }), env: fakeEnv() });
      assert.equal(res.status, 403, h + " " + origin);
      isNoStore(res);
      assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
    }
  }
  assert.equal(calls.length, 0);
  const req = new Request(ORIGIN + "/api/drive/token", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refreshToken: "1//r" }),
  });
  const ok = await m.token.onRequestPost({ request: req, env: fakeEnv() });
  assert.equal(ok.status, 200);
});

stest("POST guards: oversize body 413 (declared or streamed); non-JSON 400", async (m) => {
  const calls = fakeFetch(() => ({ body: {} }));
  const big = JSON.stringify({ refreshToken: "1//r", pad: "x".repeat(9000) });
  for (const h of ["claim", "token", "revoke"]) {
    const r1 = await m[h].onRequestPost({ request: post("/api/drive/" + h, big), env: fakeEnv() });
    assert.equal(r1.status, 413, h + " streamed");
    const r2 = await m[h].onRequestPost({ request: post("/api/drive/" + h, "{}", { "Content-Length": "9000" }), env: fakeEnv() });
    assert.equal(r2.status, 413, h + " declared");
    const r3 = await m[h].onRequestPost({ request: post("/api/drive/" + h, "refreshToken=1", { "Content-Type": "application/x-www-form-urlencoded" }), env: fakeEnv() });
    assert.equal(r3.status, 400, h + " form");
    const r4 = await m[h].onRequestPost({ request: post("/api/drive/" + h, "{not json", {}), env: fakeEnv() });
    assert.equal(r4.status, 400, h + " malformed");
    const r5 = await m[h].onRequestPost({ request: post("/api/drive/" + h, "[1]", {}), env: fakeEnv() });
    assert.equal(r5.status, 400, h + " array");
    const r6 = await m[h].onRequestPost({ request: post("/api/drive/" + h, "null", {}), env: fakeEnv() });
    assert.equal(r6.status, 400, h + " null");
    for (const r of [r1, r2, r3, r4, r5, r6]) isNoStore(r);
  }
  assert.equal(calls.length, 0);
  // Exactly 8 KB is still accepted.
  const pad = "x".repeat(8192 - JSON.stringify({ refreshToken: "1//r", pad: "" }).length);
  const edge = JSON.stringify({ refreshToken: "1//r", pad });
  assert.equal(Buffer.byteLength(edge), 8192);
  const r7 = await m.revoke.onRequestPost({ request: post("/api/drive/revoke", edge), env: fakeEnv() });
  assert.equal(r7.status, 200);
});

// ---- service worker + privacy page (static checks) -------------------------

stest("sw.js skips /api/ before the cache logic; CACHE and SHELL untouched", async () => {
  const sw = fs.readFileSync(path.join(ROOT, "public", "sw.js"), "utf8");
  const skip = sw.indexOf('if (url.pathname.startsWith("/api/")) return;');
  assert.ok(skip > 0, "exclusion present");
  assert.ok(skip < sw.indexOf("e.respondWith("), "before respondWith");
  assert.match(sw, /const CACHE = "munitrakr-v102";/);
  assert.ok(!sw.includes("privacy.html"), "privacy.html not precached");
});

stest("privacy.html: self-contained, states the key facts", async () => {
  const html = fs.readFileSync(path.join(ROOT, "public", "privacy.html"), "utf8");
  assertSelfContained(html);
  assert.ok(!/<script\b/i.test(html), "no scripts");
  for (const s of ["MuniTrakr Backups", "drive.file", "10 minutes", "no tokens", "Third-party access", "Disconnect"]) {
    assert.ok(html.includes(s), s);
  }
});
