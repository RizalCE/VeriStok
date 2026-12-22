import { requirePageUser } from "@/lib/page-guard";
import AppShell from "@/components/app-shell";

export default async function AuthedLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser();

  return <AppShell user={{ name: user.name, role: user.role }}>{children}</AppShell>;
}
