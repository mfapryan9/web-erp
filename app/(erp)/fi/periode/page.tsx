import type { Metadata } from "next";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { datetime, idr, today } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, PageHeader } from "@/components/ui";
import { closeYear, setPeriod } from "../actions";

export const metadata: Metadata = { title: "Periode & tutup buku" };

const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

export default async function PeriodePage() {
  await connection();
  const now = today().slice(0, 7);
  const [rows, closings] = await Promise.all([
    q<{ period: string; status: string | null; closed_by: string | null; closed_at: string | null; jv: number; debit: number }>(
      `with months as (
         select to_char(m, 'YYYY-MM') period from generate_series(
           date_trunc('month', coalesce((select min(jdate) from journal), current_date)),
           date_trunc('month', (now() at time zone 'Asia/Jakarta')::date), interval '1 month') m
       )
       select m.period, p.status, p.closed_by, p.closed_at,
         (select count(*) from journal j where to_char(j.jdate,'YYYY-MM')=m.period)::int jv,
         coalesce((select sum(jl.debit) from journal_line jl join journal j on j.id=jl.journal_id where to_char(j.jdate,'YYYY-MM')=m.period),0)::float8 debit
       from months m left join period p on p.period=m.period order by m.period desc`),
    q<{ no: string; ref_doc: string; jdate: string; user_name: string | null; created_at: string }>(
      "select no, ref_doc, jdate, user_name, created_at from journal where source='CLOSING' order by jdate desc"),
  ]);
  const years = [...new Set(rows.map((r) => r.period.slice(0, 4)))];

  return (
    <>
      <PageHeader
        module="FI · Period-End Closing"
        tcode="OB52 / FAGLGVTR"
        title="Periode & tutup buku"
        desc="Periode yang ditutup tidak bisa menerima jurnal baru dari modul mana pun, sehingga laporan bulan itu terkunci. Di akhir tahun, saldo pendapatan dan beban dipindahkan ke Laba Ditahan lewat jurnal penutup."
      />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <Card title="Periode akuntansi" flush>
          <table className="tbl">
            <thead><tr><th>Periode</th><th className="r">Jurnal</th><th className="r">Total debit</th><th>Status</th><th>Ditutup oleh</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => {
                const closed = r.status === "CLOSED";
                const [y, m] = r.period.split("-");
                return (
                  <tr key={r.period}>
                    <td><b>{BULAN[Number(m) - 1]} {y}</b> <span className="code text-muted">{r.period}</span>{r.period === now && <span className="text-[12px] text-muted"> · berjalan</span>}</td>
                    <td className="r">{r.jv}</td>
                    <td className="r">{idr(r.debit)}</td>
                    <td>{closed ? <Badge tone="neutral">Ditutup</Badge> : <Badge tone="ok">Terbuka</Badge>}</td>
                    <td className="text-[12px] text-muted">{closed ? `${r.closed_by} · ${datetime(r.closed_at)}` : "–"}</td>
                    <td className="text-right">
                      <ActionForm
                        action={setPeriod}
                        submit={closed ? "Buka kembali" : "Tutup periode"}
                        variant="inline"
                        tone={closed ? "default" : "danger"}
                        confirm={closed ? `Buka kembali periode ${r.period}?` : `Tutup periode ${r.period}? Jurnal baru ke bulan ini akan ditolak.`}
                      >
                        <input type="hidden" name="period" value={r.period} />
                        <input type="hidden" name="action" value={closed ? "open" : "close"} />
                      </ActionForm>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>

        <div className="space-y-4">
          <Card title="Pindah saldo tahunan">
            <ActionForm action={closeYear} submit="Posting jurnal penutup" confirm="Pindahkan saldo laba rugi tahun ini ke Laba Ditahan?">
              <label className="block">
                <span className="lbl">Tahun buku</span>
                <select name="year" className="inp">{years.map((y) => <option key={y}>{y}</option>)}</select>
              </label>
              <p className="text-[12px] text-muted">Saldo akun pendapatan dan beban tahun terpilih dinolkan dan selisihnya (laba atau rugi) dicatat ke akun 3201 Laba Ditahan per 31 Desember.</p>
            </ActionForm>
          </Card>
          <Card title="Jurnal penutup" flush>
            {closings.length === 0 ? (
              <p className="px-5 py-6 text-[13px] text-muted">Belum ada tahun yang ditutup.</p>
            ) : (
              <table className="tbl">
                <tbody>
                  {closings.map((c) => (
                    <tr key={c.no}><td className="code">{c.no}</td><td className="code">{c.ref_doc}</td><td className="text-[12px] text-muted">{c.user_name} · {datetime(c.created_at)}</td></tr>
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
