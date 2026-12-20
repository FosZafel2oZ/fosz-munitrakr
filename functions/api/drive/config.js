/* GET /api/drive/config → { configured, public, binding } (rollout gate,
   spec §5.9). `binding` = DRIVE_REQUIRE_BINDING is "on" (informational only:
   the app does not use it; spec §5.2 step 2b). */
import { isConfigured, json } from "../../../lib/drive-server.js";

export async function onRequestGet({ env }) {
  return json({
    configured: isConfigured(env),
    public: !!env && env.DRIVE_BACKUP_PUBLIC === "on",
    binding: !!env && env.DRIVE_REQUIRE_BINDING === "on",
  });
}
