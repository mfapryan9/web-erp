import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { q, one } from "@/lib/db";
import { date, idr, n, pct } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, PageHeader } from "@/components/ui";
import { createSampleSPK, releaseBOM } from "../../actions";

export const metadata: Metadata = { title: "Detail BOM" };

export default async function BomDetail({ params }: PageProps<"/pp/bom/[id]">) {
  const { id } = await params;
  const b = await one<{ id: number; version: number; status: string; shrink_pct: number; note: string | null; created_at: string; mcode: string; mname: string; family: string; kadar: number | null }>(
    "select b.*, m.code mcode, m.name mname, m.family, m.kadar from bom b join material m on m.id=b.material_id where b.id=$1",
    [Number(id)],
  );
  if (!b) notFound();
  const [items, routing, samples] = await Promise.all([
    q<{ id: number; qty: number; carat: number; code: string; name: string; base_uom: string; std_cost: number }>(
      "select bi.*, m.code, m.name, m.base_uom, m.std_cost from bom_item bi join material m on m.id=bi.component_id where bi.bom_id=$1 order by m.mtype, m.code",
      [b.id]),
    q<{ seq: number; op_name: string; wc_code: string; std_min_per_unit: number; wname: string }>(
      "select r.*, w.name wname from routing r join work_center w on w.code=r.wc_code where r.family=$1 order by seq", [b.family]),
    q<{ id: number; no: string; status: string; weight_out: number | null; issued_weight: number }>(
      `select s.id, s.no, s.status, s.issued_weight,
         (select o.weight_out from spk_op o where o.spk_id=s.id and o.wc_code<>'WC-QC' and o.status='DONE' order by o.seq desc limit 1) weight_out
       from spk s where s.bom_id=$1 and s.is_sample order by s.id desc`, [b.id]),
  ]);

  const metal = items.filter((i) => i.base_uom === "gr").reduce((s, i) => s + Number(i.qty), 0);
  const carat = items.reduce((s, i) => s + Number(i.carat), 0);
  const fgWeight = metal + carat * 0.2;
  const shrink = Number(b.shrink_pct);
  const pure = b.kadar ? (metal * Number(b.kadar)) / 100 : 0;
  const matCost = items.reduce((s, i) => s + Number(i.qty) * (i.base_uom === "gr" ? 1 + shrink / 100 : 1) * Number(i.std_cost), 0);
  const actual = samples.find((s) => s.weight_out);

  return (
    <>
      <PageHeader module="PP · Basic Data" tcode="CS03" title={`${b.mcode} · BOM v${b.version}`} desc={b.mname}>
        <Badge s={b.status} />
        <Link href="/pp/bom" className="btn">Kembali</Link>
      </PageHeader>

      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ["Berat logam", n(metal.toFixed(3), "g")],
          ["Berat batu", `${n(carat, "ct")} = ${n((carat * 0.2).toFixed(3), "g")}`],
          ["Berat FG teoritis", n(fgWeight.toFixed(3), "g")],
          ["Kebutuhan logam + susut " + pct(shrink), n((metal * (1 + shrink / 100)).toFixed(3), "g")],
          [`Emas murni ekuivalen (${n(b.kadar ?? 0)}%)`, n(pure.toFixed(3), "g")],
        ].map(([k, v]) => (
          <div key={k} className="card px-4 py-3">
            <div className="text-[12px] text-muted">{k}</div>
            <div className="mt-1 text-[18px] font-medium tabular-nums">{v}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Komponen per 1 pcs" aside={`Estimasi biaya material ${idr(matCost)}`} flush>
          {b.status === "SAMPLE" ? (
            <ActionForm action={releaseBOM} submit="Validasi sampel & tetapkan BOM aktif" className="p-4">
              <input type="hidden" name="bom_id" value={b.id} />
              <table className="tbl">
                <thead><tr><th>Komponen</th><th className="r">Qty (ubah sesuai berat aktual)</th><th className="r">Karat</th></tr></thead>
                <tbody>
                  {items.map((i) => (
                    <tr key={i.id}>
                      <td><div className="code">{i.code}</div><div className="text-[12px] text-muted">{i.name}</div></td>
                      <td className="r">
                        <input type="hidden" name="item_id" value={i.id} />
                        <input name="item_qty" defaultValue={i.qty} className="inp inp-sm ml-auto w-24 text-right" inputMode="decimal" /> <span className="text-muted">{i.base_uom}</span>
                      </td>
                      <td className="r">{Number(i.carat) ? n(i.carat, "ct") : "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <label className="flex items-center gap-2 text-[13px]">
                Toleransi susut <input name="shrink_pct" defaultValue={shrink} className="inp inp-sm w-20" inputMode="decimal" /> %
              </label>
              {actual && (
                <p className="text-[13px] text-muted">
                  Sampel <span className="code">{actual.no}</span>: logam dikeluarkan {n(actual.issued_weight, "g")}, berat akhir {n(actual.weight_out, "g")}.
                </p>
              )}
            </ActionForm>
          ) : (
            <table className="tbl">
              <thead><tr><th>Komponen</th><th className="r">Qty</th><th className="r">Karat</th><th className="r">Harga standar</th></tr></thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.id}>
                    <td><div className="code">{i.code}</div><div className="text-[12px] text-muted">{i.name}</div></td>
                    <td className="r">{n(i.qty, i.base_uom)}</td>
                    <td className="r">{Number(i.carat) ? n(i.carat, "ct") : "–"}</td>
                    <td className="r">{idr(i.std_cost)}/{i.base_uom}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <div className="space-y-4">
          <Card title={`Routing family ${b.family}`} flush>
            <table className="tbl">
              <thead><tr><th>Seq</th><th>Operasi</th><th>Work center</th><th className="r">Waktu standar</th></tr></thead>
              <tbody>
                {routing.map((r) => (
                  <tr key={r.seq}>
                    <td className="code">{r.seq}</td>
                    <td>{r.op_name}</td>
                    <td><span className="code">{r.wc_code}</span> <span className="text-muted">{r.wname}</span></td>
                    <td className="r">{n(r.std_min_per_unit)} mnt/pcs</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <Card title="SPK sampel" aside={b.note ?? undefined}>
            {samples.length > 0 && (
              <ul className="mb-3 space-y-1 text-[13px]">
                {samples.map((s) => (
                  <li key={s.id}>
                    <Link href={`/pp/spk/${s.id}`} className="code link">{s.no}</Link> <Badge s={s.status} />
                  </li>
                ))}
              </ul>
            )}
            {b.status === "SAMPLE" ? (
              <ActionForm action={createSampleSPK} submit="Terbitkan SPK sampel (1 pcs)" tone="default">
                <input type="hidden" name="bom_id" value={b.id} />
              </ActionForm>
            ) : (
              <p className="text-[13px] text-muted">BOM ini sudah {b.status === "ACTIVE" ? "aktif dan dipakai MRP" : "usang"}. Dibuat {date(b.created_at)}.</p>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
