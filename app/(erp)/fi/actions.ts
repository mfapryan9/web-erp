"use server";

import { tx, type Tx } from "@/lib/db";
import { act, type ActionState } from "@/lib/action";
import { requireRole, UserError } from "@/lib/auth";
import { logInt, nextNo, num, postJournal, str, type JLine } from "@/lib/erp";
import { addDays, today } from "@/lib/fmt";

const CASH_ACC: Record<string, string> = { TUNAI: "1101", TRANSFER: "1102", KARTU: "1102" };

type OpenInv = { id: number; no: string; amount: number; paid: number; so_id: number; branch: string; customer_id: number };

/**
 * Mencatat satu penerimaan pembayaran dan mengalokasikannya ke faktur berurutan (FR-19, FR-20, ERD ALOKASI_BAYAR).
 * Jurnal Kas/Bank (D) / Piutang (K) dibuat per cabang faktur agar laporan per cabang tetap benar.
 */
async function receive(t: Tx, user: string, method: string, amount: number, invoices: OpenInv[]) {
  let left = amount;
  const alloc: { inv: OpenInv; amt: number }[] = [];
  for (const inv of invoices) {
    if (left <= 0) break;
    const amt = Math.min(left, Math.round(Number(inv.amount) - Number(inv.paid)));
    if (amt > 0) { alloc.push({ inv, amt }); left -= amt; }
  }
  if (!alloc.length) throw new UserError("Tidak ada faktur terbuka untuk dialokasikan.");
  if (left > 1) throw new UserError(`Pembayaran melebihi sisa tagihan sebesar Rp${Math.round(left).toLocaleString("id-ID")}.`);
  const no = await nextNo(t, "RCV");
  const p = await t.one<{ id: number }>(
    "insert into payment (no, invoice_id, customer_id, amount, method, branch, user_name) values ($1,$2,$3,$4,$5,$6,$7) returning id",
    [no, alloc.length === 1 ? alloc[0].inv.id : null, alloc[0].inv.customer_id, amount, method, alloc[0].inv.branch, user],
  );
  const jvs: string[] = [];
  for (const { inv, amt } of alloc) {
    await t.q("insert into payment_alloc (payment_id, invoice_id, amount) values ($1,$2,$3)", [p!.id, inv.id, amt]);
    const paid = Number(inv.paid) + amt;
    const lunas = paid >= Number(inv.amount) - 1;
    await t.q("update invoice set paid=$2, status=$3 where id=$1", [inv.id, paid, lunas ? "PAID" : "OPEN"]);
    if (lunas) await t.q("update sales_order set status='PAID' where id=$1 and status='INVOICED'", [inv.so_id]);
  }
  const byBranch = new Map<string, number>();
  for (const { inv, amt } of alloc) byBranch.set(inv.branch, (byBranch.get(inv.branch) ?? 0) + amt);
  for (const [branch, amt] of byBranch) {
    jvs.push(await postJournal(t, { source: "FI", ref: no, branch, memo: `Pembayaran ${alloc.map((a) => a.inv.no).join(", ")} (${method.toLowerCase()})`, user }, [
      { acc: CASH_ACC[method], d: amt }, { acc: "1201", k: amt },
    ]));
  }
  const detail = alloc.map(({ inv, amt }) => `${inv.no} Rp${amt.toLocaleString("id-ID")}${Number(inv.paid) + amt >= Number(inv.amount) - 1 ? " (lunas)" : " (parsial)"}`).join("; ");
  return `${no}: Rp${amount.toLocaleString("id-ID")} diterima → ${detail}. Jurnal ${jvs.join(", ")}.`;
}

/** Penerimaan pembayaran untuk satu faktur (F-28), termasuk parsial. */
export async function postPayment(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("KEUANGAN", "SALES");
    const invId = num(fd.get("invoice_id"), "Faktur");
    const method = String(fd.get("method") || "TUNAI");
    if (!CASH_ACC[method]) throw new UserError("Metode pembayaran tidak dikenal.");
    return tx(async (t) => {
      const inv = await t.one<OpenInv & { status: string }>("select * from invoice where id=$1 for update", [invId]);
      if (!inv || inv.status !== "OPEN") throw new UserError("Faktur sudah lunas.");
      const open = Number(inv.amount) - Number(inv.paid);
      const amount = Math.round(fd.get("amount") ? num(fd.get("amount"), "Jumlah bayar") : open);
      if (amount > open + 1) throw new UserError(`Jumlah melebihi sisa tagihan Rp${Math.round(open).toLocaleString("id-ID")}.`);
      return receive(t, s.username, method, amount, [inv]);
    });
  });
}

