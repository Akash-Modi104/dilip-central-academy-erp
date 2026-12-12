import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { CertificatesClient } from "@/components/CertificatesClient";

export default async function CertificatesPage() {
  const session = await getPageSession("certificates");
  if (!session) redirect("/login");
  if (!["PRINCIPAL", "ADMIN", "STUDENT", "PARENT"].includes(session.role)) redirect("/");
  return <CertificatesClient user={session} />;
}
