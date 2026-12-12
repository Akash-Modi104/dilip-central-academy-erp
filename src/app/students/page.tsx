import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { StudentsClient } from "@/components/StudentsClient";

export default async function StudentsPage() {
  const session = await getPageSession("students");
  if (!session) redirect("/login");
  if (["STUDENT", "ACCOUNTANT", "LIBRARIAN"].includes(session.role)) redirect("/");
  return <StudentsClient user={session} />;
}
