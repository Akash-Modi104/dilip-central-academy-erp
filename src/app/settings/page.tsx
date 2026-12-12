import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { SettingsClient } from "@/components/SettingsClient";

export default async function SettingsPage() {
  const session = await getPageSession("settings");
  if (!session) redirect("/login");
  return <SettingsClient user={session} />;
}
