"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { CircleCheck, Info, TriangleAlert, X } from "lucide-react";

type VarianToast = "sukses" | "info" | "gagal";

type ToastItem = {
  id: number;
  judul: string;
  pesan?: string;
  varian: VarianToast;
};

type ToastApi = {
  /** Menampilkan notifikasi mengambang di pojok kanan bawah. */
  tampil: (toast: Omit<ToastItem, "id">) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

const VARIAN: Record<
  VarianToast,
  { kelas: string; ikon: typeof CircleCheck; warnaIkon: string }
> = {
  sukses: {
    kelas: "border-success-border",
    ikon: CircleCheck,
    warnaIkon: "bg-success-soft text-success",
  },
  info: {
    kelas: "border-border",
    ikon: Info,
    warnaIkon: "bg-primary-soft text-primary",
  },
  gagal: {
    kelas: "border-danger-border",
    ikon: TriangleAlert,
    warnaIkon: "bg-danger-soft text-danger",
  },
};

function ToastItemView({
  item,
  tutup,
}: {
  item: ToastItem;
  tutup: () => void;
}) {
  useEffect(() => {
    const timer = setTimeout(tutup, 4000);
    return () => clearTimeout(timer);
  }, [tutup]);

  const varian = VARIAN[item.varian];
  const Ikon = varian.ikon;

  return (
    <div
      role="status"
      className={`pointer-events-auto flex w-full items-start gap-3 rounded-lg border bg-surface p-4 shadow-xl ${varian.kelas}`}
    >
      <span
        className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full ${varian.warnaIkon}`}
      >
        <Ikon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-label text-label-md text-on-surface">{item.judul}</p>
        {item.pesan ? (
          <p className="font-body text-body-sm text-secondary-text">{item.pesan}</p>
        ) : null}
      </div>
      <button
        type="button"
        onClick={tutup}
        aria-label="Tutup notifikasi"
        className="inline-flex size-8 shrink-0 items-center justify-center rounded text-secondary-text transition-colors duration-state-change hover:bg-surface-muted"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

/** Provider notifikasi global; pasang sekali di root layout. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const tutup = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const tampil = useCallback((toast: Omit<ToastItem, "id">) => {
    setItems((current) => [...current, { ...toast, id: Date.now() + current.length }]);
  }, []);

  const api = useMemo<ToastApi>(() => ({ tampil }), [tampil]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed right-6 bottom-6 z-50 flex w-full max-w-[380px] flex-col gap-2">
        {items.map((item) => (
          <ToastItemView key={item.id} item={item} tutup={() => tutup(item.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** Notifikasi global; tanpa provider pemanggil tidak melakukan apa-apa. */
export function useToast(): ToastApi {
  return useContext(ToastContext) ?? { tampil: () => undefined };
}
