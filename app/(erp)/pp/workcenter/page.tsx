import type { Metadata } from "next";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { idr, n } from "@/lib/fmt";
import { Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Work center & routing" };

export default async function WorkCenterPage() {
  await connection();
  const [wcs, routing] = await Promise.all([
    q<{ code: string; name: string; capacity_min_per_day: number; rate_per_min: number }>("select * from work_center order by code"),
    q<{ family: string; seq: number; op_name: string; wc_code: string; std_min_per_unit: number }>("select * from routing order by family, seq"),
  ]);
  const families = [...new Set(routing.map((r) => r.family))];

  return (
    <>
      <PageHeader
        module="PP · Basic Data"
        tcode="CR01 / CA01"
        title="Work center & routing"
        desc="Kapasitas harian dan tarif biaya konversi tiap work center. Routing disusun per family produk dan disalin ke SPK saat dirilis; operasi pasang batu dilewati bila BOM tidak memiliki batu."
      />
      <div className="grid gap-5 xl:grid-cols-[1fr_1.3fr]">
        <Card title="Work center" flush>
          <table className="tbl">
            <thead><tr><th>Kode</th><th>Nama</th><th className="r">Kapasitas/hari</th><th className="r">Tarif konversi</th></tr></thead>
            <tbody>
              {wcs.map((w) => (
                <tr key={w.code}>
                  <td className="code">{w.code}</td>
                  <td>{w.name}</td>
                  <td className="r">{n(w.capacity_min_per_day)} mnt <span className="text-faint">({n(w.capacity_min_per_day / 480)} operator)</span></td>
                  <td className="r">{idr(w.rate_per_min)}/mnt</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="Routing per family" flush>
          <table className="tbl">
            <thead>
              <tr>
                <th>Operasi</th>
                {families.map((f) => <th key={f} className="r">{f}</th>)}
              </tr>
            </thead>
            <tbody>
              {[...new Map(routing.map((r) => [r.seq, r])).values()].sort((a, b) => a.seq - b.seq).map((r) => (
                <tr key={r.seq}>
                  <td><span className="code text-muted">{r.seq}</span> {r.op_name} <span className="code text-faint">{r.wc_code}</span></td>
                  {families.map((f) => {
                    const x = routing.find((y) => y.family === f && y.seq === r.seq);
                    return <td key={f} className="r">{x ? `${n(x.std_min_per_unit)} mnt` : <span className="text-faint">–</span>}</td>;
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total per pcs</td>
                {families.map((f) => (
                  <td key={f} className="r">{n(routing.filter((r) => r.family === f).reduce((s, r) => s + Number(r.std_min_per_unit), 0))} mnt</td>
                ))}
              </tr>
            </tfoot>
          </table>
        </Card>
      </div>
    </>
  );
}
