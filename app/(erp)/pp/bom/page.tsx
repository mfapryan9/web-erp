import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { date, n, pct } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { createBOM } from "../actions";

export const metadata: Metadata = { title: "BOM berbasis berat" };

export default async function BomPage() {
  await connection();
  const [boms, fgs, comps] = await Promise.all([
    q<{ id: number; version: number; status: string; shrink_pct: number; note: string | null; created_at: string; mcode: string; mname: string; family: string; metal_g: number; stone_ct: number; items: number }>(
      `select b.*, m.code mcode, m.name mname, m.family,
         coalesce(sum(case when c.base_uom='gr' then bi.qty end),0)::float8 metal_g,
         coalesce(sum(bi.carat),0)::float8 stone_ct, count(bi.id)::int items
       from bom b join material m on m.id=b.material_id left join bom_item bi on bi.bom_id=b.id left join material c on c.id=bi.component_id
       group by b.id, m.id order by m.code, b.version desc`),
    q<{ id: number; code: string; name: string }>("select id, code, name from material where mtype='FG' order by code"),
    q<{ id: number; code: string; name: string; base_uom: string }>("select id, code, name, base_uom from material where mtype in ('RM','SC') and category <> 'SCRAP' order by code"),
  ]);

  return (
    <>
      <PageHeader
        module="PP · Basic Data"
        tcode="CS01 / CS03"
        title="Bill of materials berbasis berat"
        desc="Berat FG dihitung dari komposisi komponen: berat logam ditambah berat batu (1 karat = 0,2 gram). Produk baru dibuat sebagai BOM sampel, diproduksi lewat SPK sampel, lalu berat aktualnya dipakai untuk menetapkan BOM aktif."
      />

      <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
        <Card title="Daftar BOM" flush>
          <table className="tbl">
            <thead>
              <tr>
                <th>Produk</th>
                <th>Versi</th>
                <th className="r">Logam</th>
                <th className="r">Batu</th>
                <th className="r">Berat FG</th>
                <th className="r">Susut</th>
                <th className="r">Kebutuhan logam</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {boms.map((b) => {
                const fgW = Number(b.metal_g) + Number(b.stone_ct) * 0.2;
                return (
                  <tr key={b.id}>
                    <td>
                      <Link href={`/pp/bom/${b.id}`} className="code link">{b.mcode}</Link>
                      <div className="text-[12px] text-muted">{b.mname}</div>
                    </td>
                    <td>
                      v{b.version}
                      <div className="text-[11.5px] text-faint">{date(b.created_at)}</div>
                    </td>
                    <td className="r">{n(b.metal_g, "g")}</td>
                    <td className="r">{Number(b.stone_ct) ? n(b.stone_ct, "ct") : "–"}</td>
                    <td className="r font-medium">{n(fgW.toFixed(3), "g")}</td>
                    <td className="r">{pct(b.shrink_pct)}</td>
                    <td className="r">{n((Number(b.metal_g) * (1 + Number(b.shrink_pct) / 100)).toFixed(3), "g")}</td>
                    <td><Badge s={b.status} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>

        <Card title="BOM sampel baru">
          <ActionForm action={createBOM} submit="Simpan BOM sampel">
            <Field label="Produk FG">
              <select name="material_id" className="inp">
                {fgs.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}
              </select>
            </Field>
            <Field label="Toleransi susut (%)" hint="Ditambahkan pada kebutuhan logam saat MRP dan issue material">
              <input name="shrink_pct" className="inp" defaultValue="3" inputMode="decimal" />
            </Field>
            <div>
              <span className="lbl">Komponen per 1 pcs FG</span>
              <div className="space-y-2">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="grid grid-cols-[1fr_72px_64px] gap-2">
                    <select name="component_id" className="inp" defaultValue={i === 0 ? comps[0]?.id : ""}>
                      <option value="">–</option>
                      {comps.map((c) => <option key={c.id} value={c.id}>{c.code} ({c.base_uom})</option>)}
                    </select>
                    <input name="qty" className="inp" placeholder="qty" inputMode="decimal" />
                    <input name="carat" className="inp" placeholder="ct" inputMode="decimal" />
                  </div>
                ))}
              </div>
              <p className="mt-1.5 text-[11.5px] text-faint">Logam diisi gram, batu dan komponen diisi pcs. Kolom ct untuk total karat batu.</p>
            </div>
            <Field label="Catatan desain">
              <input name="note" className="inp" />
            </Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
