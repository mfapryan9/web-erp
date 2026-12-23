import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import {
  ArrowLeftRight, Boxes, CalendarRange, CircleAlert, Coins, Hammer, PackageCheck, Plus, Receipt, ShoppingCart, Truck, Wallet,
} from "lucide-react";
import { q, one } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { tasksFor } from "@/lib/tasks";
import { datetime, idr, n, pct, today } from "@/lib/fmt";
import { Card, IntTag, Stat } from "@/components/ui";
import { AreaChart, Donut, Gauge, Pipeline, SERIES } from "@/components/charts";

export const metadata: Metadata = { title: "Dashboard" };

const juta = (v: number) => (v >= 1e9 ? `${(v / 1e9).toFixed(1).replace(".", ",")} M` : v >= 1e6 ? `${Math.round(v / 1e6)} jt` : v ? `${Math.round(v / 1e3)} rb` : "0");
const bln = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });

const INT_ICON: Record<string, typeof Truck> = {
  "INT-01": CalendarRange, "INT-02": Boxes, "INT-03": Hammer, "INT-04": Truck, "INT-05": ArrowLeftRight,
  "INT-06": PackageCheck, "INT-07": ShoppingCart, "INT-08": Hammer, "SD-FI": Receipt,
};

export default async function Dashboard() {
  await connection(); // tanggal hari ini dibaca per request
  const s = await getSession();
  const t = today();
  const month = t.slice(0, 7);

  const [k, daily, fgLoc, stages, soItems, top, cap, ints, spk, tasks] = await Promise.all([
    one<{ sales: number; sales_prev: number; ar: number; ar_over: number; po_late: number; spk_active: number; spk_qc: number; below_rop: number; inv: number; susut: number; issued: number }>(
      `select
         coalesce((select sum(amount) from invoice where kind='INV' and to_char(created_at at time zone 'Asia/Jakarta','YYYY-MM')=$1),0)::float8 sales,
         coalesce((select sum(amount) from invoice where kind='INV'
           and (created_at at time zone 'Asia/Jakarta')::date between (date_trunc('month',$2::date) - interval '1 month')::date
           and ($2::date - interval '1 month')::date),0)::float8 sales_prev,
         coalesce((select sum(amount-paid) from invoice where status='OPEN'),0)::float8 ar,
         coalesce((select sum(amount-paid) from invoice where status='OPEN' and due_date < $2::date),0)::float8 ar_over,
         (select count(*) from purchase_order where status in ('OPEN','PARTIAL') and due_date < $2::date)::int po_late,
         (select count(*) from spk where status in ('RELEASED','IN_PROGRESS','QC'))::int spk_active,
         (select count(*) from spk where status='QC')::int spk_qc,
         (select count(*) from material m where m.mtype<>'FG' and m.reorder_point>0 and m.reorder_point >
            coalesce((select sum(case when m.base_uom='gr' then l.weight_gr else l.qty end) from lot l where l.material_id=m.id and l.status='AVAILABLE' and l.location_code='WH-RM'),0))::int below_rop,
         coalesce((select sum((case when m.base_uom='gr' then l.weight_gr else l.qty end)*l.unit_cost) from lot l join material m on m.id=l.material_id where l.status in ('AVAILABLE','RESERVED')),0)::float8 inv,
         coalesce((select sum(o.susut_gr) from spk_op o join spk s on s.id=o.spk_id where s.status='CLOSED'),0)::float8 susut,
         coalesce((select sum(issued_weight) from spk where status='CLOSED'),0)::float8 issued`,
      [month, t]),
    q<{ d: string; v: number }>(
      `select to_char(g.d,'YYYY-MM-DD') d, coalesce(sum(i.amount),0)::float8 v
       from generate_series($1::date - 29, $1::date, interval '1 day') g(d)
       left join invoice i on i.kind='INV' and (i.created_at at time zone 'Asia/Jakarta')::date = g.d::date
       group by g.d order by g.d`, [t]),
    q<{ name: string; code: string; pcs: number; value: number }>(
      `select lc.name, lc.code, count(l.id)::int pcs, coalesce(sum(l.unit_cost),0)::float8 value from location lc
       left join lot l on l.location_code=lc.code and l.status='AVAILABLE' and l.code like 'SN-%'
       where lc.code='WH-FG' or lc.is_sales group by lc.code, lc.name order by lc.code`),
    q<{ status: string; c: number; total: number }>(
      `select status, count(*)::int c, coalesce(sum(total),0)::float8 total from sales_order
       where status in ('DRAFT','CONFIRMED','DELIVERED','INVOICED') or (status='PAID' and order_date >= $1::date - 29)
       group by status`, [t]),
    q<{ id: number; no: string; status: string; total: number; cname: string; rn: number }>(
      `select * from (select so.id, so.no, so.status, so.total, c.name cname,
         row_number() over (partition by so.status order by so.id desc)::int rn
       from sales_order so join customer c on c.id=so.customer_id
       where so.status in ('DRAFT','CONFIRMED','DELIVERED','INVOICED','PAID')) x where rn <= 3`),
    q<{ code: string; name: string; pcs: number; revenue: number }>(
      `select m.code, m.name, count(*)::int pcs, sum(sl.amount)::float8 revenue
       from so_line sl join sales_order so on so.id=sl.so_id join material m on m.id=sl.material_id
       where sl.delivered and not sl.returned and so.order_date >= $1::date - 29
       group by m.code, m.name order by revenue desc limit 5`, [t]),
    one<{ load: number; cap: number }>(
      `select
         coalesce((select sum(o.planned_min) from spk_op o join spk s on s.id=o.spk_id where o.status='PENDING' and s.status in ('RELEASED','IN_PROGRESS','QC')),0)
         + coalesce((select sum(r.std_min_per_unit*s.qty) from spk s join material m on m.id=s.material_id join routing r on r.family=m.family where s.status='PLANNED'),0) load,
         (select sum(capacity_min_per_day)*5 from work_center)::float8 cap`),
    q<{ id: number; code: string; direction: string; ref_doc: string; created_at: string; user_name: string | null }>(
      "select id, code, direction, ref_doc, created_at, user_name from int_log order by id desc limit 6"),
    q<{ id: number; no: string; mcode: string; status: string; qty: number; done: number; total: number }>(
      `select s.id, s.no, m.code mcode, s.status, s.qty,
         (select count(*) from spk_op o where o.spk_id=s.id and o.status='DONE')::int done, (select count(*) from spk_op o where o.spk_id=s.id)::int total
       from spk s join material m on m.id=s.material_id where s.status in ('RELEASED','IN_PROGRESS','QC') order by s.due_date limit 5`),
    tasksFor(s?.role),
  ]);

  const sales = Number(k?.sales ?? 0), prev = Number(k?.sales_prev ?? 0);
  const delta = prev ? ((sales - prev) / prev) * 100 : null;
  const susutPct = Number(k?.issued) ? (Number(k?.susut) / Number(k?.issued)) * 100 : 0;
  const util = cap?.cap ? (Number(cap.load) / Number(cap.cap)) * 100 : 0;
  const sales30 = daily.reduce((a, d) => a + Number(d.v), 0);
  const fgPcs = fgLoc.reduce((a, l) => a + l.pcs, 0);
  const topMax = Math.max(1, ...top.map((x) => Number(x.revenue)));

  const STAGES = [
    ["DRAFT", "Draft"], ["CONFIRMED", "Dikonfirmasi"], ["DELIVERED", "Dikirim"], ["INVOICED", "Difakturkan"], ["PAID", "Lunas"],
  ] as const;
  const pipeline = STAGES.map(([key, label]) => {
    const st = stages.find((x) => x.status === key);
    return {
      key, label, count: st?.c ?? 0, value: idr(st?.total ?? 0), href: "/sd/so",
      items: soItems.filter((x) => x.status === key).map((x) => ({ label: x.cname, sub: `${x.no} · ${idr(x.total)}`, href: `/sd/so/${x.id}` })),
    };
  });

  const alerts = [
    { show: (k?.po_late ?? 0) > 0, text: `${k?.po_late} PO terlambat dari vendor`, href: "/mm/po", tone: "bad" },
    { show: (k?.below_rop ?? 0) > 0, text: `${k?.below_rop} material di bawah reorder point`, href: "/mm/mr", tone: "warn" },
    { show: Number(k?.ar_over) > 0, text: `Piutang lewat jatuh tempo ${idr(k?.ar_over)}`, href: "/fi/ar", tone: "bad" },
    { show: (k?.spk_qc ?? 0) > 0, text: `${k?.spk_qc} SPK menunggu QC`, href: "/pp/spk?s=QC", tone: "warn" },
  ].filter((a) => a.show);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] leading-9 font-semibold tracking-[-0.01em]">Selamat bekerja, {s?.name.split(" ")[0] ?? ""}</h1>
          <p className="mt-1 text-[14px] text-muted">Ringkasan operasional PT Megah Abadi dari satu basis data: material, produksi, penjualan, dan keuangan.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/mm/gr" className="btn btn-sm"><PackageCheck className="size-4" strokeWidth={1.75} aria-hidden />Terima barang</Link>
          <Link href="/pp/mps" className="btn btn-sm"><CalendarRange className="size-4" strokeWidth={1.75} aria-hidden />Jalankan MRP</Link>
          <Link href="/sd/so" className="btn btn-sm btn-primary"><Plus className="size-4" strokeWidth={2} aria-hidden />Sales order baru</Link>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          icon={Receipt} iconTone="forest" label={`Penjualan ${month}`} value={idr(sales)} href="/sd/laporan"
          sub={delta === null ? "belum ada pembanding bulan lalu" : <span className={delta >= 0 ? "text-ok" : "text-bad"}>{delta >= 0 ? "▲" : "▼"} {pct(Math.abs(delta))} vs periode sama bulan lalu</span>}
        />
        <Stat icon={Wallet} iconTone="orange" label="Piutang terbuka" value={idr(k?.ar)} href="/fi/ar" sub={Number(k?.ar_over) ? `${idr(k?.ar_over)} lewat jatuh tempo` : "tidak ada yang lewat jatuh tempo"} />
        <Stat icon={Coins} iconTone="lime" label="Nilai persediaan" value={idr(k?.inv)} href="/mm/stok" sub={`${fgPcs} pcs barang jadi siap jual`} />
        <Stat icon={Hammer} iconTone="blue" label="SPK aktif" value={k?.spk_active ?? 0} href="/pp/spk" sub={susutPct ? `susut rata-rata ${pct(susutPct, 2)}` : "belum ada SPK selesai"} />
      </div>

      <div className="mb-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Pipeline sales order" aside={<Link href="/sd/so" className="link">Lihat semua</Link>}>
          <Pipeline stages={pipeline} />
        </Card>
        <Card title="Beban kapasitas produksi" aside={<Link href="/pp/crp" className="link">Detail</Link>}>
          <Gauge value={util} label="5 hari kerja ke depan" sub={`${n(Math.round(Number(cap?.load ?? 0)))} dari ${n(Number(cap?.cap ?? 0))} menit kerja`} />
          <ul className="mt-5 space-y-2">
            {alerts.length === 0 ? (
              <li className="rounded-[10px] bg-ok-soft px-3 py-2 text-[13px] text-ok">Tidak ada peringatan operasional.</li>
            ) : alerts.map((a) => (
              <li key={a.text}>
                <Link href={a.href} className={`flex items-center gap-2 rounded-[10px] px-3 py-2 text-[13px] ${a.tone === "bad" ? "bg-bad-soft text-bad" : "bg-warn-soft text-ink"}`}>
                  <CircleAlert className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />{a.text}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mb-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Penjualan 30 hari terakhir" aside={<span className="text-ink">Total <b>{idr(sales30)}</b></span>}>
          {sales30 === 0 ? (
            <p className="grid h-[220px] place-items-center text-[14px] text-muted">Belum ada faktur penjualan dalam 30 hari terakhir.</p>
          ) : <AreaChart
            points={daily.map((d, i) => {
              const dt = new Date(d.d + "T00:00:00Z");
              return { label: bln.format(dt), tick: i % 5 === 4 || i === 0 ? bln.format(dt) : undefined, value: Number(d.v) };
            })}
            format={(v) => idr(v)}
            axisFormat={juta}
          />}
        </Card>
        <Card title="Stok barang jadi per lokasi" aside={<Link href="/mm/transfer" className="link">Transfer</Link>}>
          <Donut
            centerValue={String(fgPcs)}
            centerLabel="pcs siap jual"
            format={(v) => `${v} pcs`}
            data={
              fgLoc.length <= SERIES.length
                ? fgLoc.map((l, i) => ({ label: l.name, value: l.pcs, color: SERIES[i] }))
                : [
                    ...fgLoc.slice(0, SERIES.length - 1).map((l, i) => ({ label: l.name, value: l.pcs, color: SERIES[i] })),
                    { label: "Lokasi lainnya", value: fgLoc.slice(SERIES.length - 1).reduce((a, l) => a + l.pcs, 0), color: "#9aa09a" },
                  ]
            }
          />
        </Card>
      </div>

      <div className="mb-4 grid gap-4 xl:grid-cols-3">
        <Card title="Produk terlaris 30 hari" aside={<Link href="/sd/laporan" className="link">Laporan</Link>}>
          {top.length === 0 ? (
            <p className="py-6 text-center text-[14px] text-muted">Belum ada penjualan.</p>
          ) : (
            <ul className="space-y-4">
              {top.map((x) => (
                <li key={x.code}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
                    <span className="truncate font-medium">{x.name}</span>
                    <span className="shrink-0 tabular-nums">{idr(x.revenue)}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="h-2 flex-1 rounded-full bg-divider">
                      <div className="h-2 rounded-full bg-action" style={{ width: `${(Number(x.revenue) / topMax) * 100}%` }} />
                    </div>
                    <span className="w-12 text-right text-[12px] text-muted tabular-nums">{x.pcs} pcs</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Perlu tindakan Anda" aside={tasks.length ? `${tasks.length} antrean` : undefined} flush>
          {tasks.length === 0 ? (
            <p className="px-6 py-8 text-[14px] text-muted">Tidak ada antrean untuk peran Anda.</p>
          ) : (
            <ul className="divide-y divide-divider">
              {tasks.map((x) => (
                <li key={x.label}>
                  <Link href={x.href} className="flex min-h-11 items-center justify-between px-6 py-2.5 text-[14px] hover:bg-paper">
                    <span>{x.label}</span>
                    <span className="inline-flex h-[20px] min-w-6 items-center justify-center rounded-full bg-lime px-1.5 text-[12px] font-semibold text-forest tabular-nums">{x.count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Produksi berjalan" aside={<Link href="/pp/spk" className="link">Semua SPK</Link>} flush>
          {spk.length === 0 ? (
            <p className="px-6 py-8 text-[14px] text-muted">Tidak ada SPK yang sedang berjalan.</p>
          ) : (
            <ul className="divide-y divide-divider">
              {spk.map((x) => (
                <li key={x.id}>
                  <Link href={`/pp/spk/${x.id}`} className="flex min-h-12 items-center justify-between gap-3 px-6 py-2.5 text-[14px] hover:bg-paper">
                    <div className="min-w-0">
                      <div className="code font-medium">{x.no}</div>
                      <div className="code text-[11px] text-muted">{x.mcode} · {x.qty} pcs</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-20 rounded-full bg-divider"><div className="h-2 rounded-full bg-action" style={{ width: `${x.total ? (x.done / x.total) * 100 : 0}%` }} /></div>
                      <span className="w-8 text-right text-[12px] text-muted">{x.done}/{x.total}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Aktivitas lintas modul terbaru" aside={<Link href="/integrasi" className="link">Semua log</Link>}>
        {ints.length === 0 ? (
          <p className="py-4 text-center text-[14px] text-muted">Belum ada transaksi lintas modul. Coba posting GR, release SPK, atau konfirmasi sales order.</p>
        ) : (
          <ol className="relative grid grid-cols-2 gap-y-6 md:grid-cols-3 xl:grid-cols-6">
            <span className="absolute top-5 right-[8%] left-[8%] hidden h-px bg-line xl:block" aria-hidden />
            {[...ints].reverse().map((i) => {
              const Icon = INT_ICON[i.code] ?? Receipt;
              return (
                <li key={i.id} className="relative flex flex-col items-center px-2 text-center">
                  <span className="relative grid size-10 place-items-center rounded-full border-4 border-panel bg-forest text-lime">
                    <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
                  </span>
                  <div className="mt-2"><IntTag code={i.code} /></div>
                  <div className="code mt-1">{i.ref_doc}</div>
                  <div className="text-[12px] text-muted">{i.direction}</div>
                  <div className="text-[11.5px] text-faint">{i.user_name} · {datetime(i.created_at)}</div>
                </li>
              );
            })}
          </ol>
        )}
      </Card>
    </>
  );
}
