import type { Metadata } from "next";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { idr } from "@/lib/fmt";
import { Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Bagan akun & saldo" };

const TYPE_LABEL: Record<string, string> = { ASSET: "Aset", LIABILITY: "Kewajiban", EQUITY: "Ekuitas", REVENUE: "Pendapatan", EXPENSE: "Beban" };

export default async function CoaPage() {
  await connection();
  const rows = await q<{ code: string; name: string; type: string; normal: string; d: number; k: number }>(
    `select a.*, coalesce(sum(jl.debit),0)::float8 d, coalesce(sum(jl.credit),0)::float8 k
     from account a left join journal_line jl on jl.account_code=a.code group by a.code order by a.code`);
  const td = rows.reduce((s, r) => s + Number(r.d), 0);
  const tk = rows.reduce((s, r) => s + Number(r.k), 0);

  return (
    <>
      <PageHeader module="FI · General Ledger" tcode="FS00 / S_ALR_87012277" title="Bagan akun & neraca saldo" desc="Saldo setiap akun dihitung langsung dari baris jurnal. Total debit dan kredit selalu sama karena sistem menolak jurnal yang tidak seimbang." />
      <Card title="Neraca saldo" aside={td === tk ? "Seimbang" : "Tidak seimbang"} flush>
        <table className="tbl">
          <thead><tr><th>Akun</th><th>Kelompok</th><th className="r">Mutasi debit</th><th className="r">Mutasi kredit</th><th className="r">Saldo</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const bal = r.normal === "D" ? Number(r.d) - Number(r.k) : Number(r.k) - Number(r.d);
              return (
                <tr key={r.code}>
                  <td><span className="code text-muted">{r.code}</span> {r.name}</td>
                  <td className="text-muted">{TYPE_LABEL[r.type]} <span className="text-faint">({r.normal})</span></td>
                  <td className="r">{Number(r.d) ? idr(r.d) : "–"}</td>
                  <td className="r">{Number(r.k) ? idr(r.k) : "–"}</td>
                  <td className={`r font-medium ${bal < 0 ? "text-bad" : ""}`}>{idr(bal)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr><td colSpan={2}>Total</td><td className="r">{idr(td)}</td><td className="r">{idr(tk)}</td><td /></tr>
          </tfoot>
        </table>
      </Card>
    </>
  );
}
