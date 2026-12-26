"use server";

import { redirect } from "next/navigation";
import { tx, type Tx } from "@/lib/db";
import { act, audit, type ActionState } from "@/lib/action";
import { requireRole, UserError } from "@/lib/auth";
import { branchOf, logInt, nextNo, num, postJournal, pricePerGram, str } from "@/lib/erp";
import { addDays, today } from "@/lib/fmt";

type SO = { id: number; no: string; status: string; customer_id: number; location_code: string; so_type: string; due_date: string | null };

/** Akun yang terikat lokasi (FR-31) hanya boleh menangani SO di lokasinya. */
function assertLoc(s: { loc?: string | null }, loc: string) {
  if (s.loc && s.loc !== loc) throw new UserError(`Akun Anda terikat ke lokasi ${s.loc}; dokumen ini milik ${loc}.`);
}

async function lockSO(t: Tx, id: number, status?: string[], s?: { loc?: string | null }) {
  const so = await t.one<SO>("select *, to_char(due_date,'YYYY-MM-DD') due_date from sales_order where id=$1 for update", [id]);
  if (!so) throw new UserError("Sales order tidak ditemukan.");
  if (status && !status.includes(so.status)) throw new UserError(`Sales order berstatus ${so.status}.`);
  if (s) assertLoc(s, so.location_code);
  return so;
}

async function recalc(t: Tx, soId: number) {
  await t.q("update sales_order set total=(select coalesce(sum(amount),0) from so_line where so_id=$1) where id=$1", [soId]);
}

// ---------- Sales order (VA01) ----------

