import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { AdmissionsClient } from "@/components/AdmissionsClient";

export default async function AdmissionsPage() {
  const session = await getPageSession("admissions");
  if (!session) redirect("/login");
  if (session.role !== "ADMIN" && session.role !== "PRINCIPAL") redirect("/");
  return <AdmissionsClient user={session} />;
}
