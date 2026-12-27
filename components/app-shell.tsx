"use client";

import Image from "next/image";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  ClipboardList,
  Clock,
  Database,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  SquareCheckBig,
  Users,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { EVENT_ANTREAN_BERUBAH } from "@/lib/events";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Role = "OWNER" | "ADMIN" | "STAFF";

/** useLayoutEffect hanya aman di klien; di server pakai useEffect. */
const useLayoutEffectKlien = typeof window === "undefined" ? useEffect : useLayoutEffect;

const ROLE_LABEL: Record<Role, string> = { OWNER: "Owner", ADMIN: "Admin", STAFF: "Staff" };

type NavItem = {
  href: string;
  label: string;
  /** Label ringkas untuk navbar bawah ponsel (lebarannya terbatas). */
  labelPendek?: string;
  icon: typeof LayoutDashboard;
  roles: Role[];
};

/** Menu navigasi sesuai PRD bagian 6: role yang tidak boleh mengakses tidak ditampilkan. */
const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ["OWNER", "ADMIN", "STAFF"] },
  { href: "/barang", label: "Inventory", labelPendek: "Inventory", icon: Package, roles: ["OWNER", "ADMIN", "STAFF"] },
  { href: "/transaksi", label: "Transactions", icon: ArrowLeftRight, roles: ["OWNER", "ADMIN", "STAFF"] },
  { href: "/persetujuan", label: "Approval Queue", icon: SquareCheckBig, roles: ["OWNER", "ADMIN"] },
  { href: "/master", label: "Master Data", icon: Database, roles: ["OWNER", "ADMIN"] },
  { href: "/users", label: "Users", icon: Users, roles: ["OWNER"] },
  { href: "/audit-log", label: "Audit Log", icon: ClipboardList, roles: ["OWNER"] },
];

/** Tiga menu utama di navbar bawah ponsel; sisanya ada di dialog "Lainnya". */
const MOBILE_PRIMARY: NavItem[] = NAV_ITEMS.filter((item) =>
  ["/dashboard", "/barang", "/transaksi"].includes(item.href),
);