export async function createSO(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("SALES");
    const customer = num(fd.get("customer_id"), "Pelanggan");
    const loc = str(fd.get("location_code"), "Lokasi penjualan");
    assertLoc(s, loc);
    // FR-04: QUOTATION = penawaran pesanan khusus/reseller; tidak mereservasi stok dan dikonversi ke SO bila disetujui.
    const kind = String(fd.get("so_type") || "READY");
    const quote = kind === "QUOTATION";
    const type = kind === "PESANAN" || quote ? "PESANAN" : "READY";
    const due = String(fd.get("due_date") || "") || null;
    if (type === "PESANAN" && !due) throw new UserError("Pesanan khusus wajib memiliki tanggal janji selesai.");
    const { id, no } = await tx(async (t) => {
      const no = await nextNo(t, quote ? "QT" : "SO");
      const r = await t.one<{ id: number }>(
        `insert into sales_order (no, customer_id, location_code, so_type, status, due_date, valid_until, note, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
        [no, customer, loc, type, quote ? "QUOTATION" : "DRAFT", due, quote ? addDays(today(), 14) : null, String(fd.get("note") || "") || null, s.username],
      );
      return { id: r!.id, no };
    });
    await audit(`${no} dibuat (${quote ? "quotation" : type === "PESANAN" ? "pesanan khusus" : "ready stock"}, lokasi ${loc}).`);
    redirect(`/sd/so/${id}`);
  });
}

/** Scan serial FG: stok dicek ke MM (INT-02), harga dihitung dari berat × harga per gram + ongkos + batu. */
export async function addSerial(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("SALES");
    const soId = num(fd.get("so_id"), "SO");
    const sn = str(fd.get("serial"), "Serial").toUpperCase();
    return tx(async (t) => {
      const so = await lockSO(t, soId, ["DRAFT"], s);
      const lot = await t.one<{ id: number; code: string; status: string; location_code: string; weight_gr: number; unit_cost: number; material_id: number; mtype: string; metal: string | null; kadar: number | null; ongkos: number; stone_price: number; discount: number; mcode: string }>(
        `select l.*, m.mtype, m.metal, m.kadar, m.ongkos, m.stone_price, m.discount, m.code mcode from lot l join material m on m.id=l.material_id where l.code=$1 for update of l`,
        [sn],
      );
      await logInt(t, "INT-02", so.no, { serial: sn, lokasi_diminta: so.location_code, ditemukan: lot ? { lokasi: lot.location_code, status: lot.status } : null }, s.username);
      if (!lot || lot.mtype !== "FG") throw new UserError(`Serial ${sn} tidak ditemukan sebagai barang jadi.`);
      if (lot.status !== "AVAILABLE") throw new UserError(`Serial ${sn} berstatus ${lot.status}.`);
      if (lot.location_code !== so.location_code) {
        throw new UserError(`Serial ${sn} ada di ${lot.location_code}, bukan di ${so.location_code}. Ajukan transfer stok (INT-05) terlebih dahulu.`);
      }
      const ppg = await pricePerGram(t, lot.metal, lot.kadar);
      const w = Number(lot.weight_gr);
      // FR-03: harga jual = berat × harga/gram + ongkos + batu − diskon (kondisi harga per kode desain).
      const amount = Math.round(w * ppg + Number(lot.ongkos) + Number(lot.stone_price) - Number(lot.discount));
      await t.q(
        `insert into so_line (so_id, material_id, lot_id, qty, weight_gr, price_per_gram, ongkos, stone_amt, discount, amount, cost)
         values ($1,$2,$3,1,$4,$5,$6,$7,$8,$9,$10)`,
        [soId, lot.material_id, lot.id, w, ppg, lot.ongkos, lot.stone_price, lot.discount, amount, lot.unit_cost],
      );
      await t.q("update lot set status='RESERVED' where id=$1", [lot.id]);
      await recalc(t, soId);
      return `${sn} (${lot.mcode}, ${w} g) ditambahkan.`;
    });
  });
}

/** Pesanan khusus: harga estimasi dari berat BOM; harga final mengikuti berat aktual saat pengiriman. */
export async function addCustomLine(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("SALES");
    const soId = num(fd.get("so_id"), "SO");
    const materialId = num(fd.get("material_id"), "Produk");
    const qty = Math.round(num(fd.get("qty"), "Jumlah"));
    return tx(async (t) => {
      await lockSO(t, soId, ["DRAFT", "QUOTATION"], s);
      const m = await t.one<{ metal: string | null; kadar: number | null; ongkos: number; stone_price: number; discount: number; w: number | null }>(
        `select m.metal, m.kadar, m.ongkos, m.stone_price, m.discount,
           (select sum(case when c.base_uom='gr' then bi.qty else 0 end) + sum(bi.carat)*0.2 from bom b join bom_item bi on bi.bom_id=b.id
            join material c on c.id=bi.component_id where b.material_id=m.id and b.status='ACTIVE')::float8 w
         from material m where m.id=$1 and m.mtype='FG'`, [materialId]);
      if (!m) throw new UserError("Produk tidak ditemukan.");
      if (!m.w) throw new UserError("Produk belum memiliki BOM aktif sehingga berat dan harga belum bisa diestimasi.");
      const ppg = await pricePerGram(t, m.metal, m.kadar);
      const unit = Math.round(Number(m.w) * ppg + Number(m.ongkos) + Number(m.stone_price) - Number(m.discount));
      await t.q(
        `insert into so_line (so_id, material_id, qty, weight_gr, price_per_gram, ongkos, stone_amt, discount, amount) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [soId, materialId, qty, Math.round(Number(m.w) * qty * 1000) / 1000, ppg, Number(m.ongkos) * qty, Number(m.stone_price) * qty, Number(m.discount) * qty, unit * qty],
      );
      await recalc(t, soId);
      return `Baris pesanan ditambahkan (estimasi ${qty} × ${Math.round(Number(m.w) * 100) / 100} g).`;
    });
  });
}

export async function removeLine(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("SALES");
    const lineId = num(fd.get("line_id"), "Baris");
    return tx(async (t) => {
      const l = await t.one<{ so_id: number; lot_id: number | null }>("select so_id, lot_id from so_line where id=$1", [lineId]);
      if (!l) throw new UserError("Baris tidak ditemukan.");
      await lockSO(t, l.so_id, ["DRAFT", "QUOTATION"], s);
      if (l.lot_id) await t.q("update lot set status='AVAILABLE' where id=$1 and status='RESERVED'", [l.lot_id]);
      await t.q("delete from so_line where id=$1", [lineId]);
      await recalc(t, l.so_id);
      return "Baris dihapus.";
    });
  });
}

