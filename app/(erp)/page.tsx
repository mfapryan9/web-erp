import type { Metadata } from "next";
import Link from "next/link";
import { q, one } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { datetime, idr, n, pct, today } from "@/lib/fmt";
import { Card, IntTag, PageHeader, Stat } from "@/components/ui";

export const metadata: Metadata = { title: "Dashboard" };

type Task = { label: string; count: number; href: string; roles: string[] };

export default async function Dashboard() {
  const s = await getSession();
  const t = today();
  const month = t.slice(0, 7);

  const [k, tasks, fgLoc, ints, spk] = await Promise.all([
    one<{ sales: number; ar: number; po_late: number; spk_active: number; below_rop: number; inv: number; susut: number; issued: number }>(
      `select
         coalesce((select sum(amount) from invoice where kind='INV' and to_char(created_at,'YYYY-MM')=$1),0)::float8 sales,
         coalesce((select sum(amount-paid) from invoice where status='OPEN'),0)::float8 ar,
         (select count(*) from purchase_order where status in ('OPEN','PARTIAL') and due_date < $2::date)::int po_late,
         (select count(*) from spk where status in ('RELEASED','IN_PROGRESS','QC'))::int spk_active,
         (select count(*) from material m where m.mtype<>'FG' and m.reorder_point>0 and m.reorder_point >
            coalesce((select sum(case when m.base_uom='gr' then l.weight_gr else l.qty end) from lot l where l.material_id=m.id and l.status='AVAILABLE' and l.location_code='WH-RM'),0))::int below_rop,
         coalesce((select sum((case when m.base_uom='gr' then l.weight_gr else l.qty end)*l.unit_cost) from lot l join material m on m.id=l.material_id where l.status in ('AVAILABLE','RESERVED')),0)::float8 inv,
         coalesce((select sum(o.susut_gr) from spk_op o join spk s on s.id=o.spk_id where s.status='CLOSED'),0)::float8 susut,
         coalesce((select sum(issued_weight) from spk where status='CLOSED'),0)::float8 issued`,
      [month, t]),
    one<Record<string, number>>(
      `select
        (select count(*) from purchase_req where status='PENDING')::int pr_pending,
        (select count(*) from purchase_req where status='APPROVED')::int pr_approved,
        (select count(*) from material_request where status='OPEN')::int mr_open,
        (select count(*) from purchase_order where status in ('OPEN','PARTIAL'))::int po_open,
        (select count(*) from transfer_req where status='REQUESTED')::int tr_open,
        (select count(*) from stock_count where status='PENDING')::int pi_pending,
        (select count(*) from spk where status='PLANNED')::int spk_planned,
        (select count(*) from spk where status in ('RELEASED','IN_PROGRESS'))::int spk_running,
        (select count(*) from spk where status='QC')::int spk_qc,
        (select count(*) from demand where status='OPEN')::int demand_open,
        (select count(*) from sales_order where status='DRAFT')::int so_draft,
        (select count(*) from sales_order where status='CONFIRMED')::int so_confirmed,
        (select count(*) from sales_order where status='DELIVERED')::int so_delivered,
        (select count(*) from invoice where status='OPEN')::int inv_open,
        (select count(*) from goods_receipt where qc='PASS' and not invoiced)::int gr_uninvoiced,
        (select count(*) from vendor_invoice where status='POSTED')::int vi_open`),
    q<{ name: string; code: string; pcs: number; value: number }>(
      `select lc.name, lc.code, count(l.id)::int pcs, coalesce(sum(l.unit_cost),0)::float8 value from location lc
       left join lot l on l.location_code=lc.code and l.status='AVAILABLE' and l.code like 'SN-%'
       where lc.code in ('WH-FG','WH-MKT','WH-MKT-CB1','WH-MKT-EVT') group by lc.code, lc.name order by lc.code`),
    q<{ id: number; code: string; direction: string; ref_doc: string; created_at: string; user_name: string | null }>(
      "select id, code, direction, ref_doc, created_at, user_name from int_log order by id desc limit 8"),
    q<{ id: number; no: string; mcode: string; status: string; qty: number; done: number; total: number }>(
      `select s.id, s.no, m.code mcode, s.status, s.qty,
         (select count(*) from spk_op o where o.spk_id=s.id and o.status='DONE')::int done, (select count(*) from spk_op o where o.spk_id=s.id)::int total
       from spk s join material m on m.id=s.material_id where s.status in ('RELEASED','IN_PROGRESS','QC') order by s.due_date limit 6`),
  ]);

  const T = tasks ?? {};
  const all: Task[] = [
    { label: "PR menunggu approval", count: T.pr_pending, href: "/mm/pr", roles: ["MANAGER"] },
    { label: "Selisih opname menunggu approval", count: T.pi_pending, href: "/mm/opname", roles: ["MANAGER"] },
    { label: "PR disetujui, PO belum terbit", count: T.pr_approved, href: "/mm/pr", roles: ["PURCHASING"] },
    { label: "Material request belum diproses", count: T.mr_open, href: "/mm/mr", roles: ["PURCHASING", "GUDANG", "PPIC"] },
    { label: "PO menunggu goods receipt", count: T.po_open, href: "/mm/gr", roles: ["GUDANG"] },
    { label: "Permintaan transfer dari SD", count: T.tr_open, href: "/mm/transfer", roles: ["GUDANG"] },
    { label: "Demand SO belum diproses MRP", count: T.demand_open, href: "/pp/mps", roles: ["PPIC"] },
    { label: "SPK planned siap dirilis", count: T.spk_planned, href: "/pp/spk?s=PLANNED", roles: ["PPIC", "GUDANG"] },
    { label: "SPK sedang dikerjakan", count: T.spk_running, href: "/pp/spk", roles: ["PRODUKSI"] },
    { label: "SPK menunggu QC", count: T.spk_qc, href: "/pp/spk?s=QC", roles: ["PRODUKSI", "PPIC"] },
    { label: "Sales order draft", count: T.so_draft, href: "/sd/so", roles: ["SALES"] },
    { label: "SO dikonfirmasi, belum dikirim", count: T.so_confirmed, href: "/sd/so", roles: ["SALES", "GUDANG"] },
    { label: "SO terkirim, belum difakturkan", count: T.so_delivered, href: "/sd/so", roles: ["SALES", "KEUANGAN"] },
    { label: "Faktur belum lunas", count: T.inv_open, href: "/fi/ar", roles: ["KEUANGAN"] },
    { label: "GR belum ditagih vendor", count: T.gr_uninvoiced, href: "/fi/ap", roles: ["KEUANGAN"] },
    { label: "Tagihan vendor belum dibayar", count: T.vi_open, href: "/fi/ap", roles: ["KEUANGAN"] },
  ];
  const mine = all.filter((x) => x.count > 0 && (s?.role === "ADMIN" || x.roles.includes(s?.role ?? "")));
  const susutPct = Number(k?.issued) ? (Number(k?.susut) / Number(k?.issued)) * 100 : 0;

  return (
    <>
      <PageHeader
        title={`Selamat bekerja, ${s?.name.split(" ")[0] ?? ""}`}
        desc="Ringkasan operasional PT Megah Abadi dari satu basis data: material, produksi, penjualan, dan keuangan."
      />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <Stat label={`Penjualan ${month}`} value={idr(k?.sales)} href="/sd/laporan" />
        <Stat label="Piutang terbuka" value={idr(k?.ar)} href="/fi/ar" />
        <Stat label="Nilai persediaan" value={idr(k?.inv)} href="/mm/stok" />
        <Stat label="PO terlambat" value={k?.po_late ?? 0} tone={k?.po_late ? "bad" : undefined} href="/mm/po" />
        <Stat label="Material di bawah ROP" value={k?.below_rop ?? 0} tone={k?.below_rop ? "warn" : undefined} href="/mm/mr" />
        <Stat label="Susut produksi" value={susutPct ? pct(susutPct, 2) : "–"} sub={Number(k?.susut) ? `${n(Number(k?.susut).toFixed(2), "g")} dari SPK selesai` : "belum ada SPK selesai"} href="/pp/spk?s=CLOSED" />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Perlu tindakan Anda" aside={mine.length ? `${mine.length} antrean` : undefined} flush>
          {mine.length === 0 ? (
            <p className="px-6 py-8 text-[14px] text-muted">Tidak ada antrean untuk peran Anda.</p>
          ) : (
            <ul className="divide-y divide-line">
              {mine.map((x) => (
                <li key={x.label}>
                  <Link href={x.href} className="flex min-h-11 items-center justify-between px-6 py-2.5 text-[14px] hover:bg-paper">
                    <span>{x.label}</span>
                    <span className="inline-flex h-[18px] min-w-6 items-center justify-center rounded-full bg-lime px-1.5 text-[11px] font-semibold text-forest tabular-nums">{x.count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Stok barang jadi per lokasi" aside={<Link href="/mm/transfer" className="link">Transfer</Link>} flush>
          <table className="tbl">
            <tbody>
              {fgLoc.map((l) => (
                <tr key={l.code}>
                  <td>{l.name}<div className="code text-[11px] text-faint">{l.code}</div></td>
                  <td className="r">{l.pcs} pcs</td>
                  <td className="r text-muted">{idr(l.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title="Produksi berjalan" aside={<Link href="/pp/crp" className="link">Kapasitas</Link>} flush>
          {spk.length === 0 ? (
            <p className="px-6 py-8 text-[14px] text-muted">Tidak ada SPK yang sedang berjalan.</p>
          ) : (
            <ul className="divide-y divide-line">
              {spk.map((x) => (
                <li key={x.id} className="flex min-h-11 items-center justify-between gap-3 px-6 py-2.5 text-[14px]">
                  <Link href={`/pp/spk/${x.id}`} className="min-w-0">
                    <span className="code link">{x.no}</span> <span className="code text-muted">{x.mcode}</span>
                  </Link>
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-16 rounded bg-line"><div className="h-1.5 rounded bg-accent" style={{ width: `${x.total ? (x.done / x.total) * 100 : 0}%` }} /></div>
                    <span className="w-8 text-right text-[12px] text-muted">{x.done}/{x.total}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="mt-4" title="Pertukaran data antarmodul terbaru" aside={<Link href="/integrasi" className="link">Semua log</Link>} flush>
        {ints.length === 0 ? (
          <p className="px-6 py-8 text-[14px] text-muted">Belum ada transaksi lintas modul. Coba posting GR, release SPK, atau konfirmasi sales order.</p>
        ) : (
          <table className="tbl">
            <tbody>
              {ints.map((i) => (
                <tr key={i.id}>
                  <td className="w-24"><IntTag code={i.code} /></td>
                  <td className="w-28 text-muted">{i.direction}</td>
                  <td className="code">{i.ref_doc}</td>
                  <td className="text-right text-[12px] text-muted">{i.user_name} · {datetime(i.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
