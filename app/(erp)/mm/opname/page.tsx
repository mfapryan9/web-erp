import type { Metadata } from "next";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { datetime, idr, n } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Empty, Field, IntTag, PageHeader } from "@/components/ui";
import { approveCount, createCount } from "../actions";

export const metadata: Metadata = { title: "Stock opname" };

export default async function OpnamePage() {
  await connection();
  const rows = await q<{ id: number; no: string; lot_code: string; mcode: string; base_uom: string; system_qty: number; counted_qty: number; diff: number; value: number; status: string; counted_by: string; approved_by: string | null; created_at: string }>(
    `select sc.*, l.code lot_code, m.code mcode, m.base_uom from stock_count sc join lot l on l.id=sc.lot_id join material m on m.id=l.material_id
     order by (sc.status='PENDING') desc, sc.id desc limit 100`,
  );
  const totalDiff = rows.filter((r) => r.status === "POSTED").reduce((s, r) => s + Number(r.value), 0);

  return (
    <>
      <PageHeader
        module="MM · Physical Inventory"
        tcode="MI01 / MI07"
        title="Stock opname"
        desc={<>Cycle count dengan memindai lot atau serial dan menimbang ulang. Sistem menghitung selisih; adjustment baru diposting setelah disetujui manager dan membentuk jurnal selisih persediaan (<IntTag code="INT-06" />).</>}
      />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <Card title="Hasil hitung" aside={`Selisih terposting: ${idr(totalDiff)}`} flush>
          {rows.length === 0 ? (
            <Empty>Belum ada hasil hitung.</Empty>
          ) : (
            <table className="tbl">
              <thead>
                <tr><th>No.</th><th>Lot</th><th className="r">Sistem</th><th className="r">Fisik</th><th className="r">Selisih</th><th className="r">Nilai</th><th>Status</th><th /></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="code">{r.no}</div>
                      <div className="text-[12px] text-muted">{r.counted_by} · {datetime(r.created_at)}</div>
                    </td>
                    <td><div className="code">{r.lot_code}</div><div className="code text-muted">{r.mcode}</div></td>
                    <td className="r">{n(r.system_qty, r.base_uom)}</td>
                    <td className="r">{n(r.counted_qty, r.base_uom)}</td>
                    <td className={`r font-medium ${Number(r.diff) < 0 ? "text-bad" : Number(r.diff) > 0 ? "text-ok" : ""}`}>
                      {Number(r.diff) > 0 ? "+" : ""}{n(r.diff)}
                      {Number(r.system_qty) > 0 && Number(r.diff) !== 0 && (() => {
                        const p = (Math.abs(Number(r.diff)) / Number(r.system_qty)) * 100;
                        return <div className={`text-[11.5px] font-normal ${p > 0.1 ? "text-bad" : "text-muted"}`}>{p.toFixed(2).replace(".", ",")}% {p > 0.1 ? "> target 0,1%" : "≤ target 0,1%"}</div>;
                      })()}
                    </td>
                    <td className="r">{idr(r.value)}</td>
                    <td><Badge s={r.status} />{r.approved_by && <div className="text-[12px] text-muted">{r.approved_by}</div>}</td>
                    <td className="text-right">
                      {r.status === "PENDING" && (
                        <div className="flex justify-end gap-1.5">
                          <ActionForm action={approveCount} submit="Setujui" variant="inline">
                            <input type="hidden" name="id" value={r.id} />
                            <input type="hidden" name="decision" value="approve" />
                          </ActionForm>
                          <ActionForm action={approveCount} submit="Tolak" variant="inline" tone="danger">
                            <input type="hidden" name="id" value={r.id} />
                            <input type="hidden" name="decision" value="reject" />
                          </ActionForm>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Input hasil hitung">
          <ActionForm action={createCount} submit="Simpan hasil hitung">
            <Field label="Scan lot / serial" hint="Contoh: LT-000001 atau SN-000004">
              <input name="lot_code" className="inp font-mono uppercase" required />
            </Field>
            <Field label="Hasil hitung fisik" hint="Gram untuk logam, pcs untuk batu, komponen, dan FG">
              <input name="counted" className="inp" inputMode="decimal" required />
            </Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