/** Konfirmasi: cek batas kredit reseller, lalu baris pesanan khusus dikirim ke PP sebagai demand (INT-01). */
export async function confirmSO(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("SALES");
    const soId = num(fd.get("so_id"), "SO");
    return tx(async (t) => {
      const so = await lockSO(t, soId, ["DRAFT"], s);
      const lines = await t.q<{ id: number; material_id: number; qty: number; lot_id: number | null; amount: number; mcode: string }>(
        "select l.*, m.code mcode from so_line l join material m on m.id=l.material_id where l.so_id=$1", [soId]);
      if (!lines.length) throw new UserError("Sales order belum memiliki barang.");
      const total = lines.reduce((a, l) => a + Number(l.amount), 0);

      const c = await t.one<{ type: string; credit_limit: number; name: string; open_ar: number; open_so: number }>(
        `select c.*, coalesce((select sum(amount-paid) from invoice i where i.customer_id=c.id and i.status='OPEN'),0)::float8 open_ar,
           coalesce((select sum(total) from sales_order o where o.customer_id=c.id and o.status in ('CONFIRMED','DELIVERED') and o.id<>$2),0)::float8 open_so
         from customer c where c.id=$1`, [so.customer_id, soId]);
      if (c!.type === "RESELLER") {
        const exposure = Number(c!.open_ar) + Number(c!.open_so) + total;
        if (exposure > Number(c!.credit_limit)) {
          throw new UserError(
            `Batas kredit ${c!.name} terlampaui: piutang + order terbuka + order ini = Rp${Math.round(exposure).toLocaleString("id-ID")}, batas Rp${Number(c!.credit_limit).toLocaleString("id-ID")}.`,
          );
        }
      }

      const custom = lines.filter((l) => !l.lot_id);
      if (custom.length && !so.due_date) throw new UserError("Isi tanggal janji selesai untuk pesanan khusus.");
      for (const l of custom) {
        await t.q("insert into demand (source, so_id, material_id, qty, due_date) values ('SO',$1,$2,$3,$4)", [soId, l.material_id, l.qty, so.due_date]);
        await logInt(t, "INT-01", so.no, { so: so.no, produk: l.mcode, qty: l.qty, due_date: so.due_date }, s.username);
      }
      await t.q("update sales_order set status='CONFIRMED', total=$2 where id=$1", [soId, total]);
      return custom.length
        ? `${so.no} dikonfirmasi. ${custom.length} baris pesanan dikirim ke PP sebagai demand MRP (INT-01).`
        : `${so.no} dikonfirmasi. Lanjutkan pengiriman.`;
    });
  });
}

export async function cancelSO(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("SALES");
    const soId = num(fd.get("so_id"), "SO");
    return tx(async (t) => {
      const so = await lockSO(t, soId, ["DRAFT", "CONFIRMED"], s);
      const spk = await t.one<{ c: number }>("select count(*)::int c from spk where so_id=$1 and status<>'PLANNED'", [soId]);
      if (spk!.c > 0) throw new UserError("SPK untuk pesanan ini sudah berjalan, tidak bisa dibatalkan dari SD.");
      await t.q("update lot set status='AVAILABLE' where id in (select lot_id from so_line where so_id=$1) and status='RESERVED'", [soId]);
      await t.q("delete from spk where so_id=$1 and status='PLANNED'", [soId]);
      await t.q("delete from demand where so_id=$1", [soId]);
      await t.q("update sales_order set status='CANCELLED' where id=$1", [soId]);
      return `${so.no} dibatalkan, serial dilepas kembali ke stok.`;
    });
  });
}

/** Quotation disetujui pelanggan → menjadi SO draft dengan nomor SO baru (FR-04). */
export async function convertQuotation(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("SALES");
    const soId = num(fd.get("so_id"), "Quotation");
    return tx(async (t) => {
      const so = await lockSO(t, soId, ["QUOTATION"], s);
      const v = await t.one<{ expired: boolean; lines: number }>(
        `select coalesce(valid_until < (now() at time zone 'Asia/Jakarta')::date, false) expired,
           (select count(*) from so_line where so_id=$1)::int lines from sales_order where id=$1`, [soId]);
      if (v!.expired) throw new UserError(`${so.no} sudah melewati masa berlaku. Buat quotation baru dengan harga terkini.`);
      if (!v!.lines) throw new UserError("Quotation belum memiliki barang.");
      const no = await nextNo(t, "SO");
      await t.q("update sales_order set no=$2, status='DRAFT', order_date=(now() at time zone 'Asia/Jakarta')::date, note=trim(coalesce(note,'') || ' (dari ' || $3 || ')') where id=$1", [soId, no, so.no]);
      return `${so.no} dikonversi menjadi ${no}. Lanjutkan dengan konfirmasi sales order.`;
    });
  });
}

