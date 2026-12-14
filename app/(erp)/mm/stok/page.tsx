import type { Metadata } from "next";
import Link from "next/link";
import { q } from "@/lib/db";
import { idr, n, date } from "@/lib/fmt";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Stok & lot/serial" };

type Row = {
  id: number; code: string; name: string; mtype: string; base_uom: string; uom2: string | null; reorder_point: number;
  rm: number; wip: number; fg: number; mkt: number; cb1: number; evt: number; total: number; carat: number; value: number;
};

const TYPES = [["", "Semua"], ["RM", "Bahan baku (RM)"], ["SC", "Komponen & batu (SC)"], ["FG", "Barang jadi (FG)"]];

export default async function StokPage({ searchParams }: PageProps<"/mm/stok">) {
  const sp = await searchParams;
  const t = typeof sp.t === "string" ? sp.t : "";
  const search = typeof sp.q === "string" ? sp.q.trim() : "";

  const rows = await q<Row>(
    `select m.id, m.code, m.name, m.mtype, m.base_uom, m.uom2, m.reorder_point,
       ${["WH-RM:rm", "WH-WIP:wip", "WH-FG:fg", "WH-MKT:mkt", "WH-MKT-CB1:cb1", "WH-MKT-EVT:evt"]
         .map((x) => {
           const [loc, a] = x.split(":");
           return `coalesce(sum(case when l.location_code='${loc}' then (case when m.base_uom='gr' then l.weight_gr else l.qty end) end),0)::float8 ${a}`;
         })
         .join(",\n")},
       coalesce(sum(case when m.base_uom='gr' then l.weight_gr else l.qty end),0)::float8 total,
       coalesce(sum(l.carat),0)::float8 carat,
       coalesce(sum((case when m.base_uom='gr' then l.weight_gr else l.qty end) * l.unit_cost),0)::float8 value
     from material m
     left join lot l on l.material_id=m.id and l.status in ('AVAILABLE','RESERVED')
     where ($1 = '' or m.mtype = $1)
     group by m.id order by m.mtype desc, m.code`,
    [t],
  );

  const lots = await q<{ id: number; code: string; mcode: string; mname: string; location_code: string; qty: number; weight_gr: number; carat: number; kadar: number | null; status: string; source_doc: string | null; received_at: string; base_uom: string; unit_cost: number }>(
    `select l.*, m.code mcode, m.name mname, m.base_uom from lot l join material m on m.id=l.material_id
     where l.status in ('AVAILABLE','RESERVED') and ($1 = '' or m.mtype = $1)
       and ($2 = '' or l.code ilike '%'||$2||'%' or m.code ilike '%'||$2||'%' or m.name ilike '%'||$2||'%')
     order by m.mtype desc, m.code, l.received_at limit 200`,
    [t, search],
  );

  const totalValue = rows.reduce((s, r) => s + Number(r.value), 0);

  return (
    <>
      <PageHeader
        module="MM · Inventory Management"
        tcode="MB52"
        title="Stok & lot/serial"
        desc="Saldo stok real-time per lokasi. Logam dihitung dalam gram, batu dalam butir dan karat (dual UOM), barang jadi per nomor serial."
      >
        <Link href="/mm/transfer" className="btn">Transfer stok</Link>
        <Link href="/mm/opname" className="btn">Stock opname</Link>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {TYPES.map(([k, label]) => (
          <Link key={k} href={k ? `/mm/stok?t=${k}` : "/mm/stok"} className={`btn btn-sm ${t === k ? "btn-primary" : ""}`}>
            {label}
          </Link>
        ))}
        <span className="ml-auto text-[13px] text-muted">Nilai persediaan: <b className="text-ink">{idr(totalValue)}</b></span>
      </div>

      <Card title="Saldo per material dan lokasi" flush>
        <table className="tbl">
          <thead>
            <tr>
              <th>Material</th>
              <th className="r">Gudang RM</th>
              <th className="r">WIP</th>
              <th className="r">Gudang FG</th>
              <th className="r">Toko pusat</th>
              <th className="r">Cabang SBY</th>
              <th className="r">Event</th>
              <th className="r">Total</th>
              <th className="r">Nilai</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const low = r.mtype !== "FG" && Number(r.reorder_point) > 0 && Number(r.rm) < Number(r.reorder_point);
              const cell = (v: number) => (Number(v) ? n(v) : <span className="text-faint">–</span>);
              return (
                <tr key={r.id}>
                  <td>
                    <div className="code">{r.code}</div>
                    <div className="text-[12px] text-muted">
                      {r.name}
                      {low && <> · <Badge tone="bad">di bawah ROP {n(r.reorder_point, r.base_uom)}</Badge></>}
                    </div>
                  </td>
                  <td className="r">{cell(r.rm)}</td>
                  <td className="r">{cell(r.wip)}</td>
                  <td className="r">{cell(r.fg)}</td>
                  <td className="r">{cell(r.mkt)}</td>
                  <td className="r">{cell(r.cb1)}</td>
                  <td className="r">{cell(r.evt)}</td>
                  <td className="r font-medium">
                    {n(r.total, r.base_uom)}
                    {r.uom2 && Number(r.carat) > 0 && <div className="text-[12px] font-normal text-muted">{n(r.carat, r.uom2)}</div>}
                  </td>
                  <td className="r">{idr(r.value)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      <Card
        className="mt-4"
        title="Lot dan nomor serial aktif"
        aside={
          <form className="flex items-center gap-2">
            {t && <input type="hidden" name="t" value={t} />}
            <input name="q" defaultValue={search} placeholder="Scan / ketik LT-, SN-, atau kode material" className="inp inp-sm w-72" />
            <button className="btn btn-sm">Cari</button>
          </form>
        }
        flush
      >
        {lots.length === 0 ? (
          <Empty>Tidak ada lot yang cocok.</Empty>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Lot / serial</th>
                <th>Material</th>
                <th>Lokasi</th>
                <th className="r">Qty</th>
                <th className="r">Berat</th>
                <th className="r">Karat</th>
                <th className="r">Kadar</th>
                <th className="r">Harga pokok</th>
                <th>Asal</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {lots.map((l) => (
                <tr key={l.id}>
                  <td>
                    {l.code.startsWith("SN") ? (
                      <Link href={`/sd/telusur?sn=${l.code}`} className="code link">{l.code}</Link>
                    ) : (
                      <span className="code">{l.code}</span>
                    )}
                  </td>
                  <td>
                    <div className="code">{l.mcode}</div>
                    <div className="text-[12px] text-muted">{l.mname}</div>
                  </td>
                  <td className="code">{l.location_code}</td>
                  <td className="r">{Number(l.qty) ? n(l.qty) : "–"}</td>
                  <td className="r">{Number(l.weight_gr) ? n(l.weight_gr, "g") : "–"}</td>
                  <td className="r">{Number(l.carat) ? n(l.carat, "ct") : "–"}</td>
                  <td className="r">{l.kadar ? `${n(l.kadar)}%` : "–"}</td>
                  <td className="r">{idr(l.unit_cost)}<span className="text-muted">/{l.base_uom === "gr" ? "g" : "pcs"}</span></td>
                  <td className="text-[12px] text-muted">
                    <span className="code">{l.source_doc}</span> · {date(l.received_at)}
                  </td>
                  <td><Badge s={l.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
