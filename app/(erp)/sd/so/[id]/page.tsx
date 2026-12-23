import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { one, q } from "@/lib/db";
import { date, datetime, idr, n } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Field, IntTag, PageHeader } from "@/components/ui";
import { addCustomLine, addSerial, cancelSO, confirmSO, convertQuotation, deliverSO, invoiceSO, removeLine } from "../../actions";
import { postPayment } from "../../../fi/actions";

export const metadata: Metadata = { title: "Detail sales order" };

const STEPS = ["DRAFT", "CONFIRMED", "DELIVERED", "INVOICED", "PAID"];

export default async function SODetail({ params }: PageProps<"/sd/so/[id]">) {
  const { id } = await params;
  const so = await one<{ id: number; no: string; status: string; so_type: string; valid_until: string | null; order_date: string; due_date: string | null; total: number; note: string | null; created_by: string; location_code: string; lname: string; cname: string; ctype: string; credit_limit: number; term_days: number }>(
    `select so.*, l.name lname, c.name cname, c.type ctype, c.credit_limit, c.term_days from sales_order so
     join location l on l.code=so.location_code join customer c on c.id=so.customer_id where so.id=$1`, [Number(id)]);
  if (!so) notFound();

  const [lines, spks, avail, fgs, inv, dlv, prices] = await Promise.all([
    q<{ id: number; mcode: string; mname: string; lot_code: string | null; qty: number; weight_gr: number; price_per_gram: number; ongkos: number; stone_amt: number; discount: number; amount: number; returned: boolean }>(
      `select sl.*, m.code mcode, m.name mname, l.code lot_code from so_line sl join material m on m.id=sl.material_id left join lot l on l.id=sl.lot_id
       where sl.so_id=$1 order by sl.id`, [so.id]),
    q<{ id: number; no: string; status: string; due_date: string; qty: number; mcode: string; done: number; total: number }>(
      `select s.id, s.no, s.status, s.due_date, s.qty, m.code mcode,
         (select count(*) from spk_op o where o.spk_id=s.id and o.status='DONE')::int done, (select count(*) from spk_op o where o.spk_id=s.id)::int total
       from spk s join material m on m.id=s.material_id where s.so_id=$1 order by s.id`, [so.id]),
    q<{ code: string; mcode: string; mname: string; weight_gr: number }>(
      `select l.code, m.code mcode, m.name mname, l.weight_gr from lot l join material m on m.id=l.material_id
       where l.location_code=$1 and l.status='AVAILABLE' and m.mtype='FG' order by m.code, l.code`, [so.location_code]),
    q<{ id: number; code: string; name: string }>(
      "select m.id, m.code, m.name from material m where m.mtype='FG' and exists (select 1 from bom b where b.material_id=m.id and b.status='ACTIVE') order by code"),
    one<{ id: number; no: string; amount: number; paid: number; status: string; due_date: string }>("select * from invoice where so_id=$1 and kind='INV'", [so.id]),
    one<{ no: string; created_at: string; user_name: string }>("select * from delivery where so_id=$1", [so.id]),
    q<{ metal: string; kadar: number; price_per_gram: number; valid_from: string }>(
      "select distinct on (metal, kadar) metal, kadar, price_per_gram, valid_from from price_condition order by metal, kadar, valid_from desc, id desc"),
  ]);

  const quote = so.status === "QUOTATION";
  const draft = so.status === "DRAFT" || quote;
  const step = STEPS.indexOf(so.status);
  const hasCustom = lines.some((l) => !l.lot_code);

  return (
    <>
      <PageHeader
        module="SD · Sales"
        tcode="VA02 / VA03"
        title={`${so.no} · ${so.cname}`}
        desc={<>{so.lname} · {so.so_type === "PESANAN" ? "Pesanan khusus" : "Ready stock"} · dibuat {so.created_by}, {date(so.order_date)}{so.due_date && <> · janji selesai {date(so.due_date)}</>}</>}
      >
        <Badge s={so.status} />
        {dlv && <Link href={`/sd/so/${so.id}/cetak?doc=sj`} className="btn">Cetak surat jalan</Link>}
        {inv && <Link href={`/sd/so/${so.id}/cetak?doc=faktur`} className="btn">Cetak faktur</Link>}
        <Link href="/sd/so" className="btn">Daftar SO</Link>
      </PageHeader>

      {so.status !== "CANCELLED" && !quote && (
        <ol className="mb-6 grid grid-cols-1 gap-3 rounded-[14px] border border-line bg-panel px-6 py-4 text-[13px] md:grid-cols-5 md:gap-2" aria-label="Progres sales order">
          {["Draft", "Dikonfirmasi", "Dikirim (GI)", "Difakturkan", "Lunas"].map((label, i, all) => {
            // Lunas adalah langkah terakhir: saat tercapai, semua langkah dianggap selesai.
            const done = i < step || step === all.length - 1;
            const active = i === step && !done;
            return (
              <li key={label} className="flex items-center gap-2" aria-current={active ? "step" : undefined}>
                <span
                  className={`grid size-7 shrink-0 place-items-center rounded-full font-semibold tabular-nums ${
                    done ? "bg-ok-soft text-ok" : active ? "bg-forest text-white" : "border border-line bg-paper text-muted"
                  }`}
                >
                  {done ? (
                    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  ) : (
                    i + 1
                  )}
                </span>
                <span className={`whitespace-nowrap ${done || active ? "font-medium text-ink" : "text-muted"}`}>
                  {label}
                  {done && <span className="sr-only"> (selesai)</span>}
                </span>
                {i < all.length - 1 && <span className={`hidden h-px min-w-2 flex-1 xl:block ${done ? "bg-ok" : "bg-divider"}`} aria-hidden />}
              </li>
            );
          })}
        </ol>
      )}

      <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-4">
          <Card title="Barang" aside={<span className="text-ink">Total <b>{idr(so.total)}</b></span>} flush>
            <table className="tbl">
              <thead>
                <tr><th>Serial / produk</th><th className="r">Berat</th><th className="r">Harga/g</th><th className="r">Ongkos</th><th className="r">Batu</th><th className="r">Diskon</th><th className="r">Jumlah</th>{draft && <th />}</tr>
              </thead>
              <tbody>
                {lines.length === 0 && (
                  <tr><td colSpan={8} className="py-6 text-center text-muted">Belum ada barang. Scan serial atau tambah baris pesanan.</td></tr>
                )}
                {lines.map((l) => (
                  <tr key={l.id}>
                    <td>
                      {l.lot_code ? <Link href={`/sd/telusur?sn=${l.lot_code}`} className="code link">{l.lot_code}</Link> : <Badge tone="gold">pesanan · {l.qty} pcs</Badge>}
                      {l.returned && <> <Badge tone="bad">diretur</Badge></>}
                      <div className="text-[12px] text-muted"><span className="code">{l.mcode}</span> {l.mname}</div>
                    </td>
                    <td className="r">{n(l.weight_gr, "g")}{!l.lot_code && <div className="text-[11px] text-muted">estimasi BOM</div>}</td>
                    <td className="r">{idr(l.price_per_gram)}</td>
                    <td className="r">{idr(l.ongkos)}</td>
                    <td className="r">{Number(l.stone_amt) ? idr(l.stone_amt) : "–"}</td>
                    <td className="r">{Number(l.discount) ? <span className="text-bad">−{idr(l.discount)}</span> : "–"}</td>
                    <td className="r font-medium">{idr(l.amount)}</td>
                    {draft && (
                      <td className="text-right">
                        <ActionForm action={removeLine} submit="Hapus" variant="inline" tone="danger">
                          <input type="hidden" name="line_id" value={l.id} />
                        </ActionForm>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {draft && (
              <div className="grid gap-4 border-t border-line bg-paper/40 p-4 md:grid-cols-2">
                {quote ? (
                  <p className="text-[12.5px] text-muted">Quotation hanya memuat pesanan khusus (produksi) dan tidak mereservasi stok. Barang ready ditambahkan setelah dikonversi menjadi SO.</p>
                ) : (
                <ActionForm action={addSerial} submit="Tambah">
                  <input type="hidden" name="so_id" value={so.id} />
                  <Field label="Scan barcode serial FG" hint={`${avail.length} serial tersedia di ${so.lname} (cek stok INT-02)`}>
                    <input name="serial" list="avail" className="inp font-mono uppercase" placeholder="SN-000001" autoFocus />
                  </Field>
                  <datalist id="avail">
                    {avail.map((a) => <option key={a.code} value={a.code}>{a.mcode} · {a.weight_gr} g</option>)}
                  </datalist>
                </ActionForm>
                )}
                <ActionForm action={addCustomLine} submit="Tambah pesanan" tone="default">
                  <input type="hidden" name="so_id" value={so.id} />
                  <div className="grid grid-cols-[1fr_70px] gap-2">
                    <Field label="Pesanan khusus (produksi)">
                      <select name="material_id" className="inp">
                        {fgs.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}
                      </select>
                    </Field>
                    <Field label="Qty"><input name="qty" defaultValue={1} className="inp" inputMode="numeric" /></Field>
                  </div>
                </ActionForm>
              </div>
            )}
          </Card>

          {spks.length > 0 && (
            <Card title={<>Status produksi pesanan <IntTag code="INT-03" /></>} flush>
              <table className="tbl">
                <thead><tr><th>SPK</th><th>Produk</th><th className="r">Qty</th><th>Progres operasi</th><th>Estimasi selesai</th><th>Status</th></tr></thead>
                <tbody>
                  {spks.map((s) => (
                    <tr key={s.id}>
                      <td><Link href={`/pp/spk/${s.id}`} className="code link">{s.no}</Link></td>
                      <td className="code">{s.mcode}</td>
                      <td className="r">{s.qty}</td>
                      <td>{s.total ? `${s.done}/${s.total} operasi` : "belum dirilis"}</td>
                      <td>{date(s.due_date)}</td>
                      <td><Badge s={s.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card title="Langkah berikutnya">
            {quote && (
              <div className="space-y-3">
                <p className="text-[13px] text-muted">
                  Quotation berlaku sampai <b className="text-ink">{date(so.valid_until)}</b>. Cetak dan kirim ke pelanggan; jika disetujui, konversi menjadi sales order.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/sd/so/${so.id}/cetak?doc=quotation`} className="btn">Cetak quotation</Link>
                  <ActionForm action={convertQuotation} submit="Konversi ke sales order" variant="inline">
                    <input type="hidden" name="so_id" value={so.id} />
                  </ActionForm>
                </div>
              </div>
            )}
            {so.status === "DRAFT" && (
              <div className="space-y-3">
                <p className="text-[13px] text-muted">
                  Konfirmasi memeriksa batas kredit{so.ctype === "RESELLER" ? ` (limit ${idr(so.credit_limit)})` : ""}.
                  {hasCustom && <> Baris pesanan dikirim ke PP sebagai demand MRP (<IntTag code="INT-01" />).</>}
                </p>
                <ActionForm action={confirmSO} submit="Konfirmasi sales order">
                  <input type="hidden" name="so_id" value={so.id} />
                </ActionForm>
              </div>
            )}
            {so.status === "CONFIRMED" && (
              <div className="space-y-3">
                <p className="text-[13px] text-muted">
                  Buat delivery order: serial dipindai saat picking, surat jalan dicetak, goods issue mengurangi stok MM (<IntTag code="INT-04" />) dan membentuk jurnal HPP.
                  {hasCustom && " Baris pesanan baru bisa dikirim setelah SPK-nya lulus QC."}
                </p>
                <ActionForm action={deliverSO} submit="Posting pengiriman & goods issue">
                  <input type="hidden" name="so_id" value={so.id} />
                  {lines.some((l) => l.lot_code) && (
                    <label className="block">
                      <span className="lbl">Scan serial saat picking</span>
                      <textarea name="picked" rows={2} className="inp font-mono uppercase" placeholder="Scan satu per satu, pisahkan dengan Enter" />
                      <span className="mt-1 block text-[12px] text-muted">Harus sama dengan serial di SO: {lines.filter((l) => l.lot_code).map((l) => l.lot_code).join(", ")}</span>
                    </label>
                  )}
                </ActionForm>
              </div>
            )}
            {so.status === "DELIVERED" && (
              <div className="space-y-3">
                <p className="text-[13px] text-muted">Faktur otomatis membentuk jurnal piutang dan pendapatan di FI. Jatuh tempo {so.term_days ? `${so.term_days} hari` : "saat itu juga"}.</p>
                <ActionForm action={invoiceSO} submit="Terbitkan faktur">
                  <input type="hidden" name="so_id" value={so.id} />
                </ActionForm>
              </div>
            )}
            {inv && inv.status === "OPEN" && (
              <div className="space-y-3">
                <p className="text-[13px] text-muted">
                  Faktur <span className="code">{inv.no}</span> · sisa {idr(Number(inv.amount) - Number(inv.paid))} · jatuh tempo {date(inv.due_date)}
                </p>
                <ActionForm action={postPayment} submit="Terima pembayaran">
                  <input type="hidden" name="invoice_id" value={inv.id} />
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Metode">
                      <select name="method" className="inp">
                        <option value="TUNAI">Tunai</option>
                        <option value="TRANSFER">Transfer</option>
                        <option value="KARTU">Kartu</option>
                      </select>
                    </Field>
                    <Field label="Jumlah">
                      <input name="amount" className="inp" defaultValue={Number(inv.amount) - Number(inv.paid)} inputMode="numeric" />
                    </Field>
                  </div>
                </ActionForm>
              </div>
            )}
            {so.status === "PAID" && <p className="text-[13px] text-ok">Order selesai: barang terkirim dan faktur {inv?.no} lunas.</p>}
            {so.status === "CANCELLED" && <p className="text-[13px] text-muted">Order dibatalkan.</p>}
            {["DRAFT", "CONFIRMED"].includes(so.status) && (
              <div className="mt-4 border-t border-line pt-3">
                <ActionForm action={cancelSO} submit="Batalkan order" tone="danger" variant="inline" confirm="Batalkan sales order ini?">
                  <input type="hidden" name="so_id" value={so.id} />
                </ActionForm>
              </div>
            )}
          </Card>

          <Card title="Dokumen terkait">
            <dl className="grid grid-cols-[110px_1fr] gap-y-1.5 text-[13px]">
              <dt className="text-muted">Delivery</dt>
              <dd>{dlv ? <><span className="code">{dlv.no}</span> · {dlv.user_name} · {datetime(dlv.created_at)}</> : "–"}</dd>
              <dt className="text-muted">Faktur</dt>
              <dd>{inv ? <><span className="code">{inv.no}</span> · {idr(inv.amount)} <Badge s={inv.status} /></> : "–"}</dd>
              <dt className="text-muted">Catatan</dt>
              <dd>{so.note ?? "–"}</dd>
            </dl>
          </Card>

          <Card title="Harga berlaku (VK11)">
            <ul className="space-y-1 text-[13px]">
              {prices.map((p) => (
                <li key={`${p.metal}${p.kadar}`} className="flex justify-between">
                  <span>{p.metal === "AU" ? "Emas" : "Perak"} {n(p.kadar)}%</span>
                  <span className="tabular-nums">{idr(p.price_per_gram)}/g</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[12px] text-muted">Harga jual = berat × harga per gram + ongkos pembuatan + harga batu − diskon.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
