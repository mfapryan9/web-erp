import type { Metadata } from "next";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { date, idr, n, today } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Card, Field, PageHeader } from "@/components/ui";
import { setDesignCondition, setPrice } from "../actions";

export const metadata: Metadata = { title: "Kondisi harga" };

export default async function HargaPage() {
  await connection();
  const [cur, hist, designs] = await Promise.all([
    q<{ metal: string; kadar: number; price_per_gram: number; valid_from: string }>(
      "select distinct on (metal, kadar) metal, kadar, price_per_gram, valid_from from price_condition order by metal, kadar, valid_from desc, id desc"),
    q<{ id: number; metal: string; kadar: number; price_per_gram: number; valid_from: string; created_by: string | null }>(
      "select * from price_condition order by id desc limit 40"),
    q<{ id: number; code: string; name: string; metal: string; kadar: number; ongkos: number; stone_price: number; discount: number }>(
      "select id, code, name, metal, kadar, ongkos, stone_price, discount from material where mtype='FG' and active order by code"),
  ]);
  const label = (m: string, k: number) => `${m === "AU" ? "Emas" : "Perak"} ${n(k)}%`;

  return (
    <>
      <PageHeader
        module="SD · Pricing condition"
        tcode="VK11 / VK12"
        title="Kondisi harga: emas & perak per gram"
        desc="Kondisi harga bersifat dinamis sehingga dikelola sebagai data transaksi SD, bukan master data. Admin memperbarui harga harian. Harga jual FG dihitung otomatis: berat × harga per gram sesuai kadar + ongkos pembuatan + harga batu − diskon (kondisi harga per kode desain di bawah). Riwayat harga disimpan untuk audit."
      />
      <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-3">
        {cur.map((p) => (
          <div key={`${p.metal}${p.kadar}`} className="card px-4 py-3">
            <div className="text-[12px] text-muted">{label(p.metal, p.kadar)}</div>
            <div className="mt-1 text-[22px] font-semibold tabular-nums">{idr(p.price_per_gram)}<span className="text-[13px] font-normal text-muted">/g</span></div>
            <div className="text-[12px] text-muted">berlaku {date(p.valid_from)}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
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
      <Card className="mt-4" title="Kondisi harga per kode desain" aside="ongkos pembuatan, harga batu, dan diskon per pcs" flush>
        <table className="tbl">
          <thead><tr><th>Desain</th><th>Logam</th><th>Ongkos · harga batu · diskon (Rp)</th></tr></thead>
          <tbody>
            {designs.map((d) => (
              <tr key={d.id}>
                <td><div className="code">{d.code}</div><div className="text-[12px] text-muted">{d.name}</div></td>
                <td className="text-[12.5px]">{label(d.metal, d.kadar)}</td>
                <td>
                  <ActionForm action={setDesignCondition} submit="Simpan" variant="inline" tone="default">
                    <input type="hidden" name="id" value={d.id} />
                    <input name="ongkos" defaultValue={d.ongkos} aria-label="Ongkos" className="inp inp-sm w-28 text-right" inputMode="numeric" />
                    <input name="stone_price" defaultValue={d.stone_price} aria-label="Harga batu" className="inp inp-sm w-28 text-right" inputMode="numeric" />
                    <input name="discount" defaultValue={d.discount} aria-label="Diskon" className="inp inp-sm w-28 text-right" inputMode="numeric" />
                  </ActionForm>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
