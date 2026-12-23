import type { Metadata } from "next";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { idr } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { createLocation } from "../actions";

export const metadata: Metadata = { title: "Lokasi" };

const TYPE: Record<string, string> = { WAREHOUSE: "Gudang", PRODUCTION: "Produksi", STORE: "Toko", BRANCH: "Cabang", EVENT: "Event" };

export default async function LokasiPage() {
  await connection();
  const rows = await q<{ code: string; name: string; type: string; parent: string | null; branch: string; is_sales: boolean; lots: number; value: number }>(
    `select lc.*, count(l.id)::int lots,
       coalesce(sum((case when m.base_uom='gr' then l.weight_gr else l.qty end)*l.unit_cost),0)::float8 value
     from location lc left join lot l on l.location_code=lc.code and l.status in ('AVAILABLE','RESERVED')
     left join material m on m.id=l.material_id group by lc.code order by lc.code`);

  return (
    <>
      <PageHeader module="Master Data · MM / SD" title="Lokasi gudang, toko, cabang & event" desc="Lokasi stok dipakai bersama MM dan SD. Lokasi event dicatat sebagai sub-lokasi stok marketing (WH-MKT). Kode cabang menentukan identitas cabang pada jurnal." />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <Card title="Daftar lokasi" flush>
        <table className="tbl">
          <thead><tr><th>Kode</th><th>Nama</th><th>Jenis</th><th>Induk</th><th>Cabang jurnal</th><th>Penjualan</th><th className="r">Lot aktif</th><th className="r">Nilai stok</th></tr></thead>
          <tbody>
            {rows.map((l) => (
              <tr key={l.code}>
                <td className="code">{l.code}</td>
                <td>{l.name}</td>
                <td>{TYPE[l.type] ?? l.type}</td>
                <td className="code">{l.parent ?? "–"}</td>
                <td className="code">{l.branch}</td>
                <td>{l.is_sales ? <Badge tone="ok">ya</Badge> : <span className="text-faint">–</span>}</td>
                <td className="r">{l.lots}</td>
                <td className="r">{idr(l.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card title="Lokasi baru">
        <ActionForm action={createLocation} submit="Simpan lokasi">
          <Field label="Kode" hint="Diawali WH-, contoh WH-MKT-CB2 untuk cabang kedua">
            <input name="code" className="inp font-mono uppercase" required />
          </Field>
          <Field label="Nama"><input name="name" className="inp" placeholder="Cabang Malang" required /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Jenis">
              <select name="type" className="inp" defaultValue="BRANCH">
                {Object.entries(TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="Induk">
              <select name="parent" className="inp" defaultValue="WH-MKT">
                <option value="">–</option>
                {rows.map((l) => <option key={l.code} value={l.code}>{l.code}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Kode cabang jurnal" hint="Dipakai laporan keuangan per cabang, contoh CABANG-MLG">
            <input name="branch" className="inp font-mono uppercase" list="branches" required />
            <datalist id="branches">{[...new Set(rows.map((l) => l.branch))].map((b) => <option key={b} value={b} />)}</datalist>
          </Field>
          <p className="text-[12px] text-muted">Lokasi berjenis toko, cabang, atau event otomatis bisa dipilih sebagai lokasi penjualan di sales order.</p>
        </ActionForm>
      </Card>
      </div>
    </>
  );
}
