import { canOpen, type ModuleKey } from "./access";
import { NextResponse } from "next/server";
import { getSession, SessionUser, UserRole } from "./auth";
import { recordAudit } from "./audit";

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function jsonNoStore<T>(data: T, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, no-cache, must-revalidate, private" },
  });
}

export function assertSameOrigin(request: Request): NextResponse | null {
  const fetchSite = (request.headers.get("sec-fetch-site") || "").toLowerCase();
  if (fetchSite === "cross-site") {
    return jsonError("Cross-site request blocked.", 403);
  }
  const targetHost = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    ""
  )
    .split(",")[0]
    .trim()
    .toLowerCase();

  const checkSource = request.headers.get("origin") || request.headers.get("referer");
  if (!checkSource) return null; // Non-browser clients (curl/scripts/tests) do not send Origin/Referer
  try {
    const srcHost = new URL(checkSource).host.toLowerCase();
    if (targetHost && srcHost !== targetHost) {
      return jsonError("Cross-origin request rejected.", 403);
    }
  } catch {
    return jsonError("Invalid Origin or Referer header.", 403);
  }
  return null;
}

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

const MAX_JSON_BODY_BYTES = 512 * 1024; // 512 KB cap prevents memory-exhaustion JSON bombs

const booleanFields = ["allowDuplicate", "applyAdvanceCredit", "applyDeductionToDues", "applySiblingDiscount", "approve", "autoInvoiceEnabled", "autoLateFineEnabled", "autoReminderEnabled", "bplStatus", "collectNow", "creditExcessToAdvance", "includeFeeStatus", "includeTaggedTransport", "includeTransport", "isActive", "overrideFeeCheck", "reconciled", "rteQuota", "sendAbsentAlerts", "sendEmail", "publish"];

export async function parseJsonBody(
  request: Request
): Promise<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | { body: Record<string, any>; errorResponse: null }
  | { body: null; errorResponse: NextResponse }
> {
  const csrfErr = assertSameOrigin(request);
  if (csrfErr) {
    void recordAudit(
      null,
      "CROSS_ORIGIN_BLOCKED",
      "Security",
      null,
      `Blocked cross-origin request (${request.headers.get("origin") || request.headers.get("referer") || "unknown"}).`,
      { operation: "AUTH", riskLevel: "HIGH" }
    );
    return { body: null, errorResponse: csrfErr };
  }

  const contentLen = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(contentLen) && contentLen > MAX_JSON_BODY_BYTES) {
    return {
      body: null,
      errorResponse: jsonError("Request payload too large.", 413),
    };
  }

  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_JSON_BODY_BYTES) {
      return {
        body: null,
        errorResponse: jsonError("Request payload too large.", 413),
      };
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {
        body: null,
        errorResponse: jsonError("Request body must be a JSON object.", 400),
      };
    }
    // A JSON string such as "false" must never enable a financial or access flag.
    for (const key of booleanFields) {
      if (key in parsed && typeof parsed[key] !== "boolean") {
        return { body: null, errorResponse: jsonError(key + " must be true or false.", 400) };
      }
    }
    return { body: parsed as Record<string, unknown>, errorResponse: null };
  } catch {
    return {
      body: null,
      errorResponse: jsonError("Invalid JSON request body.", 400),
    };
  }
}

export async function requireSession(
  allowedRoles?: UserRole[],
  options: { allowPendingPasswordChange?: boolean } = {}
): Promise<
  | { session: SessionUser; errorResponse: null }
  | { session: null; errorResponse: NextResponse }
> {
  const session = await getSession();
  if (!session) {
    return {
      session: null,
      errorResponse: jsonError("Unauthorized. Please sign in.", 401),
    };
  }
  if (session.mustChangePassword && !options.allowPendingPasswordChange) {
    return {
      session: null,
      errorResponse: jsonError("Please set a new password before continuing.", 428),
    };
  }
  if (allowedRoles && !allowedRoles.includes(session.role)) {
    await recordAudit(
      session,
      "UNAUTHORIZED_ACCESS",
      "Security",
      null,
      `Blocked ${session.role} (${session.email}) from accessing route requiring [${allowedRoles.join(", ")}].`,
      { operation: "AUTH", riskLevel: "HIGH" }
    );
    return {
      session: null,
      errorResponse: jsonError("Forbidden for your role.", 403),
    };
  }
  return { session, errorResponse: null };
}

// Module rights only narrow each handler's existing action and record checks.
export function forModule(key: ModuleKey) {
  return async (...args: Parameters<typeof requireSession>): ReturnType<typeof requireSession> => {
    const result = await requireSession(...args);
    if (!result.session || canOpen(result.session, key)) return result;
    await recordAudit(result.session, "UNAUTHORIZED_ACCESS", "Security", null,
      "Denied module access to " + key, { operation: "AUTH", riskLevel: "HIGH" });
    return { session: null, errorResponse: jsonError("Access restricted for this module.", 403) };
  };
}
