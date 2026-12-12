import { NextRequest } from "next/server";
import { getSessionWithMeta, setSessionCookie } from "@/lib/auth";
import { jsonError, jsonNoStore } from "@/lib/api-utils";

export async function GET(request: NextRequest) {
  const meta = await getSessionWithMeta();
  if (!meta) {
    return jsonError("Not authenticated.", 401);
  }
  // Sliding session renewal: automatically extend active users' cookies before they approach expiry
  if (meta.needsRefresh) {
    await setSessionCookie(meta.user.id, meta.user.role, {
      rememberMe: meta.payload.rem !== false,
      headers: request.headers,
      renewal: meta,
    });
  }
  return jsonNoStore({ user: meta.user, renewed: meta.needsRefresh });
}
