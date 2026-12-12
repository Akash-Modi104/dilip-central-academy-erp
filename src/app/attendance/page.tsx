import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { AttendanceClient } from "@/components/AttendanceClient";
import { ACADEMIC_READ_ROLES } from "@/lib/classroom-access";

export default async function AttendancePage() {
  const session = await getPageSession("attendance");
  if (!session) redirect("/login");
  if (!ACADEMIC_READ_ROLES.includes(session.role)) redirect("/");
  return <AttendanceClient user={session} />;
}
