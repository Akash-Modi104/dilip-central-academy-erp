import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { FeesClient } from "@/components/FeesClient";

export default async function FeesPage() {
  const session = await getPageSession("fees");
  if (!session) redirect("/login");
  if (!["ADMIN", "ACCOUNTANT", "STUDENT", "PARENT"].includes(session.role)) redirect("/");
  return <FeesClient user={session} />;
}
