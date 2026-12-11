import type { Metadata } from "next";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { date, idr, n, today } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Card, Field, PageHeader } from "@/components/ui";
import { setPrice } from "../actions";

export const metadata: Metadata = { title: "Harga emas & perak" };

export default async function HargaPage() {
  await connection();
  const [cur, hist] = await Promise.all([
    q<{ metal: string; kadar: number; price_per_gram: number; valid_from: string }>(
      "select distinct on (metal, kadar) metal, kadar, price_per_gram, valid_from from price_condition order by metal, kadar, valid_from desc, id desc"),
    q<{ id: number; metal: string; kadar: number; price_per_gram: number; valid_from: string; created_by: string | null }>(
      "select * from price_condition order by id desc limit 40"),
  ]);
  const label = (m: string, k: number) => `${m === "AU" ? "Emas" : "Perak"} ${n(k)}%`;

  return (
    <>
      <PageHeader
        module="Master Data · SD"
        tcode="VK11 / VK12"
        title="Harga emas & perak per gram"
        desc="Admin memperbarui harga harian. Harga jual FG dihitung otomatis: berat × harga per gram sesuai kadar + ongkos pembuatan + harga batu. Riwayat harga disimpan untuk audit."
      />
      <div className="mb-5 grid grid-cols-1 gap-3 md:grid-cols-3">
        {cur.map((p) => (
          <div key={`${p.metal}${p.kadar}`} className="card px-4 py-3">
            <div className="text-[12px] text-muted">{label(p.metal, p.kadar)}</div>
            <div className="mt-1 text-[22px] font-semibold tabular-nums">{idr(p.price_per_gram)}<span className="text-[13px] font-normal text-muted">/g</span></div>
            <div className="text-[12px] text-muted">berlaku {date(p.valid_from)}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        <Card title="Riwayat perubahan" flush>
          <table className="tbl">
            <thead><tr><th>Berlaku</th><th>Logam</th><th className="r">Harga/g</th><th>Oleh</th></tr></thead>
            <tbody>
              {hist.map((h) => (
                <tr key={h.id}><td>{date(h.valid_from)}</td><td>{label(h.metal, h.kadar)}</td><td className="r">{idr(h.price_per_gram)}</td><td className="text-muted">{h.created_by}</td></tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="Perbarui harga">
          <ActionForm action={setPrice} submit="Simpan harga">
            <Field label="Logam & kadar">
              <select name="key" className="inp">
                {cur.map((p) => <option key={`${p.metal}${p.kadar}`} value={`${p.metal}:${p.kadar}`}>{label(p.metal, p.kadar)}</option>)}
              </select>
            </Field>
            <Field label="Harga per gram (Rp)"><input name="price" className="inp" inputMode="numeric" required /></Field>
            <Field label="Berlaku mulai"><input name="valid_from" type="date" className="inp" defaultValue={today()} /></Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
