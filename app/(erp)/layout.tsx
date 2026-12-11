import Link from "next/link";
import { Suspense } from "react";
import { Sidebar } from "@/components/sidebar";
import { getSession, ROLE_LABEL } from "@/lib/auth";
import { logout } from "../login/actions";

async function UserBox() {
  const s = await getSession();
  if (!s) return null;
  return (
    <div className="flex items-center gap-3">
      <div className="text-right leading-tight">
        <div className="text-[13px] font-medium">{s.name}</div>
        <div className="text-[11.5px] text-muted">{ROLE_LABEL[s.role] ?? s.role}</div>
      </div>
      <form action={logout}>
        <button className="btn btn-sm">Keluar</button>
      </form>
    </div>
  );
}

function Brand() {
  return (
    <Link href="/" className="block px-5 py-4">
      <div className="text-[14px] font-semibold tracking-tight">PT Megah Abadi</div>
      <div className="mt-0.5 text-[11.5px] text-muted">ERP · ChokDee × JAPUNDA</div>
    </Link>
  );
}

export default function ErpLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 overflow-y-auto border-r border-line bg-panel lg:block">
        <div className="border-b border-line">
          <Brand />
        </div>
        <Sidebar />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-4 border-b border-line bg-panel/95 px-6 backdrop-blur">
          <details className="relative lg:hidden">
            <summary className="btn btn-sm cursor-pointer list-none">Menu</summary>
            <div className="absolute top-9 left-0 max-h-[75vh] w-72 overflow-y-auto rounded-md border border-line bg-panel shadow-lg">
              <Sidebar />
            </div>
          </details>
          <div className="hidden text-[12.5px] text-muted lg:block">
            Prototype ERP manufaktur perhiasan emas &amp; perak · basis data bersama MM, PP, SD, FI
          </div>
          <Suspense fallback={<div className="h-8 w-40" />}>
            <UserBox />
          </Suspense>
        </header>
        <main className="w-full max-w-[1440px] flex-1 px-6 py-6">{children}</main>
      </div>
    </div>
  );
}
