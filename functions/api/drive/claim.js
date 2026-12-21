/* POST /api/drive/claim { connectId, verifier } — the app picks up the
   one-time code parked by the callback and exchanges it, with its PKCE
   verifier, for tokens (spec §5.2 step 4). The KV entry is deleted on read.
   A missing entry answers "waiting": KV cannot tell "not yet" from
   "expired", so the app turns an old pending connect into "timed out". */
import {
  GOOGLE_TOKEN_URL, GOOGLE_REVOKE_URL, REASON_FAILED, REASON_NO_DRIVE, isConfigured,
  validState, validVerifier, readJsonBody, badRequest, json, postForm,
  emailFromIdToken, emailFromDrive, hasDriveScope, reasonForError,
} from "../../../lib/drive-server.js";

export async function onRequestPost({ request, env }) {
  const read = await readJsonBody(request);
  if (read.response) return read.response;
  const { connectId, verifier } = read.body;
  if (!validState(connectId) || !validVerifier(verifier)) return badRequest();
  if (!isConfigured(env)) return json({ status: "error" }, 503);

  let raw;
  try {
    raw = await env.DRIVE_HANDOFF.get(connectId);
  } catch (e) {
    return json({ status: "error" }, 502);
  }
  if (raw === null || raw === undefined) return json({ status: "waiting" });
  try {
    await env.DRIVE_HANDOFF.delete(connectId);
  } catch (e) { /* TTL removes it anyway */ }

  let entry = null;
  try { entry = JSON.parse(raw); } catch (e) { entry = null; }
  if (entry && typeof entry.error === "string") {
    return json({ status: "denied", reason: reasonForError(entry.error) });
  }
  if (!entry || typeof entry.code !== "string") return json({ status: "expired" });

  let res;
  try {
    res = await postForm(GOOGLE_TOKEN_URL, {
      grant_type: "authorization_code",
      code: entry.code,
      code_verifier: verifier,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: env.DRIVE_REDIRECT_URI,
    });
  } catch (e) {
    return json({ status: "denied", reason: REASON_FAILED });
  }
  const d = res.data;
  if (!res.ok || typeof d.access_token !== "string" || typeof d.refresh_token !== "string" ||
      !d.refresh_token) {
    return json({ status: "denied", reason: REASON_FAILED });
  }
  if (!hasDriveScope(d.scope)) {
    // Google issued tokens we will not use: revoke them (best effort, never changes the answer).
    try { await postForm(GOOGLE_REVOKE_URL, { token: d.refresh_token }); } catch (e) { /* ignore */ }
    return json({ status: "denied", reason: REASON_NO_DRIVE });
  }
  // No id_token (drive.file only): ask Drive. Never fails the claim.
  const email = emailFromIdToken(d.id_token) || await emailFromDrive(d.access_token);
  const expiresIn = Number(d.expires_in);
  return json({
    status: "ok",
    refreshToken: d.refresh_token,
    accessToken: d.access_token,
    expiresIn: Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600,
    email,
  });
}
