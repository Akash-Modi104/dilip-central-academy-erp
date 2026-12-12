import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { HrClient } from "@/components/HrClient";

export default async function HrPage() {
  const session = await getPageSession("hr");
  if (!session) redirect("/login");
  if (!["PRINCIPAL", "ADMIN", "ACCOUNTANT", "TEACHER"].includes(session.role)) redirect("/");
  return <HrClient user={session} />;
}
