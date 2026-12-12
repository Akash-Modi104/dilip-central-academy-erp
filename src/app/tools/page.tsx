import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { ToolsClient } from "@/components/ToolsClient";

export default async function ToolsPage() {
  const session = await getPageSession("tools");
  if (!session) redirect("/login");
  return <ToolsClient user={session} />;
}
