import Link from "next/link";
import { Bell, CalendarDays, Search } from "lucide-react";
import { getSession } from "@/lib/auth";
import { tasksFor } from "@/lib/tasks";

/** Kolom pencarian dokumen. Form GET biasa, jadi tetap jalan tanpa JavaScript. */
export function SearchBox({ className = "" }: { className?: string }) {
  return (
    <form action="/cari" role="search" className={`relative ${className}`}>
      <Search className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-faint" strokeWidth={1.75} aria-hidden />
      <input
        name="q"
        type="search"
        placeholder="Cari SO, PO, SPK, serial SN-, lot LT-, material, pelanggan…"
        aria-label="Cari dokumen"
        className="inp h-10 rounded-full bg-paper pl-10 hover:bg-white focus:bg-white"
      />
    </form>
  );
}

/** Tanggal hari ini dan lonceng antrean pekerjaan sesuai peran pengguna. */
export async function TopbarStatus() {
  const s = await getSession();
  const tasks = await tasksFor(s?.role);
  const total = tasks.reduce((a, t) => a + t.count, 0);
  const tgl = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }).format(new Date());

  return (
    <div className="flex items-center gap-2">
      <span className="hidden h-10 items-center gap-2 rounded-full border border-line px-4 text-[13px] text-muted xl:inline-flex">
        <CalendarDays className="size-4" strokeWidth={1.75} aria-hidden />
        {tgl}
      </span>
      <details className="relative">
        <summary
          className="relative grid size-10 cursor-pointer list-none place-items-center rounded-full border border-line hover:bg-paper [&::-webkit-details-marker]:hidden"
          aria-label={`Antrean pekerjaan: ${total}`}
        >
          <Bell className="size-[18px]" strokeWidth={1.75} aria-hidden />
          {total > 0 && (
            <span className="absolute -top-1 -right-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-orange px-1 text-[11px] font-semibold text-forest tabular-nums">
              {total > 99 ? "99+" : total}
            </span>
          )}
        </summary>
        <div className="absolute top-12 right-0 z-30 w-80 overflow-hidden rounded-[16px] border border-line bg-panel shadow-[var(--shadow-popover)]">
          <div className="border-b border-divider px-4 py-3 text-[14px] font-medium">Perlu tindakan Anda</div>
          {tasks.length === 0 ? (
            <p className="px-4 py-6 text-[13px] text-muted">Tidak ada antrean untuk peran Anda.</p>
          ) : (
            <ul className="max-h-80 divide-y divide-divider overflow-y-auto">
              {tasks.map((t) => (
                <li key={t.label}>
                  <Link href={t.href} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px] hover:bg-paper">
                    <span>{t.label}</span>
                    <span className="rounded-full bg-lime-soft px-2 text-[12px] font-semibold text-forest tabular-nums">{t.count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>
    </div>
  );
}
