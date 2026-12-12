import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { AuditClient } from "@/components/AuditClient";

export default async function AuditPage() {
  const session = await getPageSession("audit");
  if (!session) redirect("/login");
  if (!["ADMIN", "PRINCIPAL", "ACCOUNTANT", "TEACHER", "LIBRARIAN"].includes(session.role)) {
    redirect("/");
  }
  return <AuditClient user={session} />;
}
