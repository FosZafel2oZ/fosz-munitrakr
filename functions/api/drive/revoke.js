/* POST /api/drive/revoke { refreshToken } — best-effort revoke at Google
   (spec §5.3 Disconnect). Always { status: "ok" } for a valid body: the app
   clears its connection regardless of Google's answer. */
import {
  GOOGLE_REVOKE_URL, validToken, readJsonBody, badRequest, json, postForm,
} from "../../../lib/drive-server.js";

export async function onRequestPost({ request }) {
  const read = await readJsonBody(request);
  if (read.response) return read.response;
  const { refreshToken } = read.body;
  if (!validToken(refreshToken)) return badRequest();
  try {
    await postForm(GOOGLE_REVOKE_URL, { token: refreshToken });
  } catch (e) { /* ignored on purpose */ }
  return json({ status: "ok" });
}
