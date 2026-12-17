import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";

/** Halaman ganti password hanya untuk user yang sudah punya sesi. */
export default async function GantiPasswordLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser().catch(() => null);
  if (!user) redirect("/login");

  return children;
}
