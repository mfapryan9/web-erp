import type { Metadata } from "next";
import { connection } from "next/server";
import { CircleAlert, Receipt, TrendingUp, Wallet } from "lucide-react";
import { q } from "@/lib/db";
import { idr, n, pct } from "@/lib/fmt";
import { Card, Empty, PageHeader, Stat } from "@/components/ui";

export const metadata: Metadata = { title: "Analisis penjualan" };

type Agg = { k: string; label: string; qty: number; gram: number; revenue: number; cost: number };

function AggTable({ rows, head }: { rows: Agg[]; head: string }) {
  const total = rows.reduce((s, r) => s + Number(r.revenue), 0);
  if (!rows.length) return <Empty>Belum ada penjualan yang dikirim.</Empty>;
  return (
    <table className="tbl">
      <thead><tr><th>{head}</th><th className="r">Pcs</th><th className="r">Berat</th><th className="r">Penjualan</th><th className="r">Margin kotor</th><th className="r">Porsi</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.k}>
            <td>{r.label}</td>
            <td className="r">{r.qty}</td>
            <td className="r">{n(Number(r.gram).toFixed(2), "g")}</td>
            <td className="r">{idr(r.revenue)}</td>
            <td className="r">{idr(Number(r.revenue) - Number(r.cost))} <span className="text-[11px] text-muted">{pct(((Number(r.revenue) - Number(r.cost)) / Number(r.revenue)) * 100)}</span></td>
            <td className="r">{pct((Number(r.revenue) / total) * 100)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const base = `from so_line sl join sales_order so on so.id=sl.so_id join material m on m.id=sl.material_id
  join customer c on c.id=so.customer_id join location l on l.code=so.location_code
  where sl.delivered and not sl.returned`;
const cols = "count(*)::int qty, sum(sl.weight_gr)::float8 gram, sum(sl.amount)::float8 revenue, sum(sl.cost)::float8 cost";

export default async function LaporanPage() {
  await connection();
  const [byLoc, byProd, byCust, ar] = await Promise.all([
    q<Agg>(`select l.code k, l.name label, ${cols} ${base} group by l.code, l.name order by revenue desc`),
    q<Agg>(`select m.code k, m.code||' · '||m.name label, ${cols} ${base} group by m.code, m.name order by revenue desc`),
    q<Agg>(`select c.code k, c.name||case when c.type='RESELLER' then ' (reseller)' else '' end label, ${cols} ${base} group by c.code, c.name, c.type order by revenue desc`),
    q<{ open: number; overdue: number }>(
      "select coalesce(sum(amount-paid),0)::float8 open, coalesce(sum(case when due_date < current_date then amount-paid end),0)::float8 overdue from invoice where status='OPEN'"),
  ]);
  const rev = byLoc.reduce((s, r) => s + Number(r.revenue), 0);
  const cost = byLoc.reduce((s, r) => s + Number(r.cost), 0);
  const pcs = byLoc.reduce((s, r) => s + Number(r.qty), 0);

  return (
    <>
      <PageHeader
        module="SD · Sales Information System"
        tcode="MCTA"
        title="Analisis penjualan"
        desc="Penjualan yang sudah dikirim, per lokasi, produk, dan pelanggan. Data langsung dari transaksi toko pusat, cabang, dan event tanpa rekap manual."
      />
      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={Receipt} label="Penjualan bersih" value={idr(rev)} sub={`${pcs} pcs terjual`} />
        <Stat icon={TrendingUp} iconTone="green" label="Margin kotor" value={idr(rev - cost)} sub={rev ? pct(((rev - cost) / rev) * 100) : "–"} />
        <Stat icon={Wallet} iconTone="orange" label="Piutang terbuka" value={idr(ar[0].open)} href="/fi/ar" />
        <Stat icon={CircleAlert} iconTone="red" label="Piutang lewat jatuh tempo" value={idr(ar[0].overdue)} tone={Number(ar[0].overdue) ? "bad" : undefined} href="/fi/ar" />
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Per lokasi / kanal" flush><AggTable rows={byLoc} head="Lokasi" /></Card>
        <Card title="Per pelanggan" flush><AggTable rows={byCust} head="Pelanggan" /></Card>
        <Card title="Per produk" flush className="xl:col-span-2"><AggTable rows={byProd} head="Produk" /></Card>
      </div>
    </>
  );
}
