import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { AttendanceClient } from "@/components/AttendanceClient";

export default async function AttendancePage() {
  const session = await getPageSession();
  if (!session) redirect("/login");
  return <AttendanceClient user={session} />;
}
