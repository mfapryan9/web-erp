import type { Metadata } from "next";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { date, idr } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { cashJournal, rematchBank, uploadBankStatement } from "../actions";

export const metadata: Metadata = { title: "Kas, bank & rekonsiliasi" };

export default async function KasPage() {
  await connection();
  const [bal, accounts, branches, stmt, unmatchedJl] = await Promise.all([
    q<{ branch: string; kas: number; bank: number }>(
      `select j.branch,
         coalesce(sum(case when jl.account_code='1101' then jl.debit-jl.credit end),0)::float8 kas,
         coalesce(sum(case when jl.account_code='1102' then jl.debit-jl.credit end),0)::float8 bank
       from journal_line jl join journal j on j.id=jl.journal_id where jl.account_code in ('1101','1102') group by j.branch order by j.branch`),
    q<{ code: string; name: string }>("select code, name from account where code not in ('1101') order by code"),
    q<{ branch: string }>("select distinct branch from location order by branch"),
    q<{ id: number; stmt_date: string; description: string | null; amount: number; status: string; jv: string | null; memo: string | null }>(
      `select b.*, j.no jv, j.memo from bank_stmt b left join journal_line jl on jl.id=b.journal_line_id left join journal j on j.id=jl.journal_id
       order by b.stmt_date desc, b.id desc limit 100`),
    q<{ id: number; no: string; jdate: string; memo: string | null; amount: number }>(
      `select jl.id, j.no, j.jdate, j.memo, (jl.debit-jl.credit)::float8 amount from journal_line jl join journal j on j.id=jl.journal_id
       where jl.account_code='1102' and j.source<>'OPENING' and not exists (select 1 from bank_stmt b where b.journal_line_id=jl.id)
       order by j.jdate desc limit 30`),
  ]);
  const totKas = bal.reduce((a, b) => a + Number(b.kas), 0);
  const totBank = bal.reduce((a, b) => a + Number(b.bank), 0);
  const matched = stmt.filter((x) => x.status === "MATCHED").length;

  return (
    <>
      <PageHeader
        module="FI · Bank Accounting"
        tcode="FBCJ / FF67"
        title="Kas, bank & rekonsiliasi"
        desc="Saldo kas dan bank per lokasi dihitung dari jurnal. Kas masuk/keluar di pusat, cabang, atau event dicatat lewat cash journal. Mutasi rekening bank diunggah lalu dicocokkan otomatis dengan jurnal bank (jumlah sama, tanggal selisih paling lama 3 hari)."
      />
      <div className="mb-4 grid gap-4 xl:grid-cols-[1fr_380px]">
        <Card title="Saldo kas & bank per lokasi" flush>
          <table className="tbl">
            <thead><tr><th>Lokasi (kode cabang)</th><th className="r">Kas (1101)</th><th className="r">Bank (1102)</th></tr></thead>
            <tbody>
              {bal.map((b) => (
                <tr key={b.branch}><td className="code">{b.branch}</td><td className="r">{idr(b.kas)}</td><td className="r">{idr(b.bank)}</td></tr>
              ))}
            </tbody>
            <tfoot><tr><td>Total</td><td className="r">{idr(totKas)}</td><td className="r">{idr(totBank)}</td></tr></tfoot>
          </table>
        </Card>
        <Card title="Cash journal">
          <ActionForm action={cashJournal} submit="Catat kas">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Lokasi">
                <select name="branch" className="inp">{branches.map((b) => <option key={b.branch}>{b.branch}</option>)}</select>
              </Field>
              <Field label="Arah">
                <select name="dir" className="inp"><option value="KELUAR">Kas keluar</option><option value="MASUK">Kas masuk</option></select>
              </Field>
            </div>
            <Field label="Akun lawan">
              <select name="contra" className="inp" defaultValue="6104">{accounts.map((a) => <option key={a.code} value={a.code}>{a.code} {a.name}</option>)}</select>
            </Field>
            <div className="grid grid-cols-[1fr_1.4fr] gap-3">
              <Field label="Jumlah (Rp)"><input name="amount" className="inp text-right" inputMode="numeric" required /></Field>
              <Field label="Keterangan"><input name="memo" className="inp" placeholder="Sewa booth pameran" required /></Field>
            </div>
          </ActionForm>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <Card title="Mutasi rekening bank" aside={`${matched} dari ${stmt.length} cocok`} flush>
          {stmt.length === 0 ? (
            <Empty>Belum ada mutasi bank yang diunggah.</Empty>
          ) : (
            <table className="tbl">
              <thead><tr><th>Tanggal</th><th>Keterangan bank</th><th className="r">Jumlah</th><th>Status</th><th>Jurnal sistem</th></tr></thead>
              <tbody>
                {stmt.map((b) => (
                  <tr key={b.id}>
                    <td>{date(b.stmt_date)}</td>
                    <td className="text-[12.5px]">{b.description ?? "–"}</td>
                    <td className={`r ${Number(b.amount) < 0 ? "text-bad" : ""}`}>{idr(b.amount)}</td>
                    <td>{b.status === "MATCHED" ? <Badge tone="ok">Cocok</Badge> : <Badge tone="warn">Belum cocok</Badge>}</td>
                    <td className="text-[12px]">{b.jv ? <><span className="code">{b.jv}</span> <span className="text-muted">{b.memo}</span></> : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <div className="space-y-4">
          <Card title="Unggah mutasi bank">
            <ActionForm action={uploadBankStatement} submit="Unggah & cocokkan">
              <Field label="File CSV dari internet banking"><input type="file" name="file" accept=".csv,.txt" className="inp py-1.5" /></Field>
              <Field label="atau tempel isinya" hint="Satu baris per mutasi: YYYY-MM-DD;keterangan;jumlah (negatif = uang keluar)">
                <textarea name="csv" rows={4} className="inp font-mono text-[12px]" placeholder={"2026-12-20;TRF DARI TOKO EMAS SINAR JAYA;5000000\n2026-12-21;BIAYA ADMIN;-15000"} />
              </Field>
            </ActionForm>
            <div className="mt-3 border-t border-line pt-3">
              <ActionForm action={rematchBank} submit="Cocokkan ulang" variant="inline" tone="default" />
            </div>
          </Card>
          <Card title="Jurnal bank belum ada di mutasi" flush>
            {unmatchedJl.length === 0 ? (
              <Empty>Semua jurnal bank sudah cocok.</Empty>
            ) : (
              <table className="tbl">
                <tbody>
                  {unmatchedJl.map((j) => (
                    <tr key={j.id}>
                      <td><span className="code">{j.no}</span><div className="text-[11.5px] text-muted">{date(j.jdate)} · {j.memo}</div></td>
                      <td className={`r ${Number(j.amount) < 0 ? "text-bad" : ""}`}>{idr(j.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
