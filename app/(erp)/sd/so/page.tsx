import type { Metadata } from "next";
import Link from "next/link";
import { q } from "@/lib/db";
import { addDays, date, idr, today } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { createSO } from "../actions";

export const metadata: Metadata = { title: "Sales order" };

export default async function SOListPage({ searchParams }: PageProps<"/sd/so">) {
  const sp = await searchParams;
  const loc = typeof sp.loc === "string" ? sp.loc : "";
  const [rows, customers, locs] = await Promise.all([
    q<{ id: number; no: string; cname: string; ctype: string; location_code: string; lname: string; so_type: string; status: string; order_date: string; due_date: string | null; total: number; items: number; spk: string | null }>(
      `select so.*, c.name cname, c.type ctype, l.name lname, (select count(*) from so_line x where x.so_id=so.id)::int items,
         (select string_agg(s.no||':'||s.status, ', ') from spk s where s.so_id=so.id) spk
       from sales_order so join customer c on c.id=so.customer_id join location l on l.code=so.location_code
       where ($1='' or so.location_code=$1) order by so.id desc limit 200`, [loc]),
    q<{ id: number; code: string; name: string; type: string }>("select id, code, name, type from customer order by code"),
    q<{ code: string; name: string }>("select code, name from location where is_sales order by code"),
  ]);

  return (
    <>
      <PageHeader
        module="SD · Sales"
        tcode="VA01 / VA05"
        title="Sales order"
        desc="Penjualan di toko pusat, cabang, dan event lewat web yang sama. Barang ready dijual dengan scan serial FG; pesanan khusus diteruskan ke PP dan statusnya dipantau di sini."
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <Link href="/sd/so" className={`btn btn-sm ${!loc ? "btn-primary" : ""}`}>Semua lokasi</Link>
        {locs.map((l) => (
          <Link key={l.code} href={`/sd/so?loc=${l.code}`} className={`btn btn-sm ${loc === l.code ? "btn-primary" : ""}`}>{l.name}</Link>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        <Card title="Daftar sales order" flush>
          {rows.length === 0 ? (
            <Empty>Belum ada sales order. Buat order baru di panel kanan.</Empty>
          ) : (
            <table className="tbl">
              <thead>
                <tr><th>No. SO</th><th>Pelanggan</th><th>Lokasi</th><th>Jenis</th><th className="r">Item</th><th className="r">Total</th><th>Status</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/sd/so/${r.id}`} className="code link">{r.no}</Link>
                      <div className="text-[11.5px] text-faint">{date(r.order_date)}</div>
                    </td>
                    <td>{r.cname}{r.ctype === "RESELLER" && <> <Badge tone="info">reseller</Badge></>}</td>
                    <td className="text-[12.5px]">{r.lname}</td>
                    <td>
                      {r.so_type === "PESANAN" ? <Badge tone="gold">pesanan</Badge> : <span className="text-muted">ready</span>}
                      {r.spk && <div className="code text-[11px] text-muted">{r.spk}</div>}
                    </td>
                    <td className="r">{r.items}</td>
                    <td className="r">{idr(r.total)}</td>
                    <td><Badge s={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Sales order baru">
          <ActionForm action={createSO} submit="Buat & isi barang">
            <Field label="Pelanggan">
              <select name="customer_id" className="inp">
                {customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.type === "RESELLER" ? " (reseller)" : ""}</option>)}
              </select>
            </Field>
            <Field label="Lokasi penjualan">
              <select name="location_code" className="inp" defaultValue={loc || "WH-MKT"}>
                {locs.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
              </select>
            </Field>
            <Field label="Jenis order">
              <select name="so_type" className="inp">
                <option value="READY">Ready stock (scan serial)</option>
                <option value="PESANAN">Pesanan khusus (diproduksi)</option>
              </select>
            </Field>
            <Field label="Janji selesai (pesanan)">
              <input type="date" name="due_date" className="inp" defaultValue={addDays(today(), 14)} />
            </Field>
            <Field label="Catatan"><input name="note" className="inp" /></Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
