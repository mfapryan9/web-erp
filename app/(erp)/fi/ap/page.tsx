import type { Metadata } from "next";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { date, idr, n } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Empty, IntTag, PageHeader } from "@/components/ui";
import { payVendor, postVendorInvoice } from "../actions";

export const metadata: Metadata = { title: "Hutang & 3-way match" };

export default async function APPage() {
  await connection();
  const [grs, vis] = await Promise.all([
    q<{ id: number; no: string; po_no: string; vname: string; mcode: string; base_uom: string; qty: number; po_qty: number; price: number; value: number; created_at: string }>(
      `select gr.*, po.no po_no, po.qty po_qty, po.price, v.name vname, m.code mcode, m.base_uom from goods_receipt gr
       join purchase_order po on po.id=gr.po_id join vendor v on v.id=po.vendor_id join material m on m.id=po.material_id
       where gr.qc='PASS' and not gr.invoiced order by gr.id`),
    q<{ id: number; no: string; vendor_inv_no: string; vname: string; po_no: string; gr_no: string; amount: number; variance: number; status: string; due_date: string }>(
      `select vi.*, v.name vname, po.no po_no, gr.no gr_no from vendor_invoice vi join vendor v on v.id=vi.vendor_id
       join purchase_order po on po.id=vi.po_id join goods_receipt gr on gr.id=vi.gr_id order by (vi.status='POSTED') desc, vi.due_date`),
  ]);
  const owed = vis.filter((v) => v.status === "POSTED").reduce((s, v) => s + Number(v.amount), 0);

  return (
    <>
      <PageHeader
        module="FI · Accounts Payable"
        tcode="MIRO / F-53 / FBL1N"
        title="Hutang vendor & 3-way matching"
        desc={<>Data PO dan GR dari MM (<IntTag code="INT-07" />) dicocokkan dengan tagihan vendor. Tagihan dengan selisih di atas 1% ditahan; yang cocok dicatat sebagai hutang dan dibayar sesuai jatuh tempo.</>}
      />

      <Card title="GR menunggu tagihan vendor" aside={`${grs.length} dokumen`} flush>
        {grs.length === 0 ? (
          <Empty>Semua GR sudah ditagihkan.</Empty>
        ) : (
          <table className="tbl">
            <thead><tr><th>PO</th><th>GR</th><th>Vendor</th><th className="r">Qty PO / GR</th><th className="r">Harga PO</th><th className="r">Nilai GR</th><th>Input tagihan vendor</th></tr></thead>
            <tbody>
              {grs.map((g) => (
                <tr key={g.id}>
                  <td className="code">{g.po_no}</td>
                  <td className="code">{g.no}<div className="text-[11px] text-muted">{date(g.created_at)}</div></td>
                  <td>{g.vname}<div className="code text-[11px] text-muted">{g.mcode}</div></td>
                  <td className="r">{n(g.po_qty)} / {n(g.qty, g.base_uom)}</td>
                  <td className="r">{idr(g.price)}</td>
                  <td className="r font-medium">{idr(g.value)}</td>
                  <td>
                    <ActionForm action={postVendorInvoice} submit="Cocokkan & posting" variant="inline">
                      <input type="hidden" name="gr_id" value={g.id} />
                      <input name="vendor_inv_no" className="inp inp-sm w-28" placeholder="No. tagihan" required />
                      <input name="amount" className="inp inp-sm w-32 text-right" defaultValue={Math.round(g.value)} inputMode="numeric" />
                    </ActionForm>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card className="mt-4" title="Tagihan vendor" aside={`Hutang terbuka ${idr(owed)}`} flush>
        {vis.length === 0 ? (
          <Empty>Belum ada tagihan vendor.</Empty>
        ) : (
          <table className="tbl">
            <thead><tr><th>No.</th><th>Tagihan vendor</th><th>Vendor</th><th>PO / GR</th><th className="r">Nilai</th><th className="r">Selisih harga</th><th>Jatuh tempo</th><th>Status</th><th /></tr></thead>
            <tbody>
              {vis.map((v) => (
                <tr key={v.id}>
                  <td className="code">{v.no}</td>
                  <td className="code">{v.vendor_inv_no}</td>
                  <td>{v.vname}</td>
                  <td className="code text-[12px]">{v.po_no} / {v.gr_no}</td>
                  <td className="r">{idr(v.amount)}</td>
                  <td className="r">{Number(v.variance) ? idr(v.variance) : "–"}</td>
                  <td>{date(v.due_date)}</td>
                  <td><Badge s={v.status} /></td>
                  <td className="text-right">
                    {v.status === "POSTED" && (
                      <ActionForm action={payVendor} submit="Bayar" variant="inline" confirm={`Bayar ${v.vendor_inv_no} dari rekening bank?`}>
                        <input type="hidden" name="id" value={v.id} />
                      </ActionForm>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
