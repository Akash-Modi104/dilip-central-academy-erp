import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { MigrationClient } from "@/components/MigrationClient";

export default async function MigrationPage() {
  const session = await getPageSession("migration");
  if (!session) redirect("/login");
  if (!["ADMIN", "ACCOUNTANT", "PRINCIPAL"].includes(session.role)) {
    redirect("/dashboard");
  }
  return <MigrationClient user={session} />;
}
