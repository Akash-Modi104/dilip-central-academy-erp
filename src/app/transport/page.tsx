import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { TransportClient } from "@/components/TransportClient";

export default async function TransportPage() {
  const session = await getPageSession("transport");
  if (!session) redirect("/login");
  if (!["ADMIN", "ACCOUNTANT", "STUDENT", "PARENT"].includes(session.role)) {
    redirect("/");
  }
  return <TransportClient user={session} />;
}
