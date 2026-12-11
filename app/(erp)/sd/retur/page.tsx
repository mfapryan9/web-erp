import type { Metadata } from "next";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { datetime, idr } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Card, Empty, Field, IntTag, PageHeader } from "@/components/ui";
import { returnSerial } from "../actions";

export const metadata: Metadata = { title: "Retur penjualan" };

export default async function ReturPage() {
  await connection();
  const rows = await q<{ id: number; no: string; amount: number; reason: string | null; user_name: string; created_at: string; sn: string; so_no: string; cname: string; mcode: string }>(
    `select r.*, l.code sn, so.no so_no, c.name cname, m.code mcode from sales_return r join so_line sl on sl.id=r.so_line_id
     join lot l on l.id=sl.lot_id join sales_order so on so.id=sl.so_id join customer c on c.id=so.customer_id join material m on m.id=sl.material_id
     order by r.id desc limit 100`);

  return (
    <>
      <PageHeader
        module="SD · Returns & Credit Memo"
        tcode="VA01 (RE) / VF01"
        title="Retur penjualan"
        desc={<>Retur dicatat dengan memindai serial. Stok dikembalikan ke lokasi penjualan lewat MM (<IntTag code="INT-04" />), nota kredit membentuk jurnal retur, dan harga pokoknya dikembalikan ke persediaan barang jadi.</>}
      />
      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        <Card title="Nota kredit" flush>
          {rows.length === 0 ? (
            <Empty>Belum ada retur.</Empty>
          ) : (
            <table className="tbl">
              <thead><tr><th>No. CM</th><th>Serial</th><th>SO / pelanggan</th><th>Alasan</th><th className="r">Nilai</th><th>Petugas</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="code">{r.no}</td>
                    <td><div className="code">{r.sn}</div><div className="code text-[11px] text-muted">{r.mcode}</div></td>
                    <td><div className="code">{r.so_no}</div><div className="text-[12px] text-muted">{r.cname}</div></td>
                    <td className="text-[12.5px]">{r.reason ?? "–"}</td>
                    <td className="r">{idr(r.amount)}</td>
                    <td className="text-[12px] text-muted">{r.user_name} · {datetime(r.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="Terima retur">
          <ActionForm action={returnSerial} submit="Proses retur" confirm="Proses retur untuk serial ini?">
            <Field label="Scan serial FG"><input name="serial" className="inp font-mono uppercase" placeholder="SN-000001" required /></Field>
            <Field label="Alasan retur"><input name="reason" className="inp" placeholder="Ukuran tidak sesuai" /></Field>
          </ActionForm>
          <p className="mt-3 border-t border-line pt-3 text-[12px] text-muted">
            Jika faktur masih terbuka, nilai retur mengurangi piutang. Jika sudah lunas, dana dikembalikan tunai.
          </p>
        </Card>
      </div>
    </>
  );
}
