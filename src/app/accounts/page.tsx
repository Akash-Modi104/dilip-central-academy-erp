import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { AccountsClient } from "@/components/AccountsClient";

export default async function AccountsPage() {
  const session = await getPageSession("accounts");
  if (!session) redirect("/login");
  if (!["ADMIN", "ACCOUNTANT"].includes(session.role)) redirect("/");
  return <AccountsClient user={session} />;
}
