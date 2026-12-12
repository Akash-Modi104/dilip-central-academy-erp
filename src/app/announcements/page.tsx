import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { AnnouncementsClient } from "@/components/AnnouncementsClient";

export default async function AnnouncementsPage() {
  const session = await getPageSession("announcements");
  if (!session) redirect("/login");
  return <AnnouncementsClient user={session} />;
}
