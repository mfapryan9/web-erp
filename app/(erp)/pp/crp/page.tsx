import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { date, n, today } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, PageHeader } from "@/components/ui";
import { rescheduleSPK } from "../actions";

export const metadata: Metadata = { title: "Kapasitas (CRP)" };

export default async function CrpPage() {
  await connection();
  const t = today();
  const [wcs, spks] = await Promise.all([
    q<{ code: string; name: string; capacity_min_per_day: number; load: number }>(
      `select w.code, w.name, w.capacity_min_per_day,
         coalesce((select sum(o.planned_min) from spk_op o join spk s on s.id=o.spk_id
                   where o.wc_code=w.code and o.status='PENDING' and s.status in ('RELEASED','IN_PROGRESS','QC')),0)
         + coalesce((select sum(r.std_min_per_unit * s.qty) from spk s join material m on m.id=s.material_id
                   join routing r on r.family=m.family where r.wc_code=w.code and s.status='PLANNED'),0) load
       from work_center w order by w.code`),
    q<{ id: number; no: string; mcode: string; qty: number; status: string; due: string; due_date: string; so_no: string | null; minutes: number }>(
      `select s.id, s.no, m.code mcode, s.qty, s.status, s.due_date, to_char(s.due_date,'YYYY-MM-DD') due, so.no so_no,
         case when s.status='PLANNED'
           then (select coalesce(sum(r.std_min_per_unit),0) from routing r where r.family=m.family) * s.qty
           else (select coalesce(sum(o.planned_min),0) from spk_op o where o.spk_id=s.id and o.status='PENDING') end::float8 minutes
       from spk s join material m on m.id=s.material_id left join sales_order so on so.id=s.so_id
       where s.status <> 'CLOSED' order by s.due_date`),
  ]);

  const lastDue = spks.reduce((m, s) => (s.due > m ? s.due : m), t);
  const calDays = Math.max(1, Math.round((Date.parse(lastDue) - Date.parse(t)) / 864e5) + 1);
  const workDays = Math.max(1, Math.round((calDays * 6) / 7));

  return (
    <>
      <PageHeader
        module="PP · Capacity Planning"
        tcode="CM01 / CM21"
        title="Perencanaan kapasitas work center"
        desc={`Beban dari operasi SPK yang belum selesai dibandingkan kapasitas sampai jatuh tempo SPK terakhir (${date(lastDue)}, ±${workDays} hari kerja). Jika beban melebihi kapasitas, PPIC menggeser jadwal SPK.`}
      />

      <Card title="Beban vs kapasitas" flush>
        <table className="tbl">
          <thead>
            <tr><th>Work center</th><th className="r">Beban</th><th className="r">Kapasitas horizon</th><th className="w-[40%]">Utilisasi</th><th className="r">Hari kerja dibutuhkan</th></tr>
          </thead>
          <tbody>
            {wcs.map((w) => {
              const cap = w.capacity_min_per_day * workDays;
              const u = cap ? (Number(w.load) / cap) * 100 : 0;
              const color = u > 100 ? "bg-bad" : u > 80 ? "bg-warn" : "bg-accent";
              return (
                <tr key={w.code}>
                  <td><span className="code">{w.code}</span> <span className="text-muted">{w.name}</span></td>
                  <td className="r">{n(Math.round(Number(w.load)))} mnt</td>
                  <td className="r">{n(cap)} mnt</td>
                  <td>
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 rounded bg-line">
                        <div className={`h-2 rounded ${color}`} style={{ width: `${Math.min(100, u)}%` }} />
                      </div>
                      <span className={`w-14 text-right tabular-nums ${u > 100 ? "font-semibold text-bad" : ""}`}>{u.toFixed(0)}%</span>
                    </div>
                  </td>
                  <td className="r">{n((Number(w.load) / w.capacity_min_per_day).toFixed(1))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      <Card className="mt-4" title="Jadwal SPK aktif" flush>
        <table className="tbl">
          <thead><tr><th>SPK</th><th>Produk</th><th className="r">Qty</th><th className="r">Sisa beban</th><th>Status</th><th>Jatuh tempo</th><th>Jadwal ulang</th></tr></thead>
          <tbody>
            {spks.map((s) => (
              <tr key={s.id}>
                <td>
                  <Link href={`/pp/spk/${s.id}`} className="code link">{s.no}</Link>
                  {s.so_no && <div className="code text-[11px] text-muted">{s.so_no}</div>}
                </td>
                <td className="code">{s.mcode}</td>
                <td className="r">{s.qty}</td>
                <td className="r">{n(Math.round(s.minutes))} mnt</td>
                <td><Badge s={s.status} /></td>
                <td className={s.due < t ? "font-medium text-bad" : ""}>{date(s.due_date)}</td>
                <td>
                  <ActionForm action={rescheduleSPK} submit="Geser" variant="inline" tone="default">
                    <input type="hidden" name="id" value={s.id} />
                    <input type="date" name="due_date" defaultValue={s.due} className="inp inp-sm w-36" />
                  </ActionForm>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
