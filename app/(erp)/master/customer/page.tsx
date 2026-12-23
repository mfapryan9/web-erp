import type { Metadata } from "next";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { idr } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { createCustomer, updateCredit } from "../actions";

export const metadata: Metadata = { title: "Pelanggan" };

export default async function CustomerPage() {
  await connection();
  const rows = await q<{ id: number; code: string; name: string; type: string; credit_limit: number; term_days: number; phone: string | null; address: string | null; open_ar: number; sales: number }>(
    `select c.*, coalesce((select sum(amount-paid) from invoice i where i.customer_id=c.id and i.status='OPEN'),0)::float8 open_ar,
       coalesce((select sum(amount) from invoice i where i.customer_id=c.id and kind='INV'),0)::float8 sales
     from customer c order by c.code`);

  return (
    <>
      <PageHeader module="Master Data · SD" tcode="XD01 / FD32" title="Pelanggan" desc="Data pelanggan toko, cabang, dan reseller dikelola terpusat. Reseller memiliki batas kredit yang diperiksa saat sales order dikonfirmasi." />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <Card title="Daftar pelanggan" flush>
          <table className="tbl">
            <thead><tr><th>Kode</th><th>Nama</th><th>Tipe</th><th className="r">Termin</th><th className="r">Total faktur</th><th className="r">Piutang</th><th>Batas kredit</th></tr></thead>
            <tbody>
              {rows.map((c) => {
                const used = Number(c.credit_limit) ? (Number(c.open_ar) / Number(c.credit_limit)) * 100 : 0;
                return (
                  <tr key={c.id}>
                    <td className="code">{c.code}</td>
                    <td>{c.name}{(c.phone || c.address) && <div className="text-[12px] text-muted">{[c.address, c.phone].filter(Boolean).join(" · ")}</div>}</td>
                    <td><Badge tone={c.type === "RESELLER" ? "info" : "neutral"}>{c.type === "RESELLER" ? "Reseller" : "Retail"}</Badge></td>
                    <td className="r">{c.term_days ? `${c.term_days} hari` : "tunai"}</td>
                    <td className="r">{idr(c.sales)}</td>
                    <td className="r">{idr(c.open_ar)}{used > 0 && <div className={`text-[11px] ${used > 80 ? "text-bad" : "text-muted"}`}>{used.toFixed(0)}% limit</div>}</td>
                    <td>
                      {c.type === "RESELLER" ? (
                        <ActionForm action={updateCredit} submit="Simpan" variant="inline" tone="default">
                          <input type="hidden" name="id" value={c.id} />
                          <input name="credit_limit" defaultValue={c.credit_limit} className="inp inp-sm w-32 text-right" inputMode="numeric" />
                        </ActionForm>
                      ) : <span className="text-faint">–</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
        <Card title="Pelanggan baru">
          <ActionForm action={createCustomer} submit="Simpan pelanggan">
            <Field label="Nama"><input name="name" className="inp" required /></Field>
            <Field label="Tipe">
              <select name="type" className="inp"><option value="RETAIL">Retail</option><option value="RESELLER">Reseller</option></select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Batas kredit"><input name="credit_limit" className="inp" inputMode="numeric" /></Field>
              <Field label="Termin (hari)"><input name="term_days" className="inp" defaultValue="30" inputMode="numeric" /></Field>
            </div>
            <Field label="Telepon"><input name="phone" className="inp" /></Field>
            <Field label="Alamat"><input name="address" className="inp" /></Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
