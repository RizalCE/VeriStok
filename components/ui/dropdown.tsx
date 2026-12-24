"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export type OpsiDropdown = {
  value: string;
  label: string;
  /** Angka yang ditampilkan di kanan opsi (mis. jumlah barang per kategori). */
  count?: number | string;
};

/**
 * Dropdown kustom sesuai desain VeriStok: tombol pemicu + menu listbox
 * yang membesar di bawahnya, bukan select bawaan browser.
 */
export function Dropdown({
  id,
  value,
  onChange,
  opsi,
  label,
  variant = "panel",
  align = "left",
  className = "",
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  opsi: OpsiDropdown[];
  /** Label aksesibilitas untuk daftar opsi. */
  label: string;
  variant?: "panel" | "pill";
  align?: "left" | "right";
  className?: string;
}) {
  const [terbuka, setTerbuka] = useState(false);
  const wadah = useRef<HTMLDivElement>(null);

  const terpilih = opsi.find((item) => item.value === value);

  useEffect(() => {
    if (!terbuka) return;

    function tutupKlikLuar(event: MouseEvent) {
      if (wadah.current && !wadah.current.contains(event.target as Node)) setTerbuka(false);
    }
    function tutupKlikEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setTerbuka(false);
    }

    document.addEventListener("mousedown", tutupKlikLuar);
    document.addEventListener("keydown", tutupKlikEscape);
    return () => {
      document.removeEventListener("mousedown", tutupKlikLuar);
      document.removeEventListener("keydown", tutupKlikEscape);
    };
  }, [terbuka]);

  const pemicu =
    variant === "pill"
      ? "inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-muted px-3 py-1 font-label text-label-sm text-on-surface transition-colors duration-state-change hover:bg-background"
      : "flex min-h-[44px] w-full items-center justify-between gap-2 rounded-md border border-border bg-surface-muted px-3 py-2 font-body text-body-sm text-on-surface transition-colors duration-state-change hover:bg-background";

  return (
    <div ref={wadah} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={terbuka}
        aria-label={label}
        onClick={() => setTerbuka((value) => !value)}
        className={`${pemicu} ${terbuka ? "border-accent ring-2 ring-accent/20" : ""}`}
      >
        <span className="truncate">{terpilih?.label ?? "Pilih..."}</span>
        <ChevronDown
          className={`size-3.5 shrink-0 text-secondary-text transition-transform duration-state-change ${terbuka ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {terbuka ? (
        <div
          role="listbox"
          aria-label={label}
          className={`absolute z-20 mt-1.5 max-h-56 overflow-y-auto rounded-md border border-border bg-surface py-1 shadow-lg ${
            align === "right" ? (variant === "pill" ? "right-0 w-36" : "right-0 w-44") : "left-0 right-0"
          }`}
        >
          {opsi.map((item) => {
            const dipilih = item.value === value;
            return (
              <button
                key={item.value}
                type="button"
                role="option"
                aria-selected={dipilih}
                onClick={() => {
                  onChange(item.value);
                  setTerbuka(false);
                }}
                className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left font-label text-label-sm transition-colors duration-state-change ${
                  dipilih
                    ? "bg-primary-soft/60 text-primary"
                    : "text-on-surface hover:bg-surface-muted"
                }`}
              >
                <span className="truncate">{item.label}</span>
                {item.count !== undefined ? (
                  <span className="shrink-0 font-mono text-mono-sm tabular-nums text-secondary-text">{item.count}</span>
                ) : (
                  <Check
                    className={`size-3.5 shrink-0 ${dipilih ? "text-primary" : "opacity-0"}`}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
