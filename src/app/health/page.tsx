import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { recordAudit } from "@/lib/audit";
import { HealthClient } from "@/components/HealthClient";

export default async function HealthPage() {
  const session = await getPageSession();
  if (!session) redirect("/login");
  if (session.role !== "ADMIN") {
    await recordAudit(
      session,
      "UNAUTHORIZED_ACCESS",
      "Security",
      "/health",
      `Blocked ${session.role} (${session.email}) from opening Admin-only /health page.`,
      { operation: "AUTH", riskLevel: "HIGH", path: "/health" }
    );
    redirect("/");
  }
  return <HealthClient user={session} />;
}
