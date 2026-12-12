// Client-side non-blocking activity logger for navigation, PDF/CSV downloads, prints, and views

export interface ClientActivityInput {
  action: string;
  entity?: string;
  entityId?: string | null;
  details: string;
  path?: string;
}

const recentClientKeys = new Map<string, number>();

export function trackClientActivity(input: ClientActivityInput): void {
  if (typeof window === "undefined") return;
  try {
    const key = `${input.action}|${input.entityId || ""}|${input.details}`;
    const now = Date.now();
    // Guard against accidental double-triggers within 1.5s
    const prev = recentClientKeys.get(key) || 0;
    if (now - prev < 1500) return;
    recentClientKeys.set(key, now);
    if (recentClientKeys.size > 150) {
      const firstKey = recentClientKeys.keys().next().value;
      if (firstKey) recentClientKeys.delete(firstKey);
    }

    const payload = JSON.stringify({
      action: input.action,
      entity: input.entity,
      entityId: input.entityId ?? null,
      details: input.details,
      path: input.path || window.location.pathname,
    });

    void fetch("/api/audit/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Never interrupt user actions if telemetry fails
  }
}
