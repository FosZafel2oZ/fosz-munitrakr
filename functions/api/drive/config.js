/* GET /api/drive/config → { configured, public } (rollout gate, spec §5.9). */
import { isConfigured, json } from "../../../lib/drive-server.js";

export async function onRequestGet({ env }) {
  return json({
    configured: isConfigured(env),
    public: !!env && env.DRIVE_BACKUP_PUBLIC === "on",
  });
}
