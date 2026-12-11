import type { Metadata } from "next";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { datetime } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Empty, Field, IntTag, PageHeader } from "@/components/ui";
import { executeTransfer, requestTransfer } from "../actions";

export const metadata: Metadata = { title: "Transfer stok" };

export default async function TransferPage() {
  await connection();
  const [rows, fgs, locs, avail] = await Promise.all([
    q<{ id: number; no: string; mcode: string; mname: string; qty: number; from_loc: string; to_loc: string; status: string; requested_by: string; done_by: string | null; moved_serials: string | null; created_at: string }>(
      `select tr.*, m.code mcode, m.name mname from transfer_req tr join material m on m.id=tr.material_id
       order by (tr.status='REQUESTED') desc, tr.id desc limit 50`),
    q<{ id: number; code: string; name: string }>("select id, code, name from material where mtype='FG' order by code"),
    q<{ code: string; name: string }>("select code, name from location where code in ('WH-FG','WH-MKT','WH-MKT-CB1','WH-MKT-EVT') order by code"),
    q<{ material_id: number; location_code: string; c: number }>(
      "select material_id, location_code, count(*)::int c from lot where status='AVAILABLE' group by 1,2"),
  ]);
  const stock = (m: number, l: string) => avail.find((a) => a.material_id === m && a.location_code === l)?.c ?? 0;

  return (
    <>
      <PageHeader
        module="MM · Inventory Management"
        tcode="MB1B"
        title="Transfer stok ke toko, cabang, dan event"
        desc={<>Toko, cabang, atau tim event mengajukan permintaan dari modul SD (<IntTag code="INT-05" />). Gudang menjalankannya: serial FG dipilih FIFO, lokasi asal berkurang, lokasi tujuan bertambah.</>}
      />
      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        <Card title="Permintaan transfer" flush>
          {rows.length === 0 ? (
            <Empty>Belum ada permintaan transfer.</Empty>
          ) : (
            <table className="tbl">
              <thead>
                <tr><th>No.</th><th>Produk</th><th className="r">Qty</th><th>Dari → ke</th><th>Status</th><th /></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="code">{r.no}</div>
                      <div className="text-[11.5px] text-faint">{r.requested_by} · {datetime(r.created_at)}</div>
                    </td>
                    <td>
                      <div className="code">{r.mcode}</div>
                      <div className="text-[12px] text-muted">{r.mname}</div>
                    </td>
                    <td className="r">{r.qty} pcs</td>
                    <td className="code">{r.from_loc} → {r.to_loc}</td>
                    <td>
                      <Badge s={r.status} />
                      {r.moved_serials && <div className="code mt-0.5 text-[11px] text-muted">{r.moved_serials}</div>}
                    </td>
                    <td className="text-right">
                      {r.status === "REQUESTED" && (
                        <ActionForm action={executeTransfer} submit="Jalankan transfer" variant="inline">
                          <input type="hidden" name="id" value={r.id} />
                        </ActionForm>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Ajukan permintaan (SD)">
          <ActionForm action={requestTransfer} submit="Kirim permintaan">
            <Field label="Produk FG">
              <select name="material_id" className="inp">
                {fgs.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code} · {m.name} (FG {stock(m.id, "WH-FG")}, toko {stock(m.id, "WH-MKT")})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Jumlah (pcs)">
              <input name="qty" className="inp" defaultValue={1} inputMode="numeric" required />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Dari">
                <select name="from_loc" className="inp" defaultValue="WH-FG">
                  {locs.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
                </select>
              </Field>
              <Field label="Ke">
                <select name="to_loc" className="inp" defaultValue="WH-MKT">
                  {locs.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
                </select>
              </Field>
            </div>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
