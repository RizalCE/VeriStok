import { requirePageUser } from "@/lib/page-guard";
import AuditLogClient from "./audit-log-client";

/** Audit log hanya untuk Owner (PRD 6.8). */
export default async function AuditLogPage() {
  await requirePageUser({ roles: ["OWNER"] });
  return <AuditLogClient />;
}
