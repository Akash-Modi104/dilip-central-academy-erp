import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { DocumentsClient } from "@/components/DocumentsClient";

export default async function DocumentsPage() {
  const user = await getPageSession("documents");
  if (!user) redirect("/login");
  if (!["ADMIN", "PRINCIPAL", "ACCOUNTANT", "TEACHER"].includes(user.role)) {
    redirect("/");
  }
  return <DocumentsClient user={user} />;
}
