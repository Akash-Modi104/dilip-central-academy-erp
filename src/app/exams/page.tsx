import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { ExamsClient } from "@/components/ExamsClient";
import { ACADEMIC_READ_ROLES } from "@/lib/classroom-access";

export default async function ExamsPage() {
  const session = await getPageSession("exams");
  if (!session) redirect("/login");
  if (!ACADEMIC_READ_ROLES.includes(session.role)) redirect("/");
  return <ExamsClient user={session} />;
}
