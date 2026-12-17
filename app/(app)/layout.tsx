import { requirePageUser } from "@/lib/page-guard";

export default async function AuthedLayout({ children }: { children: React.ReactNode }) {
  await requirePageUser();

  return children;
}
