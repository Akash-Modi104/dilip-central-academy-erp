import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { FrontOfficeClient } from "@/components/FrontOfficeClient";

export default async function FrontOfficePage() {
  const session = await getPageSession();
  if (!session) redirect("/login");
  return <FrontOfficeClient user={session} />;
}
