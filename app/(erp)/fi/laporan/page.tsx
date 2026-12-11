import type { Metadata } from "next";
import Link from "next/link";
import { q } from "@/lib/db";
import { idr } from "@/lib/fmt";
import { Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Neraca & laba rugi" };

const BRANCHES = [["", "Konsolidasi"], ["PUSAT", "Pusat"], ["CABANG-SBY", "Cabang Surabaya"], ["EVENT", "Event"]];

type Acc = { code: string; name: string; type: string; normal: string; bal: number };

function Section({ title, rows, total }: { title: string; rows: Acc[]; total?: string }) {
  const sum = rows.reduce((s, r) => s + r.bal, 0);
  return (
    <>
      <tr><td colSpan={2} className="bg-paper/70 text-[11.5px] font-semibold tracking-wider text-muted uppercase">{title}</td></tr>
      {rows.map((r) => (
        <tr key={r.code}>
          <td className="pl-6"><span className="code text-muted">{r.code}</span> {r.name}</td>
          <td className="r">{idr(r.bal)}</td>
        </tr>
      ))}
      {total && <tr><td className="font-semibold">{total}</td><td className="r font-semibold">{idr(sum)}</td></tr>}
    </>
  );
}

export default async function LaporanFIPage({ searchParams }: PageProps<"/fi/laporan">) {
  const sp = await searchParams;
  const br = typeof sp.b === "string" ? sp.b : "";
  const rows = await q<{ code: string; name: string; type: string; normal: string; d: number; k: number }>(
    `select a.code, a.name, a.type, a.normal, coalesce(sum(jl.debit),0)::float8 d, coalesce(sum(jl.credit),0)::float8 k
     from account a left join journal_line jl on jl.account_code=a.code
       and jl.journal_id in (select id from journal where $1='' or branch=$1)
     group by a.code order by a.code`, [br]);
  const acc: Acc[] = rows.map((r) => ({ ...r, bal: r.normal === "D" ? Number(r.d) - Number(r.k) : Number(r.k) - Number(r.d) }));
  const by = (t: string) => acc.filter((a) => a.type === t && Math.abs(a.bal) > 0.5);

  // Laba rugi: pendapatan bersih (retur bersaldo normal debit mengurangi) dikurangi beban (overhead dibebankan mengurangi beban).
  const rev = acc.filter((a) => a.type === "REVENUE").reduce((s, a) => s + (a.normal === "K" ? a.bal : -a.bal), 0);
  const exp = acc.filter((a) => a.type === "EXPENSE").reduce((s, a) => s + (a.normal === "D" ? a.bal : -a.bal), 0);
  const profit = rev - exp;
  const assets = by("ASSET").reduce((s, a) => s + a.bal, 0);
  const liab = by("LIABILITY").reduce((s, a) => s + a.bal, 0);
  const eq = by("EQUITY").reduce((s, a) => s + a.bal, 0);

  return (
    <>
      <PageHeader
        module="FI · Period-End Closing"
        tcode="F.01"
        title="Neraca & laba rugi"
        desc="Disusun langsung dari jurnal. Setiap jurnal SD membawa kode cabang dari lokasi penjualan, sedangkan jurnal MM dan PP dicatat di pusat, sehingga laporan per cabang tersedia tanpa rekap."
      >
        {BRANCHES.map(([k, l]) => (
          <Link key={k} href={k ? `/fi/laporan?b=${k}` : "/fi/laporan"} className={`btn btn-sm ${br === k ? "btn-primary" : ""}`}>{l}</Link>
        ))}
      </PageHeader>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Laba rugi" flush>
          <table className="tbl">
            <tbody>
              <Section title="Pendapatan" rows={by("REVENUE").map((a) => ({ ...a, bal: a.normal === "K" ? a.bal : -a.bal }))} total="Pendapatan bersih" />
              <Section title="Harga pokok & beban" rows={by("EXPENSE").map((a) => ({ ...a, bal: a.normal === "D" ? a.bal : -a.bal }))} total="Total beban" />
            </tbody>
            <tfoot>
              <tr><td>Laba (rugi) bersih</td><td className={`r ${profit < 0 ? "text-bad" : ""}`}>{idr(profit)}</td></tr>
            </tfoot>
          </table>
        </Card>

        <Card title="Neraca" aside={Math.round(assets) === Math.round(liab + eq + profit) ? "Aset = kewajiban + ekuitas" : "Belum seimbang (lihat per cabang)"} flush>
          <table className="tbl">
            <tbody>
              <Section title="Aset" rows={by("ASSET")} total="Total aset" />
              <Section title="Kewajiban" rows={by("LIABILITY")} total="Total kewajiban" />
              <Section title="Ekuitas" rows={by("EQUITY")} />
              <tr><td className="pl-6">Laba periode berjalan</td><td className="r">{idr(profit)}</td></tr>
            </tbody>
            <tfoot>
              <tr><td>Total kewajiban + ekuitas</td><td className="r">{idr(liab + eq + profit)}</td></tr>
            </tfoot>
          </table>
        </Card>
      </div>
    </>
  );
}
