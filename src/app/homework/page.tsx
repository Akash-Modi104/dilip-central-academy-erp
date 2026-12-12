import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { HomeworkClient } from "@/components/HomeworkClient";

export default async function HomeworkPage() {
  const session = await getPageSession();
  if (!session) redirect("/login");
  return <HomeworkClient user={session} />;
}
