import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { one, q } from "@/lib/db";
import { date, idr, n } from "@/lib/fmt";
import { PrintButton } from "@/components/print-button";

export const metadata: Metadata = { title: "Cetak dokumen" };

/** Surat jalan (FR-11) dan faktur penjualan siap cetak, termasuk printer thermal/A4. */
export default async function CetakPage({ params, searchParams }: PageProps<"/sd/so/[id]/cetak">) {
  const { id } = await params;
  const sp = await searchParams;
  const doc = sp.doc === "faktur" ? "faktur" : sp.doc === "quotation" ? "quotation" : "sj";
  const priced = doc !== "sj";
  const so = await one<{ id: number; no: string; order_date: string; valid_until: string | null; due_date: string | null; total: number; cname: string; caddr: string | null; cphone: string | null; lname: string; lcode: string }>(
    `select so.id, so.no, so.order_date, so.valid_until, so.due_date, so.total, c.name cname, c.address caddr, c.phone cphone, l.name lname, l.code lcode
     from sales_order so join customer c on c.id=so.customer_id join location l on l.code=so.location_code where so.id=$1`, [Number(id)]);
  if (!so) notFound();
  const [lines, dlv, inv] = await Promise.all([
    q<{ lot_code: string | null; mcode: string; mname: string; weight_gr: number; kadar: number | null; price_per_gram: number; ongkos: number; stone_amt: number; discount: number; amount: number; returned: boolean }>(
      `select l.code lot_code, m.code mcode, m.name mname, sl.weight_gr, m.kadar, sl.price_per_gram, sl.ongkos, sl.stone_amt, sl.discount, sl.amount, sl.returned
       from so_line sl join material m on m.id=sl.material_id left join lot l on l.id=sl.lot_id where sl.so_id=$1 order by sl.id`, [so.id]),
    one<{ no: string; created_at: string; user_name: string; picked_serials: string | null }>("select * from delivery where so_id=$1", [so.id]),
    one<{ no: string; amount: number; paid: number; due_date: string; status: string; created_at: string }>("select * from invoice where so_id=$1 and kind='INV'", [so.id]),
  ]);
  if (doc === "sj" && !dlv) notFound();
  if (doc === "faktur" && !inv) notFound();

  return (
    <>
      <div className="no-print mb-4 flex items-center gap-2">
        <PrintButton label={doc === "sj" ? "Cetak surat jalan" : doc === "faktur" ? "Cetak faktur" : "Cetak quotation"} />
        <Link href={`/sd/so/${so.id}`} className="btn">Kembali ke {so.no}</Link>
      </div>
      <article className="mx-auto max-w-[760px] rounded-[14px] border border-line bg-white p-8 text-[13px] print:max-w-none print:border-0 print:p-0">
        <header className="flex items-start justify-between border-b border-ink pb-4">
          <div>
            <div className="text-[18px] font-bold">PT Megah Abadi</div>
            <div className="text-muted">Manufaktur perhiasan emas &amp; perak · {so.lname}</div>
          </div>
          <div className="text-right">
            <div className="text-[18px] font-bold tracking-wide">{doc === "sj" ? "SURAT JALAN" : doc === "faktur" ? "FAKTUR PENJUALAN" : "QUOTATION / PENAWARAN"}</div>
            <div className="code text-[13px]">{doc === "sj" ? dlv!.no : doc === "faktur" ? inv!.no : so.no}</div>
            <div className="text-muted">{date(doc === "sj" ? dlv!.created_at : doc === "faktur" ? inv!.created_at : so.order_date)}</div>
          </div>
        </header>

        <section className="grid grid-cols-2 gap-6 py-4">
          <div>
            <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">Kepada</div>
            <div className="font-semibold">{so.cname}</div>
            {so.caddr && <div>{so.caddr}</div>}
            {so.cphone && <div>{so.cphone}</div>}
          </div>
          <div className="text-right">
            {doc === "quotation" ? (
              <>
                <div><span className="text-muted">Berlaku sampai:</span> <b>{date(so.valid_until)}</b></div>
                <div><span className="text-muted">Estimasi selesai:</span> {date(so.due_date)}</div>
              </>
            ) : (
              <div><span className="text-muted">Sales order:</span> <span className="code">{so.no}</span> · {date(so.order_date)}</div>
            )}
            {doc === "faktur" && <div><span className="text-muted">Surat jalan:</span> <span className="code">{dlv?.no ?? "–"}</span></div>}
            {doc === "faktur" && <div><span className="text-muted">Jatuh tempo:</span> {date(inv!.due_date)}</div>}
            {doc === "sj" && <div><span className="text-muted">Lokasi asal:</span> {so.lcode}</div>}
          </div>
        </section>

        <table className="w-full border-collapse text-[12.5px]">
          <thead>
            <tr className="border-y border-ink text-left">
              <th className="py-1.5">No</th><th>Serial</th><th>Barang</th><th className="text-right">Berat</th><th className="text-right">Kadar</th>
              {priced && <><th className="text-right">Harga/g</th><th className="text-right">Ongkos+batu</th><th className="text-right">Diskon</th><th className="text-right">Jumlah</th></>}
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i} className="border-b border-line">
                <td className="py-1.5">{i + 1}</td>
                <td className="code">{l.lot_code ?? "–"}</td>
                <td>{l.mname}{l.returned && " (diretur)"}</td>
                <td className="text-right tabular-nums">{n(l.weight_gr, "g")}</td>
                <td className="text-right">{l.kadar ? `${n(l.kadar)}%` : "–"}</td>
                {priced && (
                  <>
                    <td className="text-right tabular-nums">{idr(l.price_per_gram)}</td>
                    <td className="text-right tabular-nums">{idr(Number(l.ongkos) + Number(l.stone_amt))}</td>
                    <td className="text-right tabular-nums">{Number(l.discount) ? `−${idr(l.discount)}` : "–"}</td>
                    <td className="text-right font-semibold tabular-nums">{idr(l.amount)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
          {doc === "faktur" && (
            <tfoot>
              <tr><td colSpan={8} className="pt-3 text-right font-semibold">Total</td><td className="pt-3 text-right font-bold tabular-nums">{idr(inv!.amount)}</td></tr>
              <tr><td colSpan={8} className="text-right text-muted">Sudah dibayar</td><td className="text-right tabular-nums">{idr(inv!.paid)}</td></tr>
              <tr><td colSpan={8} className="text-right font-semibold">Sisa tagihan</td><td className="text-right font-semibold tabular-nums">{idr(Number(inv!.amount) - Number(inv!.paid))}</td></tr>
            </tfoot>
          )}
        </table>

        {doc === "quotation" && (
          <>
            <p className="mt-3 text-right text-[14px]">Total penawaran: <b className="tabular-nums">{idr(so.total)}</b></p>
            <p className="mt-4 text-[12px] text-muted">Harga dihitung dari berat estimasi BOM × harga emas per gram hari ini + ongkos + batu − diskon. Harga final mengikuti berat aktual barang jadi saat pengiriman. Penawaran berlaku sampai {date(so.valid_until)}.</p>
          </>
        )}
        {doc === "quotation" ? null : doc === "sj" ? (
          <>
            <p className="mt-3 text-[12px] text-muted">Jumlah barang: {lines.length} pcs · total berat {n(lines.reduce((a, l) => a + Number(l.weight_gr), 0).toFixed(2), "g")}. Serial dipindai saat picking oleh {dlv!.user_name}.</p>
            <div className="mt-10 grid grid-cols-3 gap-6 text-center text-[12px]">
              {["Disiapkan (gudang)", "Dibawa (kurir)", "Diterima (pelanggan)"].map((r) => (
                <div key={r}><div className="h-16" /><div className="border-t border-ink pt-1">{r}</div></div>
              ))}
            </div>
          </>
        ) : (
          <p className="mt-6 text-[12px] text-muted">Status: {inv!.status === "PAID" ? "LUNAS" : "BELUM LUNAS"}. Pembayaran melalui transfer ke rekening PT Megah Abadi atau tunai di toko. Barang yang sudah dibeli dapat diretur sesuai ketentuan dengan menunjukkan faktur ini.</p>
        )}
      </article>
    </>
  );
}
