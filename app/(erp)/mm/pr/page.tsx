import type { Metadata } from "next";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { date, idr, n, today, addDays } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { createPO, createPR, decidePR } from "../actions";

export const metadata: Metadata = { title: "Purchase requisition" };

type PR = {
  id: number; no: string; mr_no: string | null; material_id: number; mcode: string; mname: string; base_uom: string; qty: number;
  need_date: string | null; status: string; requested_by: string; approved_by: string | null; approved_at: string | null; created_at: string; note: string | null;
};

export default async function PRPage() {
  await connection();
  const [rows, vendors, prices, mats] = await Promise.all([
    q<PR>(
      `select pr.*, mr.no mr_no, m.code mcode, m.name mname, m.base_uom from purchase_req pr
       join material m on m.id=pr.material_id left join material_request mr on mr.id=pr.mr_id
       order by case pr.status when 'PENDING' then 0 when 'APPROVED' then 1 else 2 end, pr.id desc limit 100`),
    q<{ id: number; code: string; name: string; lead_time_days: number }>("select id, code, name, lead_time_days from vendor order by code"),
    q<{ vendor_id: number; material_id: number; price: number; vname: string; lead_time_days: number }>(
      "select vp.*, v.name vname, v.lead_time_days from vendor_price vp join vendor v on v.id=vp.vendor_id"),
    q<{ id: number; code: string; name: string; base_uom: string }>("select id, code, name, base_uom from material where mtype in ('RM','SC') order by code"),
  ]);

  return (
    <>
      <PageHeader
        module="MM · Purchasing"
        tcode="ME51N"
        title="Purchase requisition"
        desc="PR dibuat dari MR yang tidak tertutup stok atau diajukan manual. Manager menyetujui di sini, lalu purchasing memilih vendor berdasarkan riwayat harga dan lead time untuk menerbitkan PO."
      />

      <div className="grid gap-4 2xl:grid-cols-[1fr_380px]">
        <Card title="Daftar PR" flush>
          {rows.length === 0 ? (
            <Empty>Belum ada PR.</Empty>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>No. PR</th>
                  <th>Material</th>
                  <th className="r">Jumlah</th>
                  <th>Dibutuhkan</th>
                  <th>Status</th>
                  <th>Tindakan</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const offers = prices.filter((p) => p.material_id === r.material_id).sort((a, b) => a.price - b.price);
                  const best = offers[0];
                  return (
                    <tr key={r.id}>
                      <td>
                        <div className="code">{r.no}</div>
                        <div className="text-[12px] text-muted">
                          {r.mr_no ? `dari ${r.mr_no}` : "manual"} · {r.requested_by}
                        </div>
                      </td>
                      <td>
                        <div className="code">{r.mcode}</div>
                        <div className="text-[12px] text-muted">{r.mname}</div>
                      </td>
                      <td className="r">{n(r.qty, r.base_uom)}</td>
                      <td>{date(r.need_date)}</td>
                      <td>
                        <Badge s={r.status} />
                        {r.approved_by && (() => {
                          // Target SMART laporan JAPUNDA: approval PR maksimal 1 hari kerja.
                          const jam = r.approved_at ? (Date.parse(r.approved_at) - Date.parse(r.created_at)) / 36e5 : null;
                          return (
                            <div className="mt-0.5 text-[12px] text-muted">
                              oleh {r.approved_by}
                              {jam !== null && jam >= 0 && (
                                <span className={jam > 24 ? "text-bad" : ""}> · {jam < 1 ? "< 1 jam" : jam < 24 ? `${Math.round(jam)} jam` : `${Math.round(jam / 24)} hari`}</span>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="min-w-72">
                        {r.status === "PENDING" && (
                          <div className="flex gap-1.5">
                            <ActionForm action={decidePR} submit="Setujui" variant="inline">
                              <input type="hidden" name="id" value={r.id} />
                              <input type="hidden" name="decision" value="approve" />
                            </ActionForm>
                            <ActionForm action={decidePR} submit="Tolak" variant="inline" tone="danger">
                              <input type="hidden" name="id" value={r.id} />
                              <input type="hidden" name="decision" value="reject" />
                            </ActionForm>
                          </div>
                        )}
                        {r.status === "APPROVED" && (
                          <ActionForm action={createPO} submit="Terbitkan PO" variant="inline" className="w-72">
                            <input type="hidden" name="pr_id" value={r.id} />
                            <div className="grid w-full grid-cols-2 gap-2">
                            <select name="vendor_id" aria-label="Vendor" className="inp inp-sm col-span-2" defaultValue={best?.vendor_id}>
                              {vendors.map((v) => {
                                const o = offers.find((p) => p.vendor_id === v.id);
                                return (
                                  <option key={v.id} value={v.id}>
                                    {v.name}{o ? ` · ${idr(o.price)}` : ""} · {v.lead_time_days} hr
                                  </option>
                                );
                              })}
                            </select>
                            <input name="price" aria-label="Harga per satuan" className="inp inp-sm" defaultValue={best?.price} placeholder="Harga/satuan" inputMode="decimal" required />
                            <input name="due_date" aria-label="Jatuh tempo" type="date" className="inp inp-sm" defaultValue={addDays(today(), best?.lead_time_days ?? 7)} required />
                            </div>
                          </ActionForm>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="PR manual">
          <ActionForm action={createPR} submit="Ajukan PR">
            <Field label="Material">
              <select name="material_id" className="inp">
                {mats.map((m) => (
                  <option key={m.id} value={m.id}>{m.code} · {m.name} ({m.base_uom})</option>
                ))}
              </select>
            </Field>
            <Field label="Jumlah">
              <input name="qty" className="inp" inputMode="decimal" required />
            </Field>
            <Field label="Tanggal dibutuhkan">
              <input name="need_date" type="date" className="inp" />
            </Field>
            <Field label="Alasan">
              <input name="note" className="inp" />
            </Field>
          </ActionForm>
          <p className="mt-4 border-t border-line pt-3 text-[12px] text-muted">
            Approval PR dilakukan akun <span className="code">manager</span>. Penerbitan PO dilakukan akun <span className="code">purchasing</span>.
          </p>
        </Card>
      </div>
    </>
  );
}
