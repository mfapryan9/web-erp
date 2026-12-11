"use client";

import Link from "next/link";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { NAV } from "./nav";

function Nav({ path }: { path: string }) {
  const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));

  return (
    <nav className="flex flex-col gap-5 px-3 py-4 text-[13px]">
      {NAV.map((g) => (
        <div key={g.key}>
          <div className="mb-1 flex items-baseline justify-between px-2">
            <span className="text-[11px] font-semibold tracking-wider text-faint uppercase">{g.title}</span>
            {g.owner && <span className="text-[10.5px] text-faint">{g.owner}</span>}
          </div>
          <ul>
            {g.items.map((it) => {
              const on = active(it.href);
              return (
                <li key={it.href}>
                  <Link
                    href={it.href}
                    className={`flex items-center justify-between gap-2 rounded px-2 py-[5px] ${
                      on ? "bg-accent-soft font-medium text-accent" : "text-ink/85 hover:bg-paper"
                    }`}
                  >
                    <span className="truncate">{it.label}</span>
                    {it.tcode && <span className={`font-mono text-[10.5px] ${on ? "text-accent/70" : "text-faint"}`}>{it.tcode}</span>}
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

function ActiveNav() {
  return <Nav path={usePathname()} />;
}

/** Menu modul. Penanda halaman aktif dibaca dari URL setelah halaman tampil. */
export function Sidebar() {
  return (
    <Suspense fallback={<Nav path="" />}>
      <ActiveNav />
    </Suspense>
  );
}
