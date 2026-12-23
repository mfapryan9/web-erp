"use client";

import { useEffect, useRef, useState } from "react";
import { Sidebar } from "./sidebar";

/** Drawer navigasi untuk layar < lg. Desktop memakai sidebar tetap di layout. */
export function MobileNav({ brand, role }: { brand: React.ReactNode; role?: string | null }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = () => {
      setOpen(false);
      button.current?.focus();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close();
      if (e.key !== "Tab") return;
      // Fokus berputar di antara tombol Menu dan isi drawer; halaman belakang tidak terjangkau.
      const items = [button.current, ...(panel.current?.querySelectorAll<HTMLElement>("a, button") ?? [])].filter(Boolean) as HTMLElement[];
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : i === items.length - 1 ? 0 : i + 1;
      e.preventDefault();
      items[next]?.focus();
    };
    // Layar melebar ke desktop (mis. tablet diputar): drawer tersembunyi, jadi tutup agar scroll tidak terkunci.
    const desktop = matchMedia("(min-width: 1024px)");
    const onResize = () => desktop.matches && setOpen(false);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    desktop.addEventListener("change", onResize);
    panel.current?.querySelector<HTMLElement>("a")?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
      desktop.removeEventListener("change", onResize);
    };
  }, [open]);

  return (
    <div className="lg:hidden">
      <button
        ref={button}
        type="button"
        className="btn btn-sm"
        aria-expanded={open}
        aria-controls="mobile-nav"
        aria-label={open ? "Tutup menu navigasi" : "Buka menu navigasi"}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? "Tutup" : "Menu"}
      </button>
      {open && (
        <>
          <div className="fixed inset-x-0 top-[60px] bottom-0 z-30 bg-forest/45 md:top-[72px]" aria-hidden onClick={() => setOpen(false)} />
          <div
            id="mobile-nav"
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label="Menu navigasi"
            className="on-dark fixed top-[60px] bottom-0 left-0 z-40 w-[280px] max-w-[85vw] overflow-y-auto bg-forest pt-6 shadow-[var(--shadow-popover)] md:top-[72px]"
            // Tutup setelah memilih menu.
            onClick={(e) => (e.target as HTMLElement).closest("a") && setOpen(false)}
          >
            <div className="px-6 pb-2">{brand}</div>
            <Sidebar role={role} />
          </div>
        </>
      )}
    </div>
  );
}
