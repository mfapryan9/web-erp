"use server";

import { tx } from "@/lib/db";
import { act, type ActionState } from "@/lib/action";
import { requireRole, UserError } from "@/lib/auth";
import { logInt, nextNo, num, postJournal, str } from "@/lib/erp";
import { addDays, today } from "@/lib/fmt";

const CASH_ACC: Record<string, string> = { TUNAI: "1101", TRANSFER: "1102", KARTU: "1102" };

/** Penerimaan pembayaran pelanggan dan clearing ke faktur (F-28 / F-32). */
export async function postPayment(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("KEUANGAN", "SALES");
    const invId = num(fd.get("invoice_id"), "Faktur");
    const method = String(fd.get("method") || "TUNAI");
    if (!CASH_ACC[method]) throw new UserError("Metode pembayaran tidak dikenal.");
    return tx(async (t) => {
      const inv = await t.one<{ id: number; no: string; amount: number; paid: number; status: string; so_id: number; branch: string }>(
        "select * from invoice where id=$1 for update", [invId]);
      if (!inv || inv.status !== "OPEN") throw new UserError("Faktur sudah lunas.");
      const open = Number(inv.amount) - Number(inv.paid);
      const amount = Math.round(fd.get("amount") ? num(fd.get("amount"), "Jumlah bayar") : open);
      if (amount > open + 1) throw new UserError(`Jumlah melebihi sisa tagihan Rp${Math.round(open).toLocaleString("id-ID")}.`);
      const no = await nextNo(t, "RCV");
      await t.q("insert into payment (no, invoice_id, amount, method, branch, user_name) values ($1,$2,$3,$4,$5,$6)", [
        no, invId, amount, method, inv.branch, s.username,
      ]);
      const paid = Number(inv.paid) + amount;
      const lunas = paid >= Number(inv.amount) - 1;
      await t.q("update invoice set paid=$2, status=$3 where id=$1", [invId, paid, lunas ? "PAID" : "OPEN"]);
      if (lunas) await t.q("update sales_order set status='PAID' where id=$1 and status='INVOICED'", [inv.so_id]);
      const jv = await postJournal(t, { source: "FI", ref: no, branch: inv.branch, memo: `Pembayaran ${inv.no} (${method.toLowerCase()})`, user: s.username }, [
        { acc: CASH_ACC[method], d: amount }, { acc: "1201", k: amount },
      ]);
      return `${no}: Rp${amount.toLocaleString("id-ID")} diterima, ${lunas ? "faktur lunas" : "sisa tagihan masih terbuka"}. Jurnal ${jv}.`;
    });
  });
}