// ---------- Pengiriman & goods issue (VL01N/VL02N, INT-04) ----------

export async function deliverSO(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("SALES", "GUDANG");
    const soId = num(fd.get("so_id"), "SO");
    return tx(async (t) => {
      const so = await lockSO(t, soId, ["CONFIRMED"], s);
      const branch = await branchOf(t, so.location_code);
      const lines = await t.q<{ id: number; material_id: number; lot_id: number | null; qty: number; price_per_gram: number; ongkos: number; stone_amt: number; discount: number; mcode: string; code: string | null }>(
        "select l.*, m.code mcode, lt.code from so_line l join material m on m.id=l.material_id left join lot lt on lt.id=l.lot_id where l.so_id=$1 order by l.id", [soId]);

      // FR-10: picking dengan scan serial tervalidasi. Setiap serial barang ready harus dipindai.
      const picked = new Set(String(fd.get("picked") ?? "").toUpperCase().split(/[\s,;]+/).filter(Boolean));
      const expected = lines.filter((x) => x.code).map((x) => x.code as string);
      const missing = expected.filter((c) => !picked.has(c));
      const extra = [...picked].filter((c) => !expected.includes(c));
      if (missing.length || extra.length) {
        throw new UserError(
          `Picking belum sesuai SO.${missing.length ? ` Belum dipindai: ${missing.join(", ")}.` : ""}${extra.length ? ` Bukan milik SO ini: ${extra.join(", ")}.` : ""}`,
        );
      }

      // Pesanan khusus: ambil FG dari SPK milik SO ini, satu baris SO per serial dengan harga final dari berat aktual.
      for (const l of lines.filter((x) => !x.lot_id)) {
        const fg = await t.q<{ id: number; code: string; weight_gr: number; unit_cost: number }>(
          `select l.id, l.code, l.weight_gr, l.unit_cost from lot l join spk s on s.id=l.spk_id
           where s.so_id=$1 and l.material_id=$2 and l.status='AVAILABLE' order by l.id limit $3 for update of l`,
          [soId, l.material_id, l.qty]);
        if (fg.length < l.qty) {
          const st = await t.one<{ no: string; status: string }>("select no, status from spk where so_id=$1 and material_id=$2 order by id desc limit 1", [soId, l.material_id]);
          throw new UserError(
            `${l.mcode}: baru ${fg.length} dari ${l.qty} pcs selesai produksi${st ? ` (${st.no} berstatus ${st.status})` : " (SPK belum dibuat, jalankan MRP)"}.`,
          );
        }
        const per = { ongkos: Number(l.ongkos) / l.qty, stone: Number(l.stone_amt) / l.qty, discount: Number(l.discount) / l.qty };
        await t.q("delete from so_line where id=$1", [l.id]);
        for (const f of fg) {
          const amount = Math.round(Number(f.weight_gr) * Number(l.price_per_gram) + per.ongkos + per.stone - per.discount);
          await t.q(
            `insert into so_line (so_id, material_id, lot_id, qty, weight_gr, price_per_gram, ongkos, stone_amt, discount, amount, cost)
             values ($1,$2,$3,1,$4,$5,$6,$7,$8,$9,$10)`,
            [soId, l.material_id, f.id, f.weight_gr, l.price_per_gram, per.ongkos, per.stone, per.discount, amount, f.unit_cost]);
        }
        // FG pesanan berada di gudang FG; dipindahkan ke lokasi penjualan sebelum diserahkan.
        for (const f of fg) {
          await t.q("update lot set location_code=$2 where id=$1", [f.id, so.location_code]);
          await t.q(
            `insert into stock_move (mtype, material_id, lot_id, from_loc, to_loc, qty, weight_gr, value, ref_doc, user_name)
             values ('TRANSFER',$1,$2,'WH-FG',$3,1,$4,$5,$6,$7)`,
            [l.material_id, f.id, so.location_code, f.weight_gr, f.unit_cost, so.no, s.username]);
        }
      }

      const final = await t.q<{ id: number; lot_id: number; material_id: number; weight_gr: number; cost: number; code: string }>(
        "select sl.*, l.code from so_line sl join lot l on l.id=sl.lot_id where sl.so_id=$1", [soId]);
      const doNo = await nextNo(t, "DO");
      let cost = 0;
      for (const l of final) {
        await t.q("update lot set status='SOLD' where id=$1", [l.lot_id]);
        await t.q(
          `insert into stock_move (mtype, material_id, lot_id, from_loc, qty, weight_gr, value, ref_doc, user_name)
           values ('GI_SALE',$1,$2,$3,1,$4,$5,$6,$7)`,
          [l.material_id, l.lot_id, so.location_code, l.weight_gr, l.cost, doNo, s.username]);
        cost += Number(l.cost);
      }
      await t.q("update so_line set delivered=true where so_id=$1", [soId]);
      await t.q("insert into delivery (no, so_id, user_name, picked_serials) values ($1,$2,$3,$4)", [doNo, soId, s.username, final.map((f) => f.code).join(", ")]);
      await recalc(t, soId);
      await t.q("update sales_order set status='DELIVERED' where id=$1", [soId]);

      const jv = await postJournal(t, { source: "SD", ref: doNo, int: "SD-FI", branch, memo: `Goods issue ${so.no}`, user: s.username }, [
        { acc: "5101", d: cost }, { acc: "1303", k: cost },
      ]);
      await logInt(t, "INT-04", doNo, { so: so.no, delivery: doNo, serial: final.map((f) => f.code), tipe: "penjualan" }, s.username);
      await logInt(t, "SD-FI", doNo, { delivery: doNo, hpp: cost, journal: jv }, s.username);
      return `${doNo} diposting. Surat jalan siap dicetak, stok berkurang, jurnal HPP ${jv}.`;
    });
  });
}

