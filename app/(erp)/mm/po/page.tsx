import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { CalendarClock, CircleAlert, Coins, ShoppingCart } from "lucide-react";
import { q } from "@/lib/db";
import { date, idr, n, today } from "@/lib/fmt";
import { Badge, Card, Empty, PageHeader, Stat } from "@/components/ui";

export const metadata: Metadata = { title: "Purchase order" };

export default async function POPage() {
  await connection();
  const t = today();
  const rows = await q<{
    id: number; no: string; pr_no: string | null; vname: string; mcode: string; mname: string; base_uom: string;
    qty: number; received_qty: number; price: number; due_date: string; due: string; status: string; created_at: string;
  }>(
    `select po.*, to_char(po.due_date,'YYYY-MM-DD') due, pr.no pr_no, v.name vname, m.code mcode, m.name mname, m.base_uom
     from purchase_order po join vendor v on v.id=po.vendor_id join material m on m.id=po.material_id
     left join purchase_req pr on pr.id=po.pr_id
     order by (po.status in ('OPEN','PARTIAL')) desc, po.due_date`,
  );
  const open = rows.filter((r) => ["OPEN", "PARTIAL"].includes(r.status));
  const late = open.filter((r) => r.due < t);
  const soon = open.filter((r) => r.due >= t && r.due <= new Date(Date.parse(t) + 3 * 864e5).toISOString().slice(0, 10));
  const openValue = open.reduce((s, r) => s + (Number(r.qty) - Number(r.received_qty)) * Number(r.price), 0);

  return (
    <>
      <PageHeader
        module="MM · Purchasing"
        tcode="ME21N / ME2M"
        title="Purchase order"
        desc="Pemantauan PO: open, partial, complete, dan terlambat. PO yang jatuh tempo dalam 3 hari diberi peringatan agar keterlambatan vendor terdeteksi sebelum material dibutuhkan."
      >
        <Link href="/mm/pr" className="btn">Buat dari PR</Link>
        <Link href="/mm/gr" className="btn btn-primary">Terima barang (GR)</Link>
      </PageHeader>

      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={ShoppingCart} label="PO terbuka" value={open.length} />
        <Stat icon={CircleAlert} iconTone="red" label="Terlambat dari vendor" value={late.length} tone={late.length ? "bad" : undefined} />
        <Stat icon={CalendarClock} iconTone="orange" label="Jatuh tempo ≤ 3 hari" value={soon.length} tone={soon.length ? "warn" : undefined} />
        <Stat icon={Coins} iconTone="lime" label="Nilai belum diterima" value={idr(openValue)} />
      </div>

      <Card title="Daftar PO" flush>
        {rows.length === 0 ? (
          <Empty>Belum ada PO.</Empty>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>No. PO</th>
                <th>Vendor</th>
                <th>Material</th>
                <th className="r">Dipesan</th>
                <th className="r">Diterima</th>
                <th className="r">Harga satuan</th>
                <th className="r">Nilai</th>
                <th>Jatuh tempo</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const isOpen = ["OPEN", "PARTIAL"].includes(r.status);
                const isLate = isOpen && r.due < t;
                const pctRecv = Math.min(100, (Number(r.received_qty) / Number(r.qty)) * 100);
                return (
                  <tr key={r.id}>
                    <td>
                      <div className="code">{r.no}</div>
                      <div className="text-[12px] text-muted">{r.pr_no ?? "–"} · {date(r.created_at)}</div>
                    </td>
                    <td>{r.vname}</td>
                    <td>
                      <div className="code">{r.mcode}</div>
                      <div className="text-[12px] text-muted">{r.mname}</div>
                    </td>
                    <td className="r">{n(r.qty, r.base_uom)}</td>
                    <td className="r">
                      {n(r.received_qty)}
                      <div className="mt-1 ml-auto h-1 w-16 rounded bg-line">
                        <div className="h-1 rounded bg-accent" style={{ width: `${pctRecv}%` }} />
                      </div>
                    </td>
                    <td className="r">{idr(r.price)}</td>
                    <td className="r">{idr(Number(r.qty) * Number(r.price))}</td>
                    <td className={isLate ? "font-medium text-bad" : ""}>{date(r.due_date)}</td>
                    <td className="space-x-1">
                      <Badge s={r.status} />
                      {isLate && <Badge s="LATE" />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
