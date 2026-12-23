import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { q } from "@/lib/db";
import { date, datetime, idr, today } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { postPayment, receiveCustomerPayment, sendReminder } from "../actions";

export const metadata: Metadata = { title: "Piutang (AR)" };

const BUCKETS = [
  ["Belum jatuh tempo", -Infinity, 0],
  ["1–30 hari", 1, 30],
  ["31–60 hari", 31, 60],
  ["61–90 hari", 61, 90],
  ["> 90 hari", 91, Infinity],
] as const;

export default async function ARPage() {
  await connection();
  const t = today();
  const [open, pays, unbilled] = await Promise.all([
    q<{ id: number; no: string; so_id: number; so_no: string; customer_id: number; dun: number; dun_last: string | null; cname: string; branch: string; amount: number; paid: number; due_date: string; due: string; created_at: string }>(
      `select i.*, to_char(i.due_date,'YYYY-MM-DD') due, so.no so_no, c.name cname,
         (select count(*) from dunning d where d.invoice_id=i.id)::int dun, (select max(created_at) from dunning d where d.invoice_id=i.id) dun_last from invoice i join sales_order so on so.id=i.so_id
       join customer c on c.id=i.customer_id where i.status='OPEN' and i.kind='INV' order by i.due_date`),
    q<{ no: string; inv_no: string; amount: number; method: string; branch: string; user_name: string; created_at: string }>(
      `select p.*, (select string_agg(i.no || case when a.amount < i.amount then ' (parsial)' else '' end, ', ' order by i.no)
         from payment_alloc a join invoice i on i.id=a.invoice_id where a.payment_id=p.id) inv_no
       from payment p order by p.id desc limit 30`),
    q<{ id: number; no: string; cname: string; lname: string; total: number; do_no: string; created_at: string }>(
      `select so.id, so.no, c.name cname, l.name lname, so.total, d.no do_no, d.created_at from sales_order so
       join customer c on c.id=so.customer_id join location l on l.code=so.location_code join delivery d on d.so_id=so.id
       where so.status='DELIVERED' order by d.created_at`),
  ]);
  const age = (due: string) => Math.round((Date.parse(t) - Date.parse(due)) / 864e5);
  const buckets = BUCKETS.map(([label, lo, hi]) => ({
    label,
    v: open.filter((i) => age(i.due) >= lo && age(i.due) <= hi).reduce((s, i) => s + Number(i.amount) - Number(i.paid), 0),
  }));
  const total = buckets.reduce((s, b) => s + b.v, 0);

  return (
    <>
      <PageHeader
        module="FI · Accounts Receivable"
        tcode="FBL5N / F-28 / S_ALR_87012178"
        title="Piutang usaha"
        desc="Piutang terbentuk otomatis dari faktur SD. Pembayaran tunai, transfer, atau kartu diinput di pusat maupun cabang lalu di-clearing ke fakturnya."
      />

      <Card title="Umur piutang" aside={`Total terbuka ${idr(total)}`} className="mb-4">
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-line bg-line sm:grid-cols-5">
          {buckets.map((b, i) => (
            <div key={b.label} className="bg-panel px-3 py-2.5">
              <div className="text-[12px] text-muted">{b.label}</div>
              <div className={`mt-0.5 text-[14px] font-semibold tabular-nums ${i >= 2 && b.v ? "text-bad" : ""}`}>{idr(b.v)}</div>
              <div className="mt-1.5 h-1 rounded bg-line">
                <div className={`h-1 rounded ${i === 0 ? "bg-accent" : i === 1 ? "bg-warn" : "bg-bad"}`} style={{ width: total ? `${(b.v / total) * 100}%` : 0 }} />
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="mb-4 grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <Card title="Terima pembayaran untuk beberapa faktur">
          {open.length === 0 ? (
            <p className="text-[13px] text-muted">Tidak ada faktur terbuka.</p>
          ) : (
            <ActionForm action={receiveCustomerPayment} submit="Terima & alokasikan">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <Field label="Pelanggan">
                  <select name="customer_id" className="inp">
                    {[...new Map(open.map((i) => [i.customer_id, i.cname])).entries()].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </Field>
                <Field label="Metode">
                  <select name="method" className="inp"><option value="TRANSFER">Transfer</option><option value="TUNAI">Tunai</option><option value="KARTU">Kartu</option></select>
                </Field>
                <Field label="Jumlah diterima (Rp)"><input name="amount" className="inp text-right" inputMode="numeric" required /></Field>
              </div>
              <div>
                <span className="lbl">Faktur yang dibayar (kosongkan = faktur tertua dulu)</span>
                <div className="grid max-h-44 grid-cols-1 gap-1 overflow-y-auto rounded-[9px] border border-line p-2 md:grid-cols-2">
                  {open.map((i) => (
                    <label key={i.id} className="flex items-center gap-2 rounded-[6px] px-2 py-1 text-[12.5px] hover:bg-paper">
                      <input type="checkbox" name="invoice_ids" value={i.id} />
                      <span className="code">{i.no}</span>
                      <span className="truncate text-muted">{i.cname}</span>
                      <span className="ml-auto tabular-nums">{idr(Number(i.amount) - Number(i.paid))}</span>
                    </label>
                  ))}
                </div>
              </div>
              <p className="text-[12px] text-muted">Satu bukti penerimaan dialokasikan ke beberapa faktur; faktur terakhir boleh terbayar sebagian.</p>
            </ActionForm>
          )}
        </Card>
        <Card title="DO belum ditagihkan" aside={`${unbilled.length} dokumen`} flush>
          {unbilled.length === 0 ? (
            <Empty>Semua pengiriman sudah difakturkan.</Empty>
          ) : (
            <table className="tbl">
              <thead><tr><th>DO / SO</th><th>Pelanggan</th><th className="r">Nilai</th></tr></thead>
              <tbody>
                {unbilled.map((u) => (
                  <tr key={u.id}>
                    <td><div className="code">{u.do_no}</div><Link href={`/sd/so/${u.id}`} className="code link text-[11px]">{u.no}</Link></td>
                    <td>{u.cname}<div className="text-[11.5px] text-muted">{u.lname} · {datetime(u.created_at)}</div></td>
                    <td className="r">{idr(u.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <Card title="Faktur terbuka" flush>
        {open.length === 0 ? (
          <Empty>Tidak ada piutang terbuka.</Empty>
        ) : (
          <table className="tbl">
            <thead><tr><th>Faktur</th><th>Pelanggan</th><th>Cabang</th><th className="r">Tagihan</th><th className="r">Sisa</th><th>Jatuh tempo</th><th>Pengingat</th><th>Terima pembayaran</th></tr></thead>
            <tbody>
              {open.map((i) => {
                const d = age(i.due);
                return (
                  <tr key={i.id}>
                    <td><div className="code">{i.no}</div><Link href={`/sd/so/${i.so_id}`} className="code link text-[11px]">{i.so_no}</Link></td>
                    <td>{i.cname}</td>
                    <td className="code">{i.branch}</td>
                    <td className="r">{idr(i.amount)}</td>
                    <td className="r font-medium">{idr(Number(i.amount) - Number(i.paid))}</td>
                    <td>{date(i.due_date)} {d > 0 && <Badge tone="bad">{d} hari</Badge>}</td>
                    <td>
                      {i.dun > 0 && (
                        <div className="mb-1 text-[11.5px] text-muted">
                          Ke-{i.dun} · {date(i.dun_last)} · <Link href={`/fi/ar/pengingat/${i.id}`} className="link">surat</Link>
                        </div>
                      )}
                      {d > 0 && (
                        <ActionForm action={sendReminder} submit={i.dun ? `Pengingat ke-${i.dun + 1}` : "Kirim pengingat"} variant="inline" tone="default">
                          <input type="hidden" name="invoice_id" value={i.id} />
                        </ActionForm>
                      )}
                      {d <= 0 && !i.dun && <span className="text-faint">–</span>}
                    </td>
                    <td>
                      <ActionForm action={postPayment} submit="Clearing" variant="inline">
                        <input type="hidden" name="invoice_id" value={i.id} />
                        <select name="method" className="inp inp-sm w-28">
                          <option value="TRANSFER">Transfer</option>
                          <option value="TUNAI">Tunai</option>
                          <option value="KARTU">Kartu</option>
                        </select>
                        <input name="amount" className="inp inp-sm w-32 text-right" defaultValue={Number(i.amount) - Number(i.paid)} inputMode="numeric" />
                      </ActionForm>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Card className="mt-4" title="Penerimaan pembayaran terakhir" flush>
        {pays.length === 0 ? (
          <Empty>Belum ada pembayaran.</Empty>
        ) : (
          <table className="tbl">
            <thead><tr><th>No.</th><th>Faktur</th><th>Metode</th><th>Cabang</th><th className="r">Jumlah</th><th>Petugas</th></tr></thead>
            <tbody>
              {pays.map((p) => (
                <tr key={p.no}>
                  <td className="code">{p.no}</td>
                  <td className="code">{p.inv_no}</td>
                  <td>{p.method.toLowerCase()}</td>
                  <td className="code">{p.branch}</td>
                  <td className="r">{idr(p.amount)}</td>
                  <td className="text-[12px] text-muted">{p.user_name} · {datetime(p.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