// ---------- Billing (VF01) ----------

export async function invoiceSO(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("SALES", "KEUANGAN");
    const soId = num(fd.get("so_id"), "SO");
    return tx(async (t) => {
      const so = await lockSO(t, soId, ["DELIVERED"], s);
      const c = await t.one<{ term_days: number }>("select term_days from customer where id=$1", [so.customer_id]);
      const tot = await t.one<{ v: number }>("select coalesce(sum(amount),0)::float8 v from so_line where so_id=$1", [soId]);
      const amount = Math.round(Number(tot!.v));
      const branch = await branchOf(t, so.location_code);
      const no = await nextNo(t, "INV");
      await t.q(
        `insert into invoice (no, so_id, customer_id, branch, amount, due_date) values ($1,$2,$3,$4,$5,$6)`,
        [no, soId, so.customer_id, branch, amount, addDays(today(), c!.term_days)],
      );
      await t.q("update sales_order set status='INVOICED' where id=$1", [soId]);
      const jv = await postJournal(t, { source: "SD", ref: no, int: "SD-FI", branch, memo: `Faktur ${so.no}`, user: s.username }, [
        { acc: "1201", d: amount }, { acc: "4101", k: amount },
      ]);
      await logInt(t, "SD-FI", no, { invoice: no, so: so.no, amount, journal: jv }, s.username);
      return `${no} diterbitkan. Jurnal piutang & pendapatan ${jv} terbentuk otomatis.`;
    });
  });
}

// ---------- Retur penjualan (VA01-RE, INT-04) ----------

