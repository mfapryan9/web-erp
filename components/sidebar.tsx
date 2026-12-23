"use client";

import Link from "next/link";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { menuFor } from "./nav";

function Nav({ path, role }: { path: string; role?: string | null }) {
  const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));

  return (
    <nav className="flex flex-col pb-6" aria-label="Menu modul">
      {menuFor(role).map((g, gi) => (
        <div key={g.key} className={gi ? "mt-4 border-t border-white/12 pt-4" : ""}>
          <div className="mb-2 flex items-baseline justify-between px-6">
            <span className="text-[12px] leading-4 font-medium tracking-[0.08em] text-on-dark-muted uppercase">{g.title}</span>
            {g.owner && <span className="text-[11px] text-on-dark-muted">{g.owner}</span>}
          </div>
          <ul>
            {g.items.map((it) => {
              const on = active(it.href);
              const Icon = it.icon;
              return (
                <li key={it.href} className="relative">
                  {on && <span className="absolute top-1/2 left-0 h-8 w-1 -translate-y-1/2 rounded-r bg-lime" aria-hidden />}
                  <Link
                    href={it.href}
                    aria-current={on ? "page" : undefined}
                    className={`mx-3 flex min-h-10 items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-[14px] ${
                      on ? "bg-white/8 font-medium text-white" : "text-white/80 hover:bg-white/6 hover:text-white"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <Icon className={`size-[18px] shrink-0 ${on ? "text-lime" : "text-on-dark-muted"}`} strokeWidth={1.75} aria-hidden />
                      <span className="truncate">{it.label}</span>
                    </span>
                    {it.tcode && <span className={`font-mono text-[11px] ${on ? "text-lime" : "text-on-dark-muted"}`}>{it.tcode}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function ActiveNav({ role }: { role?: string | null }) {
  return <Nav path={usePathname()} role={role} />;
}

/** Menu modul. Penanda halaman aktif dibaca dari URL setelah halaman tampil. */
export function Sidebar({ role }: { role?: string | null }) {
  return (
    <Suspense fallback={<Nav path="" role={role} />}>
      <ActiveNav role={role} />
    </Suspense>
  );
}
