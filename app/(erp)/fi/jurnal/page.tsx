import type { Metadata } from "next";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { date, idr, today } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Empty, Field, IntTag, PageHeader, Tabs } from "@/components/ui";
import { manualJournal } from "../actions";

export const metadata: Metadata = { title: "Jurnal umum" };

const SOURCES = [["", "Semua"], ["SD", "SD"], ["MM", "MM"], ["PP", "PP"], ["FI", "FI"], ["OPENING", "Saldo awal"]];

export default async function JurnalPage({ searchParams }: PageProps<"/fi/jurnal">) {
  await connection(); // tanggal hari ini dibaca per request
  const sp = await searchParams;
  const src = typeof sp.src === "string" ? sp.src : "";
  const [heads, lines, accounts, branches] = await Promise.all([
    q<{ id: number; no: string; jdate: string; source: string; ref_doc: string | null; int_code: string | null; branch: string; memo: string | null; user_name: string | null }>(
      "select * from journal where ($1='' or source=$1) order by id desc limit 60", [src]),
    q<{ journal_id: number; account_code: string; name: string; debit: number; credit: number }>(
      `select jl.journal_id, jl.account_code, a.name, jl.debit, jl.credit from journal_line jl join account a on a.code=jl.account_code
       where jl.journal_id in (select id from journal where ($1='' or source=$1) order by id desc limit 60) order by jl.id`, [src]),
    q<{ code: string; name: string }>("select code, name from account order by code"),
    q<{ branch: string }>("select distinct branch from location order by branch"),
  ]);

  return (
    <>
      <PageHeader
        module="FI · General Ledger"
        tcode="FBL3N / FB50"
        title="Jurnal umum"
        desc="Jurnal otomatis dari SD, MM, dan PP tercatat bersama kode antarmukanya, sehingga setiap baris dapat ditelusuri ke dokumen sumber. Jurnal non-otomatis diinput lewat form di kanan."
      />
      <Tabs className="mb-4" items={SOURCES.map(([k, l]) => ({ href: k ? `/fi/jurnal?src=${k}` : "/fi/jurnal", label: l, on: src === k }))} />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <Card title="Jurnal terakhir" flush>
          {heads.length === 0 ? (
            <Empty>Belum ada jurnal.</Empty>
          ) : (
            <div className="divide-y divide-line">
              {heads.map((h) => {
                const ls = lines.filter((l) => l.journal_id === h.id);
                return (
                  <div key={h.id} className="px-4 py-3">
                    <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[13px]">
                      <span className="code font-medium">{h.no}</span>
                      <span className="text-muted">{date(h.jdate)}</span>
                      <Badge tone="neutral">{h.source}</Badge>
                      {h.int_code && <IntTag code={h.int_code} />}
                      <span className="code text-muted">{h.ref_doc}</span>
                      <span className="text-muted">· {h.branch}</span>
                      <span className="ml-auto text-muted">{h.memo}</span>
                    </div>
                    <table className="w-full text-[13px]">
                      <tbody>
                        {ls.map((l, i) => (
                          <tr key={i}>
                            <td className={`py-0.5 ${Number(l.credit) ? "pl-8" : ""}`}>
                              <span className="code text-muted">{l.account_code}</span> {l.name}
                            </td>
                            <td className="w-36 py-0.5 text-right tabular-nums">{Number(l.debit) ? idr(l.debit) : ""}</td>
                            <td className="w-36 py-0.5 text-right tabular-nums">{Number(l.credit) ? idr(l.credit) : ""}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card title="Jurnal manual (FB50)">
          <ActionForm action={manualJournal} submit="Posting jurnal">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tanggal"><input type="date" name="date" className="inp" defaultValue={today()} /></Field>
              <Field label="Cabang">
                <select name="branch" className="inp">
                  {branches.map((b) => <option key={b.branch}>{b.branch}</option>)}
                </select>
              </Field>
            </div>
            <Field label="Keterangan"><input name="memo" className="inp" placeholder="Beban sewa toko Desember" required /></Field>
            <div>
              <span className="lbl">Baris jurnal (akun, lalu debit atau kredit)</span>
              <div className="divide-y divide-divider">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="grid grid-cols-2 gap-2 py-3 first:pt-0 last:pb-0">
                    <select name="acc" aria-label={`Akun baris ${i + 1}`} className="inp col-span-2" defaultValue={i === 0 ? "6102" : i === 1 ? "1102" : ""}>
                      <option value="">–</option>
                      {accounts.map((a) => <option key={a.code} value={a.code}>{a.code} {a.name}</option>)}
                    </select>
                    <input name="debit" aria-label={`Debit baris ${i + 1}`} placeholder="Debit" className="inp text-right" inputMode="numeric" />
                    <input name="credit" aria-label={`Kredit baris ${i + 1}`} placeholder="Kredit" className="inp text-right" inputMode="numeric" />
                  </div>
                ))}
              </div>
            </div>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
