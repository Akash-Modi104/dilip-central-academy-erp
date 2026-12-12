import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { AuditClient } from "@/components/AuditClient";

export default async function AuditPage() {
  const session = await getPageSession();
  if (!session) redirect("/login");
  if (session.role !== "ADMIN" && session.role !== "PRINCIPAL") {
    redirect("/settings");
  }
  return <AuditClient user={session} />;
}
