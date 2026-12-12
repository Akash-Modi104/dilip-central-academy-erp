import { canOpen, type ModuleKey } from "./access";
import { redirect } from "next/navigation";
import { getSession } from "./auth";

/** For server pages: same as getSession(), but sends users who must change their password to /change-password. */
export async function getPageSession(key: ModuleKey = "") {
  const session = await getSession();
  if (session?.mustChangePassword) redirect("/change-password");
  if (session && key && !canOpen(session, key)) redirect("/");
  return session;
}
