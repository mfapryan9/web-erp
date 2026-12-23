import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { one } from "@/lib/db";
import { date, idr, today } from "@/lib/fmt";
import { PrintButton } from "@/components/print-button";

export const metadata: Metadata = { title: "Surat pengingat tagihan" };

/** Surat pengingat tagihan (dunning, FR-21) untuk dicetak atau dikirim ke pelanggan. */
export default async function PengingatPage({ params }: PageProps<"/fi/ar/pengingat/[id]">) {
  const { id } = await params;
  const inv = await one<{ no: string; amount: number; paid: number; due_date: string; due: string; created_at: string; so_no: string; cname: string; caddr: string | null; level: number; last: string | null }>(
    `select i.no, i.amount, i.paid, i.due_date, to_char(i.due_date,'YYYY-MM-DD') due, i.created_at, so.no so_no, c.name cname, c.address caddr,
       (select count(*) from dunning d where d.invoice_id=i.id)::int level, (select max(created_at) from dunning d where d.invoice_id=i.id) last
     from invoice i join sales_order so on so.id=i.so_id join customer c on c.id=i.customer_id where i.id=$1`, [Number(id)]);
  if (!inv) notFound();
  const days = Math.max(0, Math.round((Date.parse(today()) - Date.parse(inv.due)) / 864e5));
  const sisa = Number(inv.amount) - Number(inv.paid);

  return (
    <>
      <div className="no-print mb-4 flex gap-2">
        <PrintButton label="Cetak surat pengingat" />
        <Link href="/fi/ar" className="btn">Kembali ke piutang</Link>
      </div>
      <article className="mx-auto max-w-[760px] rounded-[14px] border border-line bg-white p-8 text-[13.5px] leading-relaxed print:max-w-none print:border-0 print:p-0">
        <header className="flex items-start justify-between border-b border-ink pb-4">
          <div><div className="text-[18px] font-bold">PT Megah Abadi</div><div className="text-muted">Bagian Keuangan</div></div>
          <div className="text-right"><div className="font-bold">PENGINGAT TAGIHAN {inv.level ? `KE-${inv.level}` : ""}</div><div className="text-muted">{date(inv.last ?? today())}</div></div>
        </header>
        <p className="mt-5">Kepada Yth.<br /><b>{inv.cname}</b>{inv.caddr && <><br />{inv.caddr}</>}</p>
        <p className="mt-4">
          Kami informasikan bahwa faktur <b className="code">{inv.no}</b> (sales order {inv.so_no}) tertanggal {date(inv.created_at)} telah melewati jatuh tempo
          pada {date(inv.due_date)} ({days} hari). Sisa tagihan yang belum kami terima sebesar <b>{idr(sisa)}</b> dari total {idr(inv.amount)}.
        </p>
        <p className="mt-3">Mohon pembayaran dapat dilakukan dalam 7 hari sejak surat ini diterima. Apabila pembayaran telah dilakukan, mohon abaikan surat ini dan kirimkan bukti transfer kepada kami.</p>
        <p className="mt-10">Hormat kami,<br /><br /><br />Bagian Keuangan PT Megah Abadi</p>
      </article>
    </>
  );
}
