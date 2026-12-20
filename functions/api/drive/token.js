/* POST /api/drive/token { refreshToken } → a short-lived access token
   (spec §5.3). Google's invalid_grant → { status: "revoked" } (HTTP 200) so
   the app can tell removed access apart from a network or server failure. */
import {
  GOOGLE_TOKEN_URL, isConfigured, validToken, readJsonBody, badRequest,
  json, postForm,
} from "../../../lib/drive-server.js";

export async function onRequestPost({ request, env }) {
  const read = await readJsonBody(request);
  if (read.response) return read.response;
  const { refreshToken } = read.body;
  if (!validToken(refreshToken)) return badRequest();
  if (!isConfigured(env)) return json({ status: "error" }, 503);

  let res;
  try {
    res = await postForm(GOOGLE_TOKEN_URL, {
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
    });
  } catch (e) {
    return json({ status: "error" }, 502);
  }
  const d = res.data;
  if (res.ok && typeof d.access_token === "string" && d.access_token) {
    const expiresIn = Number(d.expires_in);
    return json({
      status: "ok",
      accessToken: d.access_token,
      expiresIn: Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600,
    });
  }
  if (d.error === "invalid_grant") return json({ status: "revoked" });
  return json({ status: "error" }, 502);
}