/** Satu pembayaran pelanggan di-clearing ke beberapa faktur sekaligus (F-32, FR-20). Tanpa pilihan: faktur tertua dulu. */
export async function receiveCustomerPayment(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("KEUANGAN", "SALES");
    const customer = num(fd.get("customer_id"), "Pelanggan");
    const method = String(fd.get("method") || "TRANSFER");
    if (!CASH_ACC[method]) throw new UserError("Metode pembayaran tidak dikenal.");
    const amount = Math.round(num(fd.get("amount"), "Jumlah bayar"));
    const chosen = fd.getAll("invoice_ids").map(Number).filter(Boolean);
    return tx(async (t) => {
      const open = await t.q<OpenInv>(
        `select * from invoice where customer_id=$1 and status='OPEN' and kind='INV' ${chosen.length ? "and id = any($2::int[])" : ""}
         order by due_date, id for update`,
        chosen.length ? [customer, chosen] : [customer],
      );
      if (!open.length) throw new UserError("Pelanggan ini tidak punya faktur terbuka" + (chosen.length ? " pada pilihan tersebut." : "."));
      return receive(t, s.username, method, amount, open);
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

// ---------- Periode & tutup buku (OB52, FAGLGVTR) ----------

/** Buka atau tutup periode akuntansi YYYY-MM (FR-27). */
export async function setPeriod(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("KEUANGAN", "MANAGER");
    const period = str(fd.get("period"), "Periode");
    if (!/^\d{4}-\d{2}$/.test(period)) throw new UserError("Format periode harus YYYY-MM.");
    const close = fd.get("action") === "close";
    return tx(async (t) => {
      await t.q(
        `insert into period (period, status, closed_by, closed_at) values ($1,$2,$3, case when $2='CLOSED' then now() end)
         on conflict (period) do update set status=excluded.status, closed_by=excluded.closed_by, closed_at=excluded.closed_at`,
        [period, close ? "CLOSED" : "OPEN", close ? s.username : null],
      );
      return close ? `Periode ${period} ditutup. Jurnal baru ke periode ini akan ditolak.` : `Periode ${period} dibuka kembali.`;
    });
  });
}

/**
 * Pindah saldo tahunan (FR-28, FAGLGVTR): saldo akun pendapatan dan beban tahun YYYY dipindah ke Laba Ditahan
 * lewat jurnal penutup bertanggal 31 Desember.
 */
export async function closeYear(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("KEUANGAN");
    const year = str(fd.get("year"), "Tahun");
    if (!/^\d{4}$/.test(year)) throw new UserError("Tahun tidak valid.");
    return tx(async (t) => {
      const done = await t.one("select 1 from journal where source='CLOSING' and ref_doc=$1", [`TUTUP-${year}`]);
      if (done) throw new UserError(`Saldo tahun ${year} sudah dipindahkan.`);
      const rows = await t.q<{ code: string; type: string; d: number; k: number }>(
        `select a.code, a.type, coalesce(sum(jl.debit),0)::float8 d, coalesce(sum(jl.credit),0)::float8 k
         from account a join journal_line jl on jl.account_code=a.code join journal j on j.id=jl.journal_id
         where a.type in ('REVENUE','EXPENSE') and to_char(j.jdate,'YYYY')=$1 and j.source<>'CLOSING'
         group by a.code, a.type`, [year]);
      const lines: JLine[] = [];
      let profit = 0;
      for (const r of rows) {
        const bal = Math.round(Number(r.d) - Number(r.k)); // saldo debit
        if (!bal) continue;
        lines.push(bal > 0 ? { acc: r.code, k: bal } : { acc: r.code, d: -bal });
        profit -= bal;
      }
      if (!lines.length) throw new UserError(`Tidak ada saldo pendapatan/beban di tahun ${year}.`);
      lines.push(profit >= 0 ? { acc: "3201", k: profit } : { acc: "3201", d: -profit });
      const jv = await postJournal(
        t,
        { source: "CLOSING", ref: `TUTUP-${year}`, memo: `Jurnal penutup ${year}: laba rugi ke Laba Ditahan`, user: s.username, date: `${year}-12-31`, allowClosed: true },
        lines,
      );
      return `Saldo laba rugi ${year} (Rp${Math.round(profit).toLocaleString("id-ID")}) dipindahkan ke Laba Ditahan. Jurnal ${jv}.`;
    });
  });
}

// ---------- Bagan akun (FS00) ----------

/** Akun baru di bagan akun (FR-24). Saldo normal mengikuti kelompok akun. */
export async function createAccount(_: ActionState, fd: FormData) {
  return act(async () => {
    await requireRole("KEUANGAN");
    const code = str(fd.get("code"), "Nomor akun");
    if (!/^\d{4}$/.test(code)) throw new UserError("Nomor akun 4 digit, contoh 6105.");
    const name = str(fd.get("name"), "Nama akun");
    const type = str(fd.get("type"), "Kelompok");
    const normal = ({ ASSET: "D", EXPENSE: "D", LIABILITY: "K", EQUITY: "K", REVENUE: "K" } as Record<string, string>)[type];
    if (!normal) throw new UserError("Kelompok akun tidak dikenal.");
    return tx(async (t) => {
      if (await t.one("select 1 from account where code=$1", [code])) throw new UserError(`Akun ${code} sudah ada.`);
      await t.q("insert into account (code, name, type, normal) values ($1,$2,$3,$4)", [code, name, type, normal]);
      return `Akun ${code} ${name} dibuat.`;
    });
  });
}

// ---------- Pengingat tagihan (F150, FR-21) ----------

