import { requirePageUser } from "@/lib/page-guard";
import { tanggalIndonesia } from "@/lib/tanggal";
import AppShell from "@/components/app-shell";

export default async function UsersLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser({ roles: ["OWNER"] });

  return (
    <AppShell user={{ name: user.name, role: user.role }} tanggal={tanggalIndonesia()}>
      {children}
    </AppShell>
  );
}
