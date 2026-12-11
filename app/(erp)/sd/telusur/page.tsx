import type { Metadata } from "next";
import Link from "next/link";
import { one, q } from "@/lib/db";
import { date, datetime, idr, n } from "@/lib/fmt";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Riwayat serial FG" };

const MOVE: Record<string, string> = {
  GR: "Diterima dari vendor", GI_SPK: "Dikeluarkan ke SPK", RETURN_SPK: "Scrap kembali dari SPK", FG_RECEIPT: "Diterima dari produksi",
  TRANSFER: "Transfer lokasi", GI_SALE: "Goods issue penjualan", SALE_RETURN: "Retur dari pelanggan", ADJUST: "Adjustment opname",
};

export default async function TelusurPage({ searchParams }: PageProps<"/sd/telusur">) {
  const sp = await searchParams;
  const sn = typeof sp.sn === "string" ? sp.sn.trim().toUpperCase() : "";

  const lot = sn
    ? await one<{ id: number; code: string; status: string; location_code: string; weight_gr: number; kadar: number | null; unit_cost: number; source_doc: string | null; spk_id: number | null; received_at: string; mcode: string; mname: string }>(
        "select l.*, m.code mcode, m.name mname from lot l join material m on m.id=l.material_id where l.code=$1", [sn])
    : undefined;

  const [moves, spk, inputs, sales] = lot
    ? await Promise.all([
        q<{ id: number; mtype: string; from_loc: string | null; to_loc: string | null; ref_doc: string; user_name: string | null; created_at: string; value: number }>(
          "select * from stock_move where lot_id=$1 order by id", [lot.id]),
        lot.spk_id
          ? one<{ id: number; no: string; qty: number; status: string; closed_at: string | null; so_no: string | null; issued_weight: number; susut: number }>(
              `select s.*, so.no so_no, (select coalesce(sum(susut_gr),0) from spk_op o where o.spk_id=s.id)::float8 susut
               from spk s left join sales_order so on so.id=s.so_id where s.id=$1`, [lot.spk_id])
          : Promise.resolve(undefined),
        lot.spk_id
          ? q<{ lot_code: string; mcode: string; mname: string; weight_gr: number; qty: number; gr_no: string | null; po_no: string | null; vname: string | null }>(
              `select l.code lot_code, m.code mcode, m.name mname, sm.weight_gr, sm.qty, gr.no gr_no, po.no po_no, v.name vname
               from stock_move sm join lot l on l.id=sm.lot_id join material m on m.id=sm.material_id
               left join goods_receipt gr on gr.lot_id=l.id left join purchase_order po on po.id=gr.po_id left join vendor v on v.id=coalesce(po.vendor_id, l.vendor_id)
               where sm.spk_id=$1 and sm.mtype='GI_SPK' order by sm.id`, [lot.spk_id])
          : Promise.resolve([]),
        q<{ so_id: number; so_no: string; cname: string; lname: string; amount: number; returned: boolean; status: string; order_date: string; inv_no: string | null }>(
          `select so.id so_id, so.no so_no, c.name cname, lc.name lname, sl.amount, sl.returned, so.status, so.order_date,
             (select no from invoice i where i.so_id=so.id and kind='INV') inv_no
           from so_line sl join sales_order so on so.id=sl.so_id join customer c on c.id=so.customer_id join location lc on lc.code=so.location_code
           where sl.lot_id=$1 order by sl.id`, [lot.id]),
      ])
    : [[], undefined, [], []];

  return (
    <>
      <PageHeader
        module="SD · Information System"
        tcode="IQ03"
        title="Riwayat serial FG"
        desc="Penelusuran dua arah: dari serial barang jadi ke SPK, lot bahan, PO, dan vendor; serta ke penjualan, pengiriman, dan faktur."
      >
        <form className="flex items-center gap-2">
          <input name="sn" defaultValue={sn} placeholder="Scan serial SN-…" className="inp h-8 w-56 font-mono uppercase" />
          <button className="btn btn-primary">Telusuri</button>
        </form>
      </PageHeader>

      {!sn ? (
        <Card><Empty>Masukkan nomor serial, misalnya <span className="code">SN-000001</span>.</Empty></Card>
      ) : !lot ? (
        <Card><Empty>Serial <span className="code">{sn}</span> tidak ditemukan.</Empty></Card>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[1fr_1.2fr]">
          <div className="space-y-5">
            <Card title={lot.code} aside={<Badge s={lot.status} />}>
              <dl className="grid grid-cols-[120px_1fr] gap-y-1.5 text-[13px]">
                <dt className="text-muted">Produk</dt><dd><span className="code">{lot.mcode}</span> · {lot.mname}</dd>
                <dt className="text-muted">Berat · kadar</dt><dd>{n(lot.weight_gr, "g")} · {n(lot.kadar ?? 0)}%</dd>
                <dt className="text-muted">Lokasi</dt><dd className="code">{lot.location_code}</dd>
                <dt className="text-muted">Harga pokok</dt><dd>{idr(lot.unit_cost)}</dd>
                <dt className="text-muted">Asal</dt><dd><span className="code">{lot.source_doc}</span> · {date(lot.received_at)}</dd>
              </dl>
            </Card>

            <Card title="Produksi (PP)">
              {spk ? (
                <dl className="grid grid-cols-[120px_1fr] gap-y-1.5 text-[13px]">
                  <dt className="text-muted">SPK</dt><dd><Link href={`/pp/spk/${spk.id}`} className="code link">{spk.no}</Link> <Badge s={spk.status} /></dd>
                  <dt className="text-muted">Untuk pesanan</dt><dd className="code">{spk.so_no ?? "stok"}</dd>
                  <dt className="text-muted">Batch</dt><dd>{spk.qty} pcs, logam {n(spk.issued_weight, "g")}, susut {n(Number(spk.susut).toFixed(3), "g")}</dd>
                  <dt className="text-muted">Selesai</dt><dd>{datetime(spk.closed_at)}</dd>
                </dl>
              ) : (
                <p className="text-[13px] text-muted">Serial berasal dari saldo awal sebelum sistem berjalan, tanpa riwayat SPK.</p>
              )}
              {inputs.length > 0 && (
                <table className="tbl mt-3">
                  <thead><tr><th>Lot bahan</th><th className="r">Dipakai</th><th>PO / vendor</th></tr></thead>
                  <tbody>
                    {inputs.map((i, k) => (
                      <tr key={k}>
                        <td><div className="code">{i.lot_code}</div><div className="text-[11.5px] text-muted">{i.mcode}</div></td>
                        <td className="r">{Number(i.weight_gr) ? n(i.weight_gr, "g") : n(i.qty, "pcs")}</td>
                        <td><div className="code text-[11.5px]">{i.po_no ? `${i.po_no} / ${i.gr_no}` : "saldo awal"}</div><div className="text-[12px] text-muted">{i.vname ?? "–"}</div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </div>

          <div className="space-y-5">
            <Card title="Penjualan (SD)" flush>
              {sales.length === 0 ? (
                <Empty>Belum pernah dijual.</Empty>
              ) : (
                <table className="tbl">
                  <tbody>
                    {sales.map((s) => (
                      <tr key={s.so_id}>
                        <td><Link href={`/sd/so/${s.so_id}`} className="code link">{s.so_no}</Link><div className="text-[12px] text-muted">{s.cname} · {s.lname}</div></td>
                        <td className="code">{s.inv_no ?? "–"}</td>
                        <td className="r">{idr(s.amount)}</td>
                        <td>{s.returned ? <Badge tone="bad">diretur</Badge> : <Badge s={s.status} />}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
            <Card title="Pergerakan stok" flush>
              {moves.length === 0 ? (
                <Empty>Tidak ada pergerakan tercatat.</Empty>
              ) : (
                <ol className="divide-y divide-line">
                  {moves.map((m) => (
                    <li key={m.id} className="flex items-start justify-between gap-3 px-4 py-2.5 text-[13px]">
                      <div>
                        <div className="font-medium">{MOVE[m.mtype] ?? m.mtype}</div>
                        <div className="text-[12px] text-muted">
                          <span className="code">{m.ref_doc}</span> · {m.from_loc ?? "–"} → {m.to_loc ?? "keluar"}
                        </div>
                      </div>
                      <div className="text-right text-[12px] text-muted">{datetime(m.created_at)}<div>{m.user_name}</div></div>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