/** Mencatat pengingat tagihan bertingkat untuk faktur yang lewat jatuh tempo. */
export async function sendReminder(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("KEUANGAN");
    const invId = num(fd.get("invoice_id"), "Faktur");
    return tx(async (t) => {
      const inv = await t.one<{ no: string; status: string; overdue: boolean; level: number }>(
        `select i.no, i.status, i.due_date < (now() at time zone 'Asia/Jakarta')::date overdue,
           (select count(*) from dunning d where d.invoice_id=i.id)::int level from invoice i where i.id=$1`, [invId]);
      if (!inv || inv.status !== "OPEN") throw new UserError("Faktur sudah lunas.");
      if (!inv.overdue) throw new UserError(`${inv.no} belum lewat jatuh tempo.`);
      const level = inv.level + 1;
      await t.q("insert into dunning (invoice_id, level, user_name) values ($1,$2,$3)", [invId, level, s.username]);
      return `Pengingat ke-${level} untuk ${inv.no} dicatat. Cetak suratnya dari tautan di kolom pengingat.`;
    });
  });
}

// ---------- Kas & bank (FBCJ, FF67) ----------

/** Cash journal: kas masuk/keluar per lokasi (FR-29). */
export async function cashJournal(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("KEUANGAN");
    const branch = str(fd.get("branch"), "Lokasi kas");
    const dir = fd.get("dir") === "KELUAR" ? "KELUAR" : "MASUK";
    const contra = str(fd.get("contra"), "Akun lawan");
    if (contra === "1101") throw new UserError("Akun lawan tidak boleh akun kas.");
    const amount = Math.round(num(fd.get("amount"), "Jumlah"));
    const memo = str(fd.get("memo"), "Keterangan");
    return tx(async (t) => {
      const jv = await postJournal(t, { source: "FI", ref: `KAS-${dir}`, branch, memo: `Kas ${dir.toLowerCase()} ${branch}: ${memo}`, user: s.username },
        dir === "MASUK" ? [{ acc: "1101", d: amount }, { acc: contra, k: amount }] : [{ acc: contra, d: amount }, { acc: "1101", k: amount }]);
      return `Kas ${dir.toLowerCase()} Rp${amount.toLocaleString("id-ID")} di ${branch} dicatat. Jurnal ${jv}.`;
    });
  });
}

/** Mencocokkan mutasi bank yang belum cocok dengan baris jurnal akun 1102 (jumlah sama, tanggal selisih ≤ 3 hari). */
async function matchBank(t: Tx) {
  const open = await t.q<{ id: number; stmt_date: string; amount: number }>(
    "select id, to_char(stmt_date,'YYYY-MM-DD') stmt_date, amount from bank_stmt where status='UNMATCHED' order by stmt_date, id");
  let matched = 0;
  for (const b of open) {
    const jl = await t.one<{ id: number }>(
      `select jl.id from journal_line jl join journal j on j.id=jl.journal_id
       where jl.account_code='1102' and round(jl.debit - jl.credit) = round($1::float8)
         and abs(j.jdate - $2::date) <= 3
         and not exists (select 1 from bank_stmt x where x.journal_line_id = jl.id)
       order by abs(j.jdate - $2::date), jl.id limit 1`,
      [b.amount, b.stmt_date]);
    if (jl) {
      await t.q("update bank_stmt set journal_line_id=$2, status='MATCHED' where id=$1", [b.id, jl.id]);
      matched++;
    }
  }
  return { matched, total: open.length };
}

/** Unggah mutasi rekening (CSV: tanggal;keterangan;jumlah) lalu cocokkan otomatis (FR-30). */
export async function uploadBankStatement(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("KEUANGAN");
    const file = fd.get("file");
    let text = String(fd.get("csv") || "");
    if (file && typeof file === "object" && "text" in file && (file as File).size > 0) text = await (file as File).text();
    const rows = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
      .map((l) => (/[;\t]/.test(l) ? l.split(/[;\t]/) : l.split(",")).map((x) => x.trim()))
      .filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c[0]));
    if (!rows.length) throw new UserError("Tidak ada baris valid. Format: YYYY-MM-DD;keterangan;jumlah (negatif untuk uang keluar).");
    return tx(async (t) => {
      for (const c of rows) {
        const amount = Number(String(c[c.length - 1]).replace(/\./g, "").replace(",", "."));
        if (!Number.isFinite(amount) || amount === 0) throw new UserError(`Jumlah tidak valid pada baris: ${c.join(" ; ")}`);
        const desc = c.length > 2 ? c.slice(1, -1).join(" ") : "";
        await t.q("insert into bank_stmt (stmt_date, description, amount, uploaded_by) values ($1,$2,$3,$4)", [c[0], desc, amount, s.username]);
      }
      const r = await matchBank(t);
      return `${rows.length} baris mutasi diunggah; ${r.matched} dari ${r.total} baris belum cocok kini cocok dengan jurnal bank.`;
    });
  });
}

export async function rematchBank() {
  return act(async () => {
    await requireRole("KEUANGAN");
    return tx(async (t) => {
      const r = await matchBank(t);
      return `${r.matched} dari ${r.total} mutasi berhasil dicocokkan.`;
    });
  });
}
