import { redirect } from "next/navigation";
import { getSession } from "./auth";

/** For server pages: same as getSession(), but sends users who must change their password to /change-password. */
export async function getPageSession() {
  const session = await getSession();
  if (session?.mustChangePassword) redirect("/change-password");
  return session;
}
