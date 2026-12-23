import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { q } from "@/lib/db";
import { addDays, date, n, today } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Empty, Field, PageHeader, Tabs } from "@/components/ui";
import { createSPK } from "../actions";

export const metadata: Metadata = { title: "SPK" };

const TABS = [
  ["aktif", "Aktif"],
  ["PLANNED", "Planned"],
  ["RELEASED", "Released"],
  ["IN_PROGRESS", "Dikerjakan"],
  ["QC", "Menunggu QC"],
  ["CLOSED", "Closed"],
];

export default async function SpkPage({ searchParams }: PageProps<"/pp/spk">) {
  await connection(); // tanggal hari ini dibaca per request
  const sp = await searchParams;
  const tab = typeof sp.s === "string" ? sp.s : "aktif";
  const t = today();
  const [rows, fgs, counts] = await Promise.all([
    q<{ id: number; no: string; mcode: string; mname: string; qty: number; status: string; due_date: string; due: string; so_no: string | null; cname: string | null; is_sample: boolean; done_ops: number; total_ops: number; susut: number; issued_weight: number }>(
      `select s.*, to_char(s.due_date,'YYYY-MM-DD') due, m.code mcode, m.name mname, so.no so_no, c.name cname,
         (select count(*) from spk_op o where o.spk_id=s.id and o.status='DONE')::int done_ops,
         (select count(*) from spk_op o where o.spk_id=s.id)::int total_ops,
         (select coalesce(sum(susut_gr),0) from spk_op o where o.spk_id=s.id)::float8 susut
       from spk s join material m on m.id=s.material_id left join sales_order so on so.id=s.so_id left join customer c on c.id=so.customer_id
       where ($1='aktif' and s.status<>'CLOSED') or s.status=$1
       order by s.due_date, s.id limit 200`,
      [tab]),
    q<{ id: number; code: string; name: string }>(
      "select m.id, m.code, m.name from material m where m.mtype='FG' and exists (select 1 from bom b where b.material_id=m.id and b.status='ACTIVE') order by code"),
    q<{ status: string; c: number }>("select status, count(*)::int c from spk group by status"),
  ]);

  return (
    <>
      <PageHeader
        module="PP · Shop Floor Control"
        tcode="CO01 / CO03"
        title="SPK (production order)"
        desc="SPK digital berbarcode. Saat dirilis, material dikeluarkan dari gudang per SPK. Operator mengonfirmasi berat di setiap operasi, QC menentukan lulus atau rework, dan FG yang lulus mendapat nomor serial."
      />
      <Tabs
        className="mb-4"
        items={TABS.map(([k, l]) => ({
          href: `/pp/spk?s=${k}`, label: l, on: tab === k,
          count: k === "aktif" ? counts.filter((c) => c.status !== "CLOSED").reduce((a, c) => a + c.c, 0) : counts.find((c) => c.status === k)?.c ?? 0,
        }))}
      />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <Card title="Daftar SPK" flush>
          {rows.length === 0 ? (
            <Empty>Tidak ada SPK pada status ini.</Empty>
          ) : (
            <table className="tbl">
              <thead>
                <tr><th>No. SPK</th><th>Produk</th><th className="r">Qty</th><th>Pesanan</th><th>Progres</th><th className="r">Susut</th><th>Jatuh tempo</th><th>Status</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/pp/spk/${r.id}`} className="code link">{r.no}</Link>
                      {r.is_sample && <> <Badge tone="gold">sampel</Badge></>}
                    </td>
                    <td><div className="code">{r.mcode}</div><div className="text-[12px] text-muted">{r.mname}</div></td>
                    <td className="r">{r.qty}</td>
                    <td>{r.so_no ? <><div className="code">{r.so_no}</div><div className="text-[12px] text-muted">{r.cname}</div></> : <span className="text-muted">stok</span>}</td>
                    <td>
                      {r.total_ops ? (
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 rounded bg-line"><div className="h-1.5 rounded bg-accent" style={{ width: `${(r.done_ops / r.total_ops) * 100}%` }} /></div>
                          <span className="text-[12px] text-muted">{r.done_ops}/{r.total_ops}</span>
                        </div>
                      ) : <span className="text-faint">–</span>}
                    </td>
                    <td className="r">{Number(r.susut) ? n(r.susut.toFixed(3), "g") : "–"}</td>
                    <td className={r.status !== "CLOSED" && r.due < t ? "font-medium text-bad" : ""}>{date(r.due_date)}</td>
                    <td><Badge s={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="SPK manual">
          <ActionForm action={createSPK} submit="Buat SPK planned">
            <Field label="Produk (BOM aktif)">
              <select name="material_id" className="inp">
                {fgs.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}
              </select>
            </Field>
            <Field label="Jumlah (pcs)"><input name="qty" className="inp" defaultValue={1} inputMode="numeric" /></Field>
            <Field label="Target selesai"><input name="due_date" type="date" className="inp" defaultValue={addDays(t, 7)} /></Field>
          </ActionForm>
          <p className="mt-3 border-t border-line pt-3 text-[12px] text-muted">SPK biasanya dibuat otomatis oleh <Link href="/pp/mps" className="link">MRP</Link>.</p>
        </Card>
      </div>
    </>
  );
}
