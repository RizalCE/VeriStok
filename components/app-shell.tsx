"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Boxes,
  ClipboardCheck,
  Database,
  LayoutDashboard,
  LogOut,
  MoreHorizontal,
  Package,
  ScrollText,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Role = "OWNER" | "ADMIN" | "STAFF";

const ROLE_LABEL: Record<Role, string> = { OWNER: "Owner", ADMIN: "Admin", STAFF: "Staff" };

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  roles: Role[];
};

/** Menu navigasi sesuai PRD bagian 6: role yang tidak boleh mengakses tidak ditampilkan. */
const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ["OWNER", "ADMIN", "STAFF"] },
  { href: "/barang", label: "Barang", icon: Package, roles: ["OWNER", "ADMIN", "STAFF"] },
  { href: "/transaksi", label: "Transaksi", icon: ArrowLeftRight, roles: ["OWNER", "ADMIN", "STAFF"] },
  { href: "/persetujuan", label: "Persetujuan", icon: ClipboardCheck, roles: ["OWNER", "ADMIN"] },
  { href: "/master", label: "Master Data", icon: Database, roles: ["OWNER", "ADMIN"] },
  { href: "/audit-log", label: "Audit Log", icon: ScrollText, roles: ["OWNER"] },
];

const MOBILE_PRIMARY: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ["OWNER", "ADMIN", "STAFF"] },
  { href: "/barang", label: "Barang", icon: Package, roles: ["OWNER", "ADMIN", "STAFF"] },
  { href: "/transaksi", label: "Transaksi", icon: ArrowLeftRight, roles: ["OWNER", "ADMIN", "STAFF"] },
];

function inisial(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export default function AppShell({
  user,
  children,
}: {
  user: { name: string; role: Role };
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [lainnyaOpen, setLainnyaOpen] = useState(false);

  const menu = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const menuLainnya = menu.filter((item) => !MOBILE_PRIMARY.some((primary) => primary.href === item.href));
  const aktif = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  async function logout() {
    await apiFetch<void>("/api/v1/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-dvh bg-cream">
      {/* Sidebar desktop (240px) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-teal-900 lg:flex">
        <div className="flex items-center gap-3 border-b border-teal-800 px-4 py-5">
          <span className="flex size-11 items-center justify-center rounded-lg border border-teal-600 bg-teal-700">
            <Boxes className="size-6 text-white" />
          </span>
          <span className="flex flex-col">
            <span className="text-xl font-bold text-white">VeriStok</span>
            <span className="text-[13px] text-teal-200">Inventaris Gudang</span>
          </span>
        </div>

        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-3">
          {menu.map((item) => {
            const Icon = item.icon;
            const isActive = aktif(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={
                  isActive
                    ? "flex items-center gap-3 rounded-lg bg-cream px-3 py-2.5 text-sm font-semibold text-teal-900"
                    : "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-teal-200 hover:bg-teal-800 hover:text-white"
                }
              >
                <Icon className="size-5" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 border-t border-teal-800 px-4 py-4">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-teal-700 text-[13px] font-semibold text-white">
            {inisial(user.name)}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[13px] font-semibold text-white">{user.name}</span>
            <span className="text-[13px] text-teal-200">{ROLE_LABEL[user.role]}</span>
          </span>
          <button
            type="button"
            onClick={() => void logout()}
            aria-label="Keluar dari sistem"
            className="flex size-10 items-center justify-center rounded-lg text-teal-200 hover:bg-teal-800 hover:text-white"
          >
            <LogOut className="size-5" />
          </button>
        </div>
      </aside>

      <div className="lg:pl-60">
        {/* Header ponsel */}
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-gray-100 bg-white px-4 py-3 lg:hidden">
          <div className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-xl bg-teal-900">
              <Boxes className="size-5 text-white" />
            </span>
            <span className="flex flex-col">
              <span className="text-base font-semibold text-teal-900">{user.name}</span>
              <span className="text-xs font-semibold text-gray-600">{ROLE_LABEL[user.role]}</span>
            </span>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            aria-label="Keluar dari sistem"
            className="flex size-11 items-center justify-center rounded-xl bg-cream-50"
          >
            <LogOut className="size-4 text-teal-900" />
          </button>
        </header>

        <main className="mx-auto w-full max-w-[1240px] px-4 py-6 pb-28 lg:px-6 lg:pb-10">{children}</main>
      </div>

      {/* Bar bawah ponsel */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-gray-100 bg-white px-2 py-1.5 lg:hidden">
        {MOBILE_PRIMARY.map((item) => {
          const Icon = item.icon;
          const isActive = aktif(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={
                isActive
                  ? "flex flex-1 flex-col items-center gap-1 rounded-xl bg-teal-50 px-2 py-1.5 text-xs font-semibold text-teal-700"
                  : "flex flex-1 flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-semibold text-gray-600"
              }
            >
              <Icon className="size-5" />
              {item.label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setLainnyaOpen(true)}
          className="flex flex-1 flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-semibold text-gray-600"
        >
          <MoreHorizontal className="size-5" />
          Lainnya
        </button>
      </nav>

      <Dialog open={lainnyaOpen} onOpenChange={setLainnyaOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Lainnya</DialogTitle>
            <DialogDescription>Menu yang tersedia untuk role {ROLE_LABEL[user.role]}.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1">
            {menuLainnya.length === 0 ? (
              <p className="text-sm text-muted-foreground">Tidak ada menu tambahan untuk role ini.</p>
            ) : (
              menuLainnya.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setLainnyaOpen(false)}
                    className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-teal-900 hover:bg-cream-50"
                  >
                    <Icon className="size-5" />
                    {item.label}
                  </Link>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
