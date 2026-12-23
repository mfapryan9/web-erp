import type { Metadata } from "next";
import { q } from "@/lib/db";
import { idr, n } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Card, Field, PageHeader, Tabs } from "@/components/ui";
import { createMaterial, updateROP } from "../actions";

export const metadata: Metadata = { title: "Master material" };

export default async function MaterialPage({ searchParams }: PageProps<"/master/material">) {
  const sp = await searchParams;
  const t = typeof sp.t === "string" ? sp.t : "";
  const rows = await q<{ id: number; code: string; name: string; mtype: string; category: string | null; family: string | null; metal: string | null; kadar: number | null; base_uom: string; uom2: string | null; tracking: string; lead_time_days: number; reorder_point: number; reorder_qty: number; std_cost: number; ongkos: number; stone_price: number }>(
    "select * from material where ($1='' or mtype=$1) order by mtype desc, code", [t]);

  return (
    <>
      <PageHeader
        module="Master Data · MM"
        tcode="MM01 / MM03"
        title="Master material"
        desc="Material RM, SC, dan FG dengan kode otomatis berdasarkan tipe, logam, dan kadar. Batu memakai dua satuan (butir dan karat); barang jadi dilacak per nomor serial."
      />
      <Tabs
        className="mb-4"
        items={[["", "Semua"], ["RM", "Bahan baku (RM)"], ["SC", "Batu & komponen (SC)"], ["FG", "Barang jadi (FG)"]].map(([k, l]) => ({
          href: k ? `/master/material?t=${k}` : "/master/material", label: l, on: t === k,
        }))}
      />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <Card title={`${rows.length} material`} flush>
          <table className="tbl">
            <thead><tr><th>Kode</th><th>Kategori</th><th>Kadar</th><th>UOM</th><th>Tracking</th><th className="r">Harga std / ongkos</th><th>Reorder point · qty pesan</th></tr></thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td><div className="code">{m.code}</div><div className="text-[12px] text-muted">{m.name}</div></td>
                  <td className="text-[13px]">{m.category ?? "–"}</td>
                  <td>{m.kadar ? `${m.metal} ${n(m.kadar)}%` : "–"}</td>
                  <td className="code">{m.base_uom}{m.uom2 && ` + ${m.uom2}`}</td>
                  <td className="text-[13px]">{m.tracking === "SERIAL" ? "Serial (SN-)" : "Lot (LT-)"}</td>
                  <td className="r">
                    {m.mtype === "FG" ? <>ongkos {idr(m.ongkos)}{Number(m.stone_price) > 0 && <div className="text-[12px] text-muted">batu {idr(m.stone_price)}</div>}</> : <>{idr(m.std_cost)}/{m.base_uom}</>}
                  </td>
                  <td>
                    {m.mtype !== "FG" && m.category !== "SCRAP" ? (
                      <ActionForm action={updateROP} submit="Simpan" variant="inline" tone="default">
                        <input type="hidden" name="id" value={m.id} />
                        <input name="reorder_point" defaultValue={m.reorder_point} className="inp inp-sm w-20 text-right" inputMode="decimal" />
                        <input name="reorder_qty" defaultValue={m.reorder_qty} className="inp inp-sm w-20 text-right" inputMode="decimal" />
                      </ActionForm>
                    ) : <span className="text-faint">–</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="Material baru">
          <ActionForm action={createMaterial} submit="Buat material">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tipe">
                <select name="mtype" className="inp">
                  <option value="RM">RM · bahan baku</option>
                  <option value="SC">SC · batu/komponen</option>
                  <option value="FG">FG · barang jadi</option>
                </select>
              </Field>
              <Field label="Kategori / family">
                <select name="category" className="inp">
                  <option value="">Logam (RM)</option>
                  <option value="BATU">Batu</option>
                  <option value="KOMPONEN">Komponen</option>
                  <option value="CINCIN">Cincin</option>
                  <option value="ANTING">Anting</option>
                  <option value="KALUNG">Kalung</option>
                  <option value="GELANG">Gelang</option>
                </select>
              </Field>
            </div>
            <Field label="Nama"><input name="name" className="inp" required placeholder="Cincin Kawin Doff 18K" /></Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Logam">
                <select name="metal" className="inp"><option value="AU">Emas</option><option value="AG">Perak</option><option value="">–</option></select>
              </Field>
              <Field label="Kadar %"><input name="kadar" className="inp" defaultValue="75" inputMode="decimal" /></Field>
              <Field label="Jenis batu"><input name="stone" className="inp" placeholder="ZRC" /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Harga std"><input name="std_cost" className="inp" inputMode="numeric" /></Field>
              <Field label="Ongkos FG"><input name="ongkos" className="inp" inputMode="numeric" /></Field>
              <Field label="Harga batu FG"><input name="stone_price" className="inp" inputMode="numeric" /></Field>
              <Field label="Diskon FG"><input name="discount" className="inp" inputMode="numeric" /></Field>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Lead time"><input name="lead_time_days" className="inp" defaultValue="7" inputMode="numeric" /></Field>
              <Field label="ROP"><input name="reorder_point" className="inp" inputMode="decimal" /></Field>
              <Field label="Qty pesan"><input name="reorder_qty" className="inp" inputMode="decimal" /></Field>
            </div>
            <p className="text-[12px] text-muted">Kode dibuat sistem, contoh RM-AU-750-0002 atau FG-CIN-AU750-0003.</p>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
