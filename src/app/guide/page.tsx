import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { GuideClient } from "@/components/GuideClient";

export default async function GuidePage() {
  const session = await getPageSession("guide");
  if (!session) redirect("/login");
  return <GuideClient user={session} />;
}
