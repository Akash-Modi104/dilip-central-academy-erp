import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { AcademicsClient } from "@/components/AcademicsClient";

export default async function AcademicsPage() {
  const session = await getPageSession();
  if (!session) redirect("/login");
  return <AcademicsClient user={session} />;
}
