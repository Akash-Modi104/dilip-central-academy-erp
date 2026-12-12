import { redirect } from "next/navigation";
import { getPageSession } from "@/lib/page-auth";
import { DashboardClient } from "@/components/DashboardClient";

export default async function HomePage() {
  const session = await getPageSession();
  if (!session) {
    redirect("/login");
  }
  return <DashboardClient user={session} />;
}