export async function returnSerial(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("SALES");
    const sn = str(fd.get("serial"), "Serial").toUpperCase();
    const reason = String(fd.get("reason") || "") || null;
    return tx(async (t) => {
      const l = await t.one<{ line_id: number; so_id: number; so_no: string; amount: number; cost: number; lot_id: number; material_id: number; weight_gr: number; location_code: string; returned: boolean }>(
        `select sl.id line_id, sl.so_id, so.no so_no, sl.amount, sl.cost, sl.lot_id, sl.material_id, sl.weight_gr, so.location_code, sl.returned
         from so_line sl join lot l on l.id=sl.lot_id join sales_order so on so.id=sl.so_id
         where l.code=$1 and sl.delivered order by sl.id desc limit 1`, [sn]);
      if (!l) throw new UserError(`Serial ${sn} tidak ditemukan pada penjualan yang sudah dikirim.`);
      if (l.returned) throw new UserError(`Serial ${sn} sudah pernah diretur.`);
      assertLoc(s, l.location_code);
      const inv = await t.one<{ id: number; no: string; amount: number; paid: number; status: string }>(
        "select * from invoice where so_id=$1 and kind='INV' for update", [l.so_id]);
      if (!inv) throw new UserError("Retur hanya untuk barang yang sudah difakturkan. Terbitkan faktur terlebih dahulu.");

      const branch = await branchOf(t, l.location_code);
      const no = await nextNo(t, "CM");
      const amount = Math.round(Number(l.amount));
      await t.q("insert into sales_return (no, so_line_id, amount, reason, user_name) values ($1,$2,$3,$4,$5)", [no, l.line_id, amount, reason, s.username]);
      await t.q("update so_line set returned=true where id=$1", [l.line_id]);
      await t.q("update lot set status='AVAILABLE', location_code=$2 where id=$1", [l.lot_id, l.location_code]);
      await t.q(
        `insert into stock_move (mtype, material_id, lot_id, to_loc, qty, weight_gr, value, ref_doc, user_name) values ('SALE_RETURN',$1,$2,$3,1,$4,$5,$6,$7)`,
        [l.material_id, l.lot_id, l.location_code, l.weight_gr, l.cost, no, s.username]);

      // Nota kredit: jika faktur masih terbuka dikurangkan dari piutang, jika sudah lunas dana dikembalikan tunai.
      const open = Math.max(0, Number(inv.amount) - Number(inv.paid));
      const toAR = Math.min(open, amount);
      const refund = amount - toAR;
      if (toAR > 0) {
        await t.q("update invoice set paid=paid+$2::float8, status=case when paid+$2::float8 >= amount then 'PAID' else status end where id=$1", [inv.id, toAR]);
      }
      const jv = await postJournal(t, { source: "SD", ref: no, int: "SD-FI", branch, memo: `Nota kredit retur ${sn} atas ${inv.no}`, user: s.username }, [
        { acc: "4102", d: amount }, { acc: "1201", k: toAR }, { acc: "1101", k: refund },
        { acc: "1303", d: Number(l.cost) }, { acc: "5101", k: Number(l.cost) },
      ]);
      await logInt(t, "INT-04", no, { retur: no, serial: sn, so: l.so_no, tipe: "retur", lokasi: l.location_code }, s.username);
      await logInt(t, "SD-FI", no, { credit_memo: no, amount, ke_piutang: toAR, refund_tunai: refund, journal: jv }, s.username);
      return `${no} dibuat. ${sn} kembali ke stok ${l.location_code}.${refund ? ` Pengembalian dana tunai Rp${refund.toLocaleString("id-ID")}.` : ""}`;
    });
  });
}

// ---------- Kondisi harga (VK11/VK12): data transaksi SD, bukan master data ----------

/** Harga emas/perak harian (VK11/VK12). */
export async function setPrice(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("SALES", "KEUANGAN", "MANAGER");
    const [metal, kadar] = str(fd.get("key"), "Logam").split(":");
    const price = num(fd.get("price"), "Harga per gram");
    return tx(async (t) => {
      await t.q("insert into price_condition (metal, kadar, price_per_gram, valid_from, created_by) values ($1,$2,$3,$4,$5)", [
        metal, Number(kadar), price, str(fd.get("valid_from"), "Berlaku mulai"), s.username,
      ]);
      return `Harga ${metal} ${kadar}% diperbarui.`;
    });
  });
}

/** Kondisi harga per kode desain FG: ongkos, harga batu, diskon (VK11, CR-01, FR-03). */
export async function setDesignCondition(_: ActionState, fd: FormData) {
  return act(async () => {
    await requireRole("SALES", "KEUANGAN", "MANAGER");
    const id = num(fd.get("id"), "Desain");
    const ongkos = num(fd.get("ongkos"), "Ongkos", { allowZero: true });
    const stone = num(fd.get("stone_price"), "Harga batu", { allowZero: true });
    const discount = num(fd.get("discount"), "Diskon", { allowZero: true });
    return tx(async (t) => {
      const m = await t.one<{ code: string }>("update material set ongkos=$2, stone_price=$3, discount=$4 where id=$1 and mtype='FG' returning code", [id, ongkos, stone, discount]);
      if (!m) throw new UserError("Desain tidak ditemukan.");
      return `Kondisi harga ${m.code} disimpan.`;
    });
  });
}
