import type { Metadata } from "next";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { date, datetime, idr, n } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Empty, Field, IntTag, PageHeader } from "@/components/ui";
import { postGR } from "../actions";

export const metadata: Metadata = { title: "Goods receipt" };

export default async function GRPage() {
  await connection();
  const [open, hist] = await Promise.all([
    q<{ id: number; no: string; vname: string; mcode: string; mname: string; base_uom: string; uom2: string | null; qty: number; received_qty: number; price: number; due_date: string }>(
      `select po.id, po.no, po.qty, po.received_qty, po.price, po.due_date, v.name vname, m.code mcode, m.name mname, m.base_uom, m.uom2
       from purchase_order po join vendor v on v.id=po.vendor_id join material m on m.id=po.material_id
       where po.status in ('OPEN','PARTIAL') order by po.due_date`),
    q<{ id: number; no: string; po_no: string; mcode: string; base_uom: string; qty: number; carat: number; qc: string; qc_note: string | null; lot_code: string | null; value: number; user_name: string; created_at: string }>(
      `select gr.*, po.no po_no, m.code mcode, m.base_uom, l.code lot_code from goods_receipt gr
       join purchase_order po on po.id=gr.po_id join material m on m.id=po.material_id left join lot l on l.id=gr.lot_id
       order by gr.id desc limit 50`),
  ]);

  return (
    <>
      <PageHeader
        module="MM · Inventory Management"
        tcode="MIGO"
        title="Goods receipt & QC incoming"
        desc={
          <>
            Gudang memindai PO, menimbang barang, lalu mencatat hasil QC. Barang yang lolos langsung diberi nomor lot dan menambah stok;
            nilai persediaan dan data PO/GR dikirim ke FI (<IntTag code="INT-06" /> <IntTag code="INT-07" />). Barang yang gagal QC diretur ke vendor.
          </>
        }
      />

      <Card title="PO menunggu penerimaan" aside={`${open.length} PO`} flush>
        {open.length === 0 ? (
          <Empty>Tidak ada PO terbuka.</Empty>
        ) : (
          <div className="divide-y divide-line">
            {open.map((p) => {
              const sisa = Number(p.qty) - Number(p.received_qty);
              return (
                <div key={p.id} className="grid gap-4 px-4 py-4 lg:grid-cols-[260px_1fr]">
                  <div>
                    <div className="code text-[13px] font-medium">{p.no}</div>
                    <div className="text-[12.5px]">{p.vname}</div>
                    <div className="mt-1 text-[12px] text-muted">
                      <span className="code">{p.mcode}</span> · {p.mname}
                    </div>
                    <div className="mt-1 text-[12px] text-muted">
                      Sisa {n(sisa, p.base_uom)} · {idr(p.price)}/{p.base_uom} · jatuh tempo {date(p.due_date)}
                    </div>
                  </div>
                  <ActionForm action={postGR} submit="Posting GR">
                    <input type="hidden" name="po_id" value={p.id} />
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                      <Field label={p.base_uom === "gr" ? "Berat ditimbang (g)" : "Jumlah diterima (pcs)"}>
                        <input name="qty" className="inp" defaultValue={sisa} inputMode="decimal" required />
                      </Field>
                      {p.uom2 === "ct" && (
                        <Field label="Total karat (ct)">
                          <input name="carat" className="inp" inputMode="decimal" placeholder="0,00" />
                        </Field>
                      )}
                      <Field label="Hasil QC incoming">
                        <select name="qc" className="inp">
                          <option value="PASS">Lulus</option>
                          <option value="FAIL">Gagal, retur ke vendor</option>
                        </select>
                      </Field>
                      <Field label="Catatan QC">
                        <input name="qc_note" className="inp" placeholder="Kadar sesuai, kemasan utuh" />
                      </Field>
                    </div>
                  </ActionForm>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card className="mt-5" title="Riwayat goods receipt" flush>
        {hist.length === 0 ? (
          <Empty>Belum ada penerimaan.</Empty>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>No. GR</th>
                <th>PO</th>
                <th>Material</th>
                <th className="r">Diterima</th>
                <th>QC</th>
                <th>Lot</th>
                <th className="r">Nilai</th>
                <th>Petugas</th>
              </tr>
            </thead>
            <tbody>
              {hist.map((g) => (
                <tr key={g.id}>
                  <td className="code">{g.no}</td>
                  <td className="code">{g.po_no}</td>
                  <td className="code">{g.mcode}</td>
                  <td className="r">
                    {n(g.qty, g.base_uom)}
                    {Number(g.carat) > 0 && <div className="text-[11.5px] text-muted">{n(g.carat, "ct")}</div>}
                  </td>
                  <td>
                    <Badge s={g.qc} />
                    {g.qc_note && <div className="text-[11.5px] text-faint">{g.qc_note}</div>}
                  </td>
                  <td className="code">{g.lot_code ?? "–"}</td>
                  <td className="r">{idr(g.value)}</td>
                  <td className="text-[12px] text-muted">{g.user_name} · {datetime(g.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
