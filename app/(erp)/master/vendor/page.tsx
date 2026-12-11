import type { Metadata } from "next";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { idr } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Card, Field, PageHeader } from "@/components/ui";
import { createVendor } from "../actions";

export const metadata: Metadata = { title: "Vendor" };

export default async function VendorPage() {
  await connection();
  const [rows, prices] = await Promise.all([
    q<{ id: number; code: string; name: string; contact: string | null; lead_time_days: number; po: number; late: number; owed: number }>(
      `select v.*, (select count(*) from purchase_order po where po.vendor_id=v.id)::int po,
         (select count(*) from purchase_order po where po.vendor_id=v.id and po.status in ('OPEN','PARTIAL') and po.due_date < current_date)::int late,
         coalesce((select sum(amount-paid) from vendor_invoice vi where vi.vendor_id=v.id and vi.status='POSTED'),0)::float8 owed
       from vendor v order by v.code`),
    q<{ vendor_id: number; code: string; price: number; updated_at: string }>(
      "select vp.vendor_id, m.code, vp.price, vp.updated_at from vendor_price vp join material m on m.id=vp.material_id order by m.code"),
  ]);

  return (
    <>
      <PageHeader module="Master Data · MM" tcode="XK01 / ME1L" title="Vendor" desc="Data vendor beserta lead time dan harga terakhir per material, dipakai purchasing saat memilih vendor untuk PO." />
      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        <Card title="Daftar vendor" flush>
          <table className="tbl">
            <thead><tr><th>Vendor</th><th className="r">Lead time</th><th>Harga terakhir</th><th className="r">PO</th><th className="r">Terlambat</th><th className="r">Hutang</th></tr></thead>
            <tbody>
              {rows.map((v) => (
                <tr key={v.id}>
                  <td><span className="code text-muted">{v.code}</span> {v.name}{v.contact && <div className="text-[12px] text-muted">{v.contact}</div>}</td>
                  <td className="r">{v.lead_time_days} hari</td>
                  <td className="text-[12px]">
                    {prices.filter((p) => p.vendor_id === v.id).map((p) => (
                      <div key={p.code}><span className="code">{p.code}</span> {idr(p.price)}</div>
                    ))}
                  </td>
                  <td className="r">{v.po}</td>
                  <td className={`r ${v.late ? "font-semibold text-bad" : ""}`}>{v.late || "–"}</td>
                  <td className="r">{idr(v.owed)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="Vendor baru">
          <ActionForm action={createVendor} submit="Simpan vendor">
            <Field label="Nama"><input name="name" className="inp" required /></Field>
            <Field label="Kontak"><input name="contact" className="inp" /></Field>
            <Field label="Lead time (hari)"><input name="lead_time_days" className="inp" defaultValue="7" inputMode="numeric" /></Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
