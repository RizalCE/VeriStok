import { requirePageUser } from "@/lib/page-guard";
import PersetujuanClient from "./persetujuan-client";

export default async function Page() {
  // Hanya Owner dan Admin yang punya antrean persetujuan.
  await requirePageUser({ roles: ["OWNER", "ADMIN"] });

  return <PersetujuanClient />;
}