const PAGE_TITLE: [string, string][] = [
  ["/barang/", "Product Details"],
  ["/dashboard", "Dashboard"],
  ["/barang", "Inventory"],
  ["/transaksi", "Transactions"],
  ["/persetujuan", "Approval Queue"],
  ["/master", "Master Data"],
  ["/users", "Users"],
  ["/audit-log", "Audit Log"],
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
  tanggal,
  children,
}: {
  user: { name: string; role: Role };
  tanggal: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [lainnyaOpen, setLainnyaOpen] = useState(false);
  const [keluarOpen, setKeluarOpen] = useState(false);
  const [menungguPersetujuan, setMenungguPersetujuan] = useState(0);
  const navRef = useRef<HTMLElement>(null);
  const itemRefs = useRef(new Map<string, HTMLAnchorElement>());
  const [pil, setPil] = useState<{ atas: number; tinggi: number } | null>(null);

  const menu = useMemo(() => NAV_ITEMS.filter((item) => item.roles.includes(user.role)), [user.role]);
  const menuLainnya = menu.filter((item) => !MOBILE_PRIMARY.some((primary) => primary.href === item.href));
  const aktif = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const judul = PAGE_TITLE.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? "VeriStok";

  /** Pil aktif meluncur ke posisi item aktif tanpa berkedip. */
  useLayoutEffectKlien(() => {
    const nav = navRef.current;
    if (!nav) return;

    const ukur = () => {
      const target = menu.find((item) => aktif(item.href));
      const el = target ? itemRefs.current.get(target.href) : undefined;
      const posisi = el ? { atas: el.offsetTop, tinggi: el.offsetHeight } : null;
      setPil((sekarang) =>
        sekarang?.atas === posisi?.atas && sekarang?.tinggi === posisi?.tinggi ? sekarang : posisi,
      );
    };

    ukur();
    const pengamat = new ResizeObserver(ukur);
    pengamat.observe(nav);
    return () => pengamat.disconnect();
  }, [menu, pathname]);

  useEffect(() => {
    if (user.role === "STAFF") return;
    let batal = false;

    const loadMenunggu = () => {
      apiFetch<{ meta: { total: number } }>("/api/v1/transactions?status=PENDING&page=1&pageSize=1")
        .then((res) => {
          if (!batal) setMenungguPersetujuan(res.meta.total);
        })
        .catch(() => undefined);
    };

    loadMenunggu();
    // Badge harus menyusut begitu pengajuan disetujui dari halaman lain.
    window.addEventListener(EVENT_ANTREAN_BERUBAH, loadMenunggu);
    return () => {
      batal = true;
      window.removeEventListener(EVENT_ANTREAN_BERUBAH, loadMenunggu);
    };
  }, [user.role, pathname]);

  async function logout() {
    setKeluarOpen(false);
    await apiFetch<void>("/api/v1/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background lg:flex-row">
      {/* Sidebar desktop */}
      <aside className="hidden w-60 shrink-0 flex-col justify-between bg-sidebar text-on-sidebar lg:sticky lg:top-0 lg:flex lg:h-dvh">
        <div>
          <div className="flex h-20 items-center gap-3 border-b border-sidebar-hover px-5">
            <Image
              src="/logo.svg"
              alt="Logo VeriStok"
              width={44}
              height={44}
              unoptimized
              className="size-11 shrink-0 rounded-md bg-background object-cover"
            />
            <div className="flex flex-col">
              <span className="font-headline text-title-md leading-tight text-on-sidebar">VeriStok</span>
              <span className="font-body text-label-sm text-sidebar-muted">Inventaris Gudang</span>
            </div>
          </div>

          <nav
            ref={navRef}
            aria-label="Navigasi Utama"
            className="relative flex flex-col gap-1 py-3 pl-3"
          >
            {pil ? (
              <span
                aria-hidden="true"
                className="sidebar-pill"
                style={{ transform: `translateY(${pil.atas}px)`, height: `${pil.tinggi}px` }}
              />
            ) : null}

            {menu.map((item) => {
              const Icon = item.icon;
              const isActive = aktif(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  ref={(el) => {
                    if (el) itemRefs.current.set(item.href, el);
                    else itemRefs.current.delete(item.href);
                  }}
                  aria-current={isActive ? "page" : undefined}
                  className={
                    isActive
                      ? "relative z-30 flex min-h-[44px] items-center gap-3 rounded-l-full pl-3.5 pr-4 font-label text-label-lg text-on-surface transition-colors duration-state-change"
                      : "relative z-10 flex min-h-[44px] items-center gap-3 rounded-l-full pl-3.5 pr-4 font-label text-label-md text-sidebar-muted transition-colors duration-state-change hover:text-on-sidebar"
                  }
                >
                  <Icon className={`size-5 shrink-0 ${isActive ? "text-primary" : ""}`} aria-hidden="true" />
                  <span className="flex-1 whitespace-nowrap">{item.label}</span>
                  {item.href === "/persetujuan" && menungguPersetujuan > 0 && (
                    <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-warning px-1.5 font-mono text-mono-sm tabular-nums text-on-warning">
                      {menungguPersetujuan}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-sidebar-hover p-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary font-label text-label-sm text-on-primary">
              {inisial(user.name)}
            </span>
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-label text-label-md text-on-sidebar">{user.name}</span>
              <span className="font-body text-label-sm text-sidebar-muted">{ROLE_LABEL[user.role]}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setKeluarOpen(true)}
            aria-label="Keluar dari sistem"
            className="inline-flex size-9 items-center justify-center rounded text-sidebar-muted transition-colors duration-state-change hover:bg-sidebar-hover hover:text-on-sidebar"
          >
            <LogOut className="size-4" aria-hidden="true" />
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar desktop */}
        <header className="hidden h-20 items-center justify-between gap-4 border-b border-border bg-surface px-6 lg:flex lg:px-8">
          <h1 className="font-headline text-headline-lg text-on-surface">{judul}</h1>
          <p className="font-body text-body-sm tabular-nums text-secondary-text">{tanggal}</p>
        </header>

        {/* Header ponsel */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3.5 lg:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <Image
              src="/logo.svg"
              alt="Logo VeriStok"
              width={40}
              height={40}
              unoptimized
              className="size-10 shrink-0 rounded-md border border-border bg-background object-cover"
            />
            <div className="flex min-w-0 flex-col">
              <h1 className="font-headline text-title-md leading-tight text-on-surface">{judul}</h1>
              <span className="truncate font-body text-label-sm text-secondary-text">
                {user.name} · {ROLE_LABEL[user.role]}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setKeluarOpen(true)}
            aria-label="Keluar dari sistem"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded border border-border bg-surface-muted text-on-surface transition-colors duration-state-change hover:bg-background"
          >
            <LogOut className="size-4" aria-hidden="true" />
          </button>
        </header>

        <main className="flex-1 p-5 pb-28 lg:p-6 lg:pb-6">{children}</main>
      </div>

      {/* Navbar bawah ponsel */}
      <nav
        aria-label="Navigasi Bawah"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 gap-1 border-t border-border bg-surface px-2 py-1.5 lg:hidden"
      >
        {MOBILE_PRIMARY.map((item) => {
          const Icon = item.icon;
          const isActive = aktif(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={
                isActive
                  ? "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded bg-primary-soft font-label text-label-sm text-primary"
                  : "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded font-label text-label-sm text-secondary-text transition-colors duration-state-change hover:bg-surface-muted"
              }
            >
              <Icon className="size-5" aria-hidden="true" />
              {item.labelPendek ?? item.label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setLainnyaOpen(true)}
          className="flex min-h-11 flex-col items-center justify-center gap-0.5 rounded font-label text-label-sm text-secondary-text transition-colors duration-state-change hover:bg-surface-muted"
        >
          <Menu className="size-5" aria-hidden="true" />
          More
        </button>
      </nav>

      <Dialog open={lainnyaOpen} onOpenChange={setLainnyaOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>More</DialogTitle>
            <DialogDescription>Menu yang tersedia untuk role {ROLE_LABEL[user.role]}.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1">
            {menuLainnya.length === 0 ? (
              <p className="font-body text-body-sm text-secondary-text">
                Tidak ada menu tambahan untuk role ini.
              </p>
            ) : (
              menuLainnya.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setLainnyaOpen(false)}
                    className="flex min-h-11 items-center gap-3 rounded px-3.5 font-label text-label-md text-on-surface transition-colors duration-state-change hover:bg-surface-muted"
                  >
                    <Icon className="size-5 shrink-0" aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Konfirmasi keluar: jangan keluar langsung agar draf form tidak hilang. */}
      <Dialog open={keluarOpen} onOpenChange={setKeluarOpen}>
        <DialogContent showCloseButton={false} className="flex max-w-md flex-col gap-4 rounded-xl p-6">
          <header className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
                <LogOut className="size-5" aria-hidden="true" />
              </span>
              <DialogTitle className="font-headline text-headline-md text-on-surface">End Session?</DialogTitle>
            </div>
            <button
              type="button"
              onClick={() => setKeluarOpen(false)}
              aria-label="Close dialog"
              className="inline-flex size-10 shrink-0 items-center justify-center rounded text-secondary-text transition-colors duration-state-change hover:bg-surface-muted"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </header>

          <DialogDescription className="sr-only">
            You will be signed out of VeriStok and need to sign in again to continue working.
          </DialogDescription>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-muted p-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary font-label text-label-sm text-on-primary">
                {inisial(user.name)}
              </span>
              <div className="flex min-w-0 flex-col">
                <span className="truncate font-label text-label-md text-on-surface">{user.name}</span>
                <span className="font-body text-label-sm text-secondary-text">{ROLE_LABEL[user.role]}</span>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-success-border bg-success-soft px-2.5 py-0.5 font-label text-label-sm text-on-success-soft">
              <span className="size-1.5 rounded-full bg-success" />
              Active
            </span>
          </div>

          {menungguPersetujuan > 0 ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-warning-border bg-warning-soft/70 p-3.5">
              <Clock className="mt-0.5 size-4 shrink-0 text-on-warning-soft" aria-hidden="true" />
              <p className="font-body text-body-sm text-on-warning-soft">
                You still have <strong>{menungguPersetujuan} approval request{menungguPersetujuan === 1 ? "" : "s"}</strong>{" "}
                waiting for your review before this session ends.
              </p>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-lg border border-border bg-surface-muted p-3.5">
              <SquareCheckBig className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
              <p className="font-body text-body-sm text-secondary-text">
                No approval requests are waiting for your review.
              </p>
            </div>
          )}

          <DialogFooter className="gap-3">
            <Button variant="outline" onClick={() => setKeluarOpen(false)}>
              Stay Signed In
            </Button>
            <Button variant="destructive" className="px-5" onClick={() => void logout()}>
              <LogOut className="size-4" aria-hidden="true" />
              Log Out Now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
