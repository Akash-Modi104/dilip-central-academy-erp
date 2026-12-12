import { ACADEMIC_READ_ROLES } from "@/lib/classroom-access";
import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { HomeworkClient } from "@/components/HomeworkClient";

export default async function HomeworkPage() {
  const session = await getPageSession("homework");
  if (!session) redirect("/login");
  if (!ACADEMIC_READ_ROLES.includes(session.role)) redirect("/");
  return <HomeworkClient user={session} />;
}
