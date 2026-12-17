import { requirePageUser } from "@/lib/page-guard";

export default async function UsersLayout({ children }: { children: React.ReactNode }) {
  await requirePageUser({ roles: ["OWNER"] });

  return children;
}
