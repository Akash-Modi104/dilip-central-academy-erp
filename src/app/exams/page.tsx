import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { ExamsClient } from "@/components/ExamsClient";

export default async function ExamsPage() {
  const session = await getPageSession();
  if (!session) redirect("/login");
  return <ExamsClient user={session} />;
}
