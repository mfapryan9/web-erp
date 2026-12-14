import Link from "next/link";
import { Suspense } from "react";
import { Sidebar } from "@/components/sidebar";
import { getSession, ROLE_LABEL } from "@/lib/auth";
import { logout } from "../login/actions";

/** Profil + tombol keluar: di dasar sidebar (desktop) atau di header (layar kecil). */
async function UserBox({ dark }: { dark?: boolean }) {
  const s = await getSession();
  if (!s) return null;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="grid size-10 shrink-0 place-items-center rounded-full bg-lime text-[14px] font-semibold text-forest" aria-hidden>
        {s.name.charAt(0)}
      </div>
      <div className="min-w-0 flex-1 leading-tight" title={`${s.name} · ${ROLE_LABEL[s.role] ?? s.role}`}>
        <div className={`truncate text-[14px] font-semibold ${dark ? "text-white" : ""}`}>{s.name}</div>
        <div className={`truncate text-[13px] ${dark ? "text-on-dark-muted" : "text-muted"}`}>{ROLE_LABEL[s.role] ?? s.role}</div>
      </div>
      <form action={logout}>
        {dark ? (
          // Ikon saja di sidebar agar nama & peran tidak terpotong.
          <button aria-label="Keluar" title="Keluar" className="grid size-9 place-items-center rounded-full text-on-dark-muted hover:bg-white/6 hover:text-white">
            <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <path d="m16 17 5-5-5-5M21 12H9" />
            </svg>
          </button>
        ) : (
          <button className="btn btn-sm">Keluar</button>
        )}
      </form>
    </div>
  );
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-3 rounded-[10px]">
      <span className="grid size-6 shrink-0 place-items-center rounded-md bg-lime text-[12px] font-bold text-forest" aria-hidden>M</span>
      <span className="leading-tight">
        <span className="block text-[18px] font-medium text-white">PT Megah Abadi</span>
        <span className="block text-[12px] text-on-dark-muted">ERP · ChokDee × JAPUNDA</span>
      </span>
    </Link>
  );
}

export default function ErpLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen">
      <aside className="on-dark no-print sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col bg-forest lg:flex">
        <div className="px-6 pt-8 pb-6">
          <Brand />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Sidebar />
        </div>
        <div className="border-t border-white/12 px-6 py-5">
          <Suspense fallback={<div className="h-10" />}>
            <UserBox dark />
          </Suspense>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 flex h-[60px] items-center justify-between gap-4 border-b border-divider bg-panel px-4 md:h-[72px] md:px-6">
          <details className="group relative lg:hidden">
            <summary className="btn btn-sm cursor-pointer list-none" aria-label="Buka menu navigasi">Menu</summary>
            <div className="on-dark fixed top-[60px] bottom-0 left-0 z-30 w-[280px] max-w-[85vw] overflow-y-auto bg-forest pt-6 shadow-[var(--shadow-popover)] md:top-[72px]">
              <div className="px-6 pb-2"><Brand /></div>
              <Sidebar />
            </div>
          </details>
          <div className="hidden text-[13px] text-muted lg:block">
            Prototype ERP manufaktur perhiasan emas &amp; perak · basis data bersama MM, PP, SD, FI
          </div>
          <div className="lg:hidden">
            <Suspense fallback={<div className="h-10 w-40" />}>
              <UserBox />
            </Suspense>
          </div>
        </header>
        <main className="w-full max-w-[1440px] flex-1 px-4 py-6 md:px-6">{children}</main>
      </div>
    </div>
  );
}
