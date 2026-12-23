import type { Metadata } from "next";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { idr } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Card, Field, PageHeader } from "@/components/ui";
import { createAccount } from "../actions";

export const metadata: Metadata = { title: "Bagan akun & saldo" };

const TYPE_LABEL: Record<string, string> = { ASSET: "Aset", LIABILITY: "Kewajiban", EQUITY: "Ekuitas", REVENUE: "Pendapatan", EXPENSE: "Beban" };

// Penentuan akun otomatis (account determination): transaksi → akun yang dijurnal sistem.
const DETERMINATION = [
  ["Goods receipt bahan (INT-06)", "1301 Persediaan bahan", "2102 GR/IR"],
  ["Tagihan vendor lolos 3-way match (INT-07)", "2102 GR/IR (+5202 selisih harga)", "2101 Hutang usaha"],
  ["Pembayaran vendor", "2101 Hutang usaha", "1102 Bank"],
  ["Issue material ke SPK (INT-06)", "1302 WIP", "1301 Persediaan bahan"],
  ["Biaya konversi SPK (INT-08)", "1302 WIP", "5301 Overhead dibebankan"],
  ["FG diterima, SPK ditutup (INT-08)", "1303 Persediaan FG; 1301 (scrap)", "1302 WIP"],
  ["Goods issue penjualan (SD-FI)", "5101 HPP", "1303 Persediaan FG"],
  ["Faktur penjualan (SD-FI)", "1201 Piutang usaha", "4101 Pendapatan penjualan"],
  ["Pembayaran pelanggan", "1101 Kas (tunai) / 1102 Bank", "1201 Piutang usaha"],
  ["Retur penjualan", "4102 Retur; 1303 Persediaan FG", "1201 Piutang / 1101 Kas; 5101 HPP"],
  ["Selisih stock opname (INT-06)", "5201 Selisih persediaan (kurang)", "1301/1303 Persediaan"],
  ["Jurnal penutup tahun", "Akun pendapatan", "Akun beban; 3201 Laba ditahan"],
];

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
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <Card title="Neraca saldo" aside={td === tk ? "Seimbang" : "Tidak seimbang"} flush>
        <table className="tbl">
          <thead><tr><th>Akun</th><th>Kelompok</th><th className="r">Mutasi debit</th><th className="r">Mutasi kredit</th><th className="r">Saldo</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const bal = r.normal === "D" ? Number(r.d) - Number(r.k) : Number(r.k) - Number(r.d);
              return (
                <tr key={r.code}>
                  <td><span className="code text-muted">{r.code}</span> {r.name}</td>
                  <td className="text-muted">{TYPE_LABEL[r.type]} <span className="text-muted">({r.normal})</span></td>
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
      <div className="space-y-4">
        <Card title="Akun baru">
          <ActionForm action={createAccount} submit="Simpan akun">
            <div className="grid grid-cols-[90px_1fr] gap-3">
              <Field label="Nomor"><input name="code" className="inp font-mono" placeholder="6105" inputMode="numeric" required /></Field>
              <Field label="Nama akun"><input name="name" className="inp" placeholder="Beban Transportasi" required /></Field>
            </div>
            <Field label="Kelompok" hint="Saldo normal mengikuti kelompok: aset & beban = debit, lainnya = kredit">
              <select name="type" className="inp" defaultValue="EXPENSE">
                {Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
          </ActionForm>
        </Card>
        <Card title="Penentuan akun otomatis" flush>
          <table className="tbl">
            <thead><tr><th>Transaksi</th><th>Debit</th><th>Kredit</th></tr></thead>
            <tbody>
              {DETERMINATION.map(([tr, d, k]) => (
                <tr key={tr}><td className="text-[12.5px]">{tr}</td><td className="text-[12px] text-muted">{d}</td><td className="text-[12px] text-muted">{k}</td></tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
      </div>
    </>
  );
}
