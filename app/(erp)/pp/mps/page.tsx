import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { q } from "@/lib/db";
import { addDays, date, today } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, IntTag, PageHeader } from "@/components/ui";
import { runMRP, saveForecast } from "../actions";

export const metadata: Metadata = { title: "Forecast, MPS & MRP" };

export default async function MpsPage({ searchParams }: PageProps<"/pp/mps">) {
  await connection(); // tanggal hari ini dibaca per request
  const sp = await searchParams;
  const cur = today().slice(0, 7);
  const next = addDays(`${cur}-01`, 40).slice(0, 7);
  const period = typeof sp.p === "string" && /^\d{4}-\d{2}$/.test(sp.p) ? sp.p : cur;

  const [rows, demands] = await Promise.all([
    q<{ id: number; code: string; name: string; family: string; fc: number; so: number; stock: number; open_spk: number; has_bom: boolean }>(
      `select m.id, m.code, m.name, m.family,
         coalesce((select qty from forecast f where f.material_id=m.id and f.period=$1),0)::int fc,
         coalesce((select sum(d.qty) from demand d where d.material_id=m.id and to_char(d.due_date,'YYYY-MM')=$1),0)::int so,
         (select count(*) from lot l where l.material_id=m.id and l.status='AVAILABLE')::int stock,
         coalesce((select sum(qty) from spk where material_id=m.id and so_id is null and not is_sample and status<>'CLOSED'),0)::int open_spk,
         exists(select 1 from bom b where b.material_id=m.id and b.status='ACTIVE') has_bom
       from material m where m.mtype='FG' and m.active order by m.family, m.code`,
      [period]),
    q<{ id: number; so_no: string; cname: string; mcode: string; qty: number; due_date: string; status: string }>(
      `select d.*, so.no so_no, c.name cname, m.code mcode from demand d join sales_order so on so.id=d.so_id
       join customer c on c.id=so.customer_id join material m on m.id=d.material_id order by (d.status='OPEN') desc, d.due_date limit 30`),
  ]);

  const families = [...new Set(rows.map((r) => r.family))];

  return (
    <>
      <PageHeader
        module="PP · Demand Management & MRP"
        tcode="MD61 / MD01"
        title="Forecast, MPS & MRP"
        desc={<>PPIC mengisi forecast per produk dalam family. Pesanan khusus yang dikonfirmasi di SD masuk sebagai demand (<IntTag code="INT-01" />). MRP menguraikan BOM, mengurangi kebutuhan dengan stok dan PO terbuka, lalu membuat SPK planned dan material request ke MM.</>}
      >
        {[cur, next].map((p) => (
          <Link key={p} href={`/pp/mps?p=${p}`} className={`btn ${p === period ? "btn-primary" : ""}`}>{p}</Link>
        ))}
      </PageHeader>

      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <Card title={`Master production schedule · ${period}`} flush>
          <ActionForm action={saveForecast} submit="Simpan forecast" tone="default" className="pb-4 [&>div:last-child]:px-4">
            <input type="hidden" name="period" value={period} />
            <table className="tbl">
              <thead>
                <tr>
                  <th>Produk</th>
                  <th className="r">Forecast</th>
                  <th className="r">Pesanan SO</th>
                  <th className="r">Stok FG</th>
                  <th className="r">SPK stok berjalan</th>
                  <th className="r">Kebutuhan bersih</th>
                </tr>
              </thead>
              {families.map((f) => (
                <tbody key={f}>
                  <tr>
                    <td colSpan={6} className="bg-paper/70 text-[12px] font-semibold tracking-wider text-muted uppercase">Family {f}</td>
                  </tr>
                  {rows.filter((r) => r.family === f).map((r) => {
                    const net = Math.max(0, r.fc - r.stock - r.open_spk);
                    return (
                      <tr key={r.id}>
                        <td>
                          <div className="code">{r.code}</div>
                          <div className="text-[12px] text-muted">{r.name} {!r.has_bom && <Badge tone="bad">tanpa BOM aktif</Badge>}</div>
                        </td>
                        <td className="r">
                          <input type="hidden" name="material_id" value={r.id} />
                          <input name="qty" defaultValue={r.fc} className="inp inp-sm ml-auto w-16 text-right" inputMode="numeric" />
                        </td>
                        <td className="r">{r.so || "–"}</td>
                        <td className="r">{r.stock}</td>
                        <td className="r">{r.open_spk || "–"}</td>
                        <td className="r font-semibold">{net > 0 ? <Badge tone="warn">{net}</Badge> : <span className="text-faint">–</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </ActionForm>
        </Card>

        <div className="space-y-4">
          <Card title="Jalankan MRP">
            <p className="mb-3 text-[13px] text-muted">
              Membuat SPK planned untuk pesanan SO dan kebutuhan bersih forecast <b className="text-ink">{period}</b>, lalu mengirim kekurangan material ke MM sebagai MR.
            </p>
            <ActionForm action={runMRP} submit={`Jalankan MRP ${period}`}>
              <input type="hidden" name="period" value={period} />
            </ActionForm>
            <div className="mt-4 flex gap-2 border-t border-line pt-3 text-[13px]">
              <Link href="/pp/spk" className="link">Lihat SPK</Link>·<Link href="/mm/mr" className="link">Lihat MR</Link>·<Link href="/pp/crp" className="link">Cek kapasitas</Link>
            </div>
          </Card>

          <Card title={<>Demand dari SD <IntTag code="INT-01" /></>} flush>
            {demands.length === 0 ? (
              <p className="p-4 text-[13px] text-muted">Belum ada pesanan khusus yang dikonfirmasi.</p>
            ) : (
              <table className="tbl">
                <tbody>
                  {demands.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <div className="code">{d.so_no} · {d.mcode}</div>
                        <div className="text-[12px] text-muted">{d.cname} · {d.qty} pcs · {date(d.due_date)}</div>
                      </td>
                      <td className="text-right"><Badge s={d.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
