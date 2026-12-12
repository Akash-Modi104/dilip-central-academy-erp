import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { LibraryClient } from "@/components/LibraryClient";

export default async function LibraryPage() {
  const session = await getPageSession();
  if (!session) redirect("/login");
  if (session.role === "ACCOUNTANT") redirect("/");
  return <LibraryClient user={session} />;
}