/** Invoice verification: 3-way matching PO, GR, dan tagihan vendor (MIRO). */
export async function postVendorInvoice(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("KEUANGAN");
    const grId = num(fd.get("gr_id"), "GR");
    const vinv = str(fd.get("vendor_inv_no"), "Nomor tagihan vendor");
    const amount = Math.round(num(fd.get("amount"), "Nilai tagihan"));
    return tx(async (t) => {
      const g = await t.one<{ no: string; qty: number; value: number; invoiced: boolean; qc: string; po_id: number; po_no: string; price: number; vendor_id: number; po_qty: number }>(
        `select gr.*, po.no po_no, po.price, po.vendor_id, po.qty po_qty from goods_receipt gr join purchase_order po on po.id=gr.po_id where gr.id=$1 for update of gr`,
        [grId]);
      if (!g || g.qc !== "PASS") throw new UserError("GR tidak valid untuk ditagihkan.");
      if (g.invoiced) throw new UserError("GR ini sudah ditagihkan.");
      const expected = Math.round(Number(g.qty) * Number(g.price));
      const variance = amount - expected;
      const tol = Math.max(1000, expected * 0.01);
      if (Math.abs(variance) > tol) {
        throw new UserError(
          `3-way match gagal: PO ${g.po_no} × GR ${g.no} = Rp${expected.toLocaleString("id-ID")}, tagihan Rp${amount.toLocaleString("id-ID")} (selisih melebihi toleransi 1%). Tagihan ditahan.`,
        );
      }
      const no = await nextNo(t, "VI");
      await t.q(
        `insert into vendor_invoice (no, vendor_inv_no, gr_id, po_id, vendor_id, amount, variance, due_date, user_name) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [no, vinv, grId, g.po_id, g.vendor_id, amount, variance, addDays(today(), 30), s.username]);
      await t.q("update goods_receipt set invoiced=true where id=$1", [grId]);
      const jv = await postJournal(t, { source: "FI", ref: no, int: "INT-07", memo: `Tagihan vendor ${vinv} atas ${g.po_no}/${g.no}`, user: s.username }, [
        { acc: "2102", d: expected },
        { acc: "5202", d: Math.max(variance, 0), k: Math.max(-variance, 0) },
        { acc: "2101", k: amount },
      ]);
      await logInt(t, "INT-07", no, { po: g.po_no, gr: g.no, invoice: vinv, expected, amount, variance, matched: true }, s.username);
      return `${no} diposting. PO, GR, dan tagihan cocok${variance ? ` (selisih harga Rp${variance.toLocaleString("id-ID")})` : ""}. Jurnal ${jv}.`;
    });
  });
}

export async function payVendor(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("KEUANGAN");
    const id = num(fd.get("id"), "Tagihan");
    return tx(async (t) => {
      const vi = await t.one<{ no: string; amount: number; paid: number; status: string; vendor_inv_no: string }>(
        "select * from vendor_invoice where id=$1 for update", [id]);
      if (!vi || vi.status !== "POSTED") throw new UserError("Tagihan sudah dibayar.");
      const amount = Number(vi.amount) - Number(vi.paid);
      const no = await nextNo(t, "PAY");
      await t.q("insert into vendor_payment (no, vendor_invoice_id, amount, user_name) values ($1,$2,$3,$4)", [no, id, amount, s.username]);
      await t.q("update vendor_invoice set paid=amount, status='PAID' where id=$1", [id]);
      const jv = await postJournal(t, { source: "FI", ref: no, memo: `Pembayaran ${vi.vendor_inv_no} (${vi.no})`, user: s.username }, [
        { acc: "2101", d: amount }, { acc: "1102", k: amount },
      ]);
      await logInt(t, "INT-07", no, { payment: no, vendor_invoice: vi.no, amount }, s.username);
      return `${no}: hutang Rp${Math.round(amount).toLocaleString("id-ID")} dibayar dari bank. Jurnal ${jv}.`;
    });
  });
}

/** Jurnal umum manual (FB50). */
export async function manualJournal(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("KEUANGAN");
    const memo = str(fd.get("memo"), "Keterangan");
    const branch = String(fd.get("branch") || "PUSAT");
    const accs = fd.getAll("acc").map(String);
    const ds = fd.getAll("debit").map((x) => Math.round(Number(String(x).replace(/\./g, "")) || 0));
    const ks = fd.getAll("credit").map((x) => Math.round(Number(String(x).replace(/\./g, "")) || 0));
    const lines = accs.map((a, i) => ({ acc: a, d: ds[i], k: ks[i] })).filter((l) => l.acc && (l.d || l.k));
    if (lines.length < 2) throw new UserError("Jurnal minimal dua baris.");
    const td = lines.reduce((a, l) => a + l.d, 0);
    const tk = lines.reduce((a, l) => a + l.k, 0);
    if (td !== tk) throw new UserError(`Debit (${td.toLocaleString("id-ID")}) dan kredit (${tk.toLocaleString("id-ID")}) tidak seimbang.`);
    return tx(async (t) => {
      const jv = await postJournal(t, { source: "FI", ref: "MANUAL", branch, memo, user: s.username, date: String(fd.get("date") || "") || undefined }, lines);
      return `Jurnal ${jv} diposting.`;
    });
  });
}
