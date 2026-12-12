import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { ProfilesClient } from "@/components/ProfilesClient";

export default async function ProfilesPage() {
  const session = await getPageSession();
  if (!session) redirect("/login");
  return <ProfilesClient user={session} />;
}
