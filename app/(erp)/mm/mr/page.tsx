import type { Metadata } from "next";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { date, n } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { cancelMR, createMR, processMR, runROP } from "../actions";

export const metadata: Metadata = { title: "Material request" };

export default async function MRPage() {
  await connection();
  const [rows, mats] = await Promise.all([
    q<{ id: number; no: string; mcode: string; mname: string; base_uom: string; qty: number; source: string; spk_no: string | null; need_date: string | null; status: string; note: string | null; created_by: string; created_at: string }>(
      `select mr.*, m.code mcode, m.name mname, m.base_uom, s.no spk_no from material_request mr
       join material m on m.id=mr.material_id left join spk s on s.id=mr.spk_id
       order by (mr.status='OPEN') desc, mr.id desc limit 100`),
    q<{ id: number; code: string; name: string; base_uom: string }>(
      "select id, code, name, base_uom from material where mtype in ('RM','SC') and active order by code"),
  ]);

  return (
    <>
      <PageHeader
        module="MM · Material Requirement"
        tcode="MD04"
        title="Material request"
        desc="Kebutuhan material dari hasil MRP, reorder point, atau permintaan manual. Saat diproses, sistem memeriksa stok gudang: jika cukup MR tertutup stok, jika kurang dibuatkan PR untuk kekurangannya."
      >
        <ActionForm action={runROP} submit="Cek reorder point sekarang" tone="default" variant="inline" />
      </PageHeader>

      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        <Card title="Daftar material request" flush>
          {rows.length === 0 ? (
            <Empty>Belum ada MR.</Empty>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>No. MR</th>
                  <th>Material</th>
                  <th className="r">Jumlah</th>
                  <th>Sumber</th>
                  <th>Dibutuhkan</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="code">{r.no}</div>
                      <div className="text-[11.5px] text-faint">{r.created_by} · {date(r.created_at)}</div>
                    </td>
                    <td>
                      <div className="code">{r.mcode}</div>
                      <div className="text-[12px] text-muted">{r.mname}</div>
                      {r.note && <div className="text-[11.5px] text-faint">{r.note}</div>}
                    </td>
                    <td className="r">{n(r.qty, r.base_uom)}</td>
                    <td>
                      <Badge tone={r.source === "MRP" ? "info" : r.source === "ROP" ? "warn" : "neutral"}>{r.source}</Badge>
                      {r.spk_no && <div className="code mt-0.5 text-muted">{r.spk_no}</div>}
                    </td>
                    <td>{date(r.need_date)}</td>
                    <td><Badge s={r.status} /></td>
                    <td className="text-right">
                      {r.status === "OPEN" && (
                        <div className="flex justify-end gap-1.5">
                          <ActionForm action={processMR} submit="Proses" variant="inline">
                            <input type="hidden" name="id" value={r.id} />
                          </ActionForm>
                          <ActionForm action={cancelMR} submit="Batal" variant="inline" tone="danger">
                            <input type="hidden" name="id" value={r.id} />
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

        <Card title="MR manual">
          <ActionForm action={createMR} submit="Buat MR">
            <Field label="Material">
              <select name="material_id" className="inp" required>
                {mats.map((m) => (
                  <option key={m.id} value={m.id}>{m.code} · {m.name} ({m.base_uom})</option>
                ))}
              </select>
            </Field>
            <Field label="Jumlah (satuan dasar)">
              <input name="qty" className="inp" inputMode="decimal" required />
            </Field>
            <Field label="Tanggal dibutuhkan">
              <input name="need_date" type="date" className="inp" />
            </Field>
            <Field label="Catatan">
              <input name="note" className="inp" />
            </Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
