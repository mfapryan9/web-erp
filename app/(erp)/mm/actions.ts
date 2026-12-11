"use server";

import { tx } from "@/lib/db";
import { act, type ActionState } from "@/lib/action";
import { requireRole, UserError } from "@/lib/auth";
import { logInt, nextNo, num, postJournal, str } from "@/lib/erp";
import { addDays, today } from "@/lib/fmt";

type Mat = { id: number; code: string; name: string; mtype: string; base_uom: string; reorder_point: number; reorder_qty: number; std_cost: number; lead_time_days: number };

const invAcc = (mtype: string) => (mtype === "FG" ? "1303" : "1301");

/** Stok tersedia (satuan dasar) untuk material di gudang bahan baku. */
async function available(t: Parameters<Parameters<typeof tx>[0]>[0], materialId: number) {
  const r = await t.one<{ v: number }>(
    `select coalesce(sum(case when m.base_uom='gr' then l.weight_gr else l.qty end),0)::float8 v
     from lot l join material m on m.id = l.material_id
     where l.material_id = $1 and l.status = 'AVAILABLE' and l.location_code = 'WH-RM'`,
    [materialId],
  );
  return Number(r?.v ?? 0);
}

// ---------- Material Request (FR-01) ----------

export async function createMR(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("GUDANG", "PPIC", "PURCHASING", "PRODUKSI");
    const materialId = num(fd.get("material_id"), "Material");
    const qty = num(fd.get("qty"), "Jumlah");
    const need = String(fd.get("need_date") || "") || null;
    return tx(async (t) => {
      const no = await nextNo(t, "MR");
      await t.q(
        `insert into material_request (no, material_id, qty, source, need_date, note, created_by) values ($1,$2,$3,'MANUAL',$4,$5,$6)`,
        [no, materialId, qty, need, String(fd.get("note") || "") || null, s.username],
      );
      return `${no} dibuat.`;
    });
  });
}

/** Cek reorder point: material yang (stok + PO terbuka + MR terbuka) di bawah ROP dibuatkan MR otomatis. */
export async function runROP() {
  return act(async () => {
    const s = await requireRole("GUDANG", "PPIC", "PURCHASING");
    return tx(async (t) => {
      const mats = await t.q<Mat & { stock: number; open_po: number; open_mr: number }>(`
        select m.*,
          coalesce((select sum(case when m.base_uom='gr' then l.weight_gr else l.qty end) from lot l
                    where l.material_id=m.id and l.status='AVAILABLE' and l.location_code='WH-RM'),0)::float8 stock,
          coalesce((select sum(po.qty - po.received_qty) from purchase_order po where po.material_id=m.id and po.status in ('OPEN','PARTIAL')),0)::float8 open_po,
          coalesce((select sum(mr.qty) from material_request mr where mr.material_id=m.id and mr.status in ('OPEN','PR')
                    and not exists (select 1 from purchase_order po join purchase_req pr on pr.id=po.pr_id where pr.mr_id=mr.id)),0)::float8 open_mr
        from material m where m.mtype in ('RM','SC') and m.reorder_point > 0 and m.active`);
      const made: string[] = [];
      for (const m of mats) {
        const projected = Number(m.stock) + Number(m.open_po) + Number(m.open_mr);
        if (projected < Number(m.reorder_point)) {
          const no = await nextNo(t, "MR");
          const qty = Math.max(Number(m.reorder_qty), Number(m.reorder_point) - projected);
          await t.q(
            `insert into material_request (no, material_id, qty, source, need_date, note, created_by)
             values ($1,$2,$3,'ROP',$4,$5,$6)`,
            [no, m.id, qty, addDays(today(), m.lead_time_days), `Proyeksi stok ${projected} di bawah ROP ${m.reorder_point}`, s.username],
          );
          made.push(`${no} (${m.code})`);
        }
      }
      return made.length ? `MR otomatis dibuat: ${made.join(", ")}.` : "Semua material masih di atas reorder point.";
    });
  });
}

/** Proses MR: jika stok cukup, MR tertutup stok. Jika kurang, sistem membuat PR untuk kekurangannya (FR-02). */
export async function processMR(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("GUDANG", "PURCHASING", "PPIC");
    const id = num(fd.get("id"), "MR");
    return tx(async (t) => {
      const mr = await t.one<{ id: number; no: string; material_id: number; qty: number; need_date: string | null; status: string; source: string }>(
        "select * from material_request where id=$1 for update", [id]);
      if (!mr || mr.status !== "OPEN") throw new UserError("MR tidak berstatus open.");
      // ROP berarti stok memang kurang: langsung PR. MRP/manual: cek stok dulu.
      const stock = mr.source === "ROP" ? 0 : await available(t, mr.material_id);
      if (stock >= Number(mr.qty)) {
        await t.q("update material_request set status='COVERED' where id=$1", [id]);
        return `${mr.no} tertutup stok gudang (${stock} tersedia).`;
      }
      const shortage = Number(mr.qty) - stock;
      const no = await nextNo(t, "PR");
      await t.q(
        `insert into purchase_req (no, mr_id, material_id, qty, need_date, requested_by) values ($1,$2,$3,$4,$5,$6)`,
        [no, id, mr.material_id, shortage, mr.need_date, s.username],
      );
      await t.q("update material_request set status='PR' where id=$1", [id]);
      return `${no} dibuat untuk kekurangan ${shortage}. Menunggu approval manager.`;
    });
  });
}

export async function cancelMR(_: ActionState, fd: FormData) {
  return act(async () => {
    await requireRole("GUDANG", "PURCHASING", "PPIC");
    const id = num(fd.get("id"), "MR");
    return tx(async (t) => {
      await t.q("update material_request set status='CANCELLED' where id=$1 and status='OPEN'", [id]);
      return "MR dibatalkan.";
    });
  });
}

// ---------- Purchase Requisition (FR-02) ----------

export async function decidePR(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("MANAGER");
    const id = num(fd.get("id"), "PR");
    const decision = fd.get("decision") === "approve" ? "APPROVED" : "REJECTED";
    return tx(async (t) => {
      const pr = await t.one<{ no: string; status: string }>("select no, status from purchase_req where id=$1 for update", [id]);
      if (!pr || pr.status !== "PENDING") throw new UserError("PR tidak menunggu approval.");
      await t.q("update purchase_req set status=$2, approved_by=$3, approved_at=now() where id=$1", [id, decision, s.username]);
      return `${pr.no} ${decision === "APPROVED" ? "disetujui" : "ditolak"}.`;
    });
  });
}

export async function createPR(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("PURCHASING", "GUDANG", "PPIC");
    const materialId = num(fd.get("material_id"), "Material");
    const qty = num(fd.get("qty"), "Jumlah");
    return tx(async (t) => {
      const no = await nextNo(t, "PR");
      await t.q(`insert into purchase_req (no, material_id, qty, need_date, note, requested_by) values ($1,$2,$3,$4,$5,$6)`, [
        no, materialId, qty, String(fd.get("need_date") || "") || null, String(fd.get("note") || "") || null, s.username,
      ]);
      return `${no} dibuat, menunggu approval.`;
    });
  });
}

// ---------- Purchase Order (FR-03) ----------

export async function createPO(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("PURCHASING");
    const prId = num(fd.get("pr_id"), "PR");
    const vendorId = num(fd.get("vendor_id"), "Vendor");
    const price = num(fd.get("price"), "Harga satuan");
    const due = str(fd.get("due_date"), "Tanggal kirim");
    return tx(async (t) => {
      const pr = await t.one<{ no: string; status: string; material_id: number; qty: number }>(
        "select no, status, material_id, qty from purchase_req where id=$1 for update", [prId]);
      if (!pr || pr.status !== "APPROVED") throw new UserError("PO hanya bisa dibuat dari PR yang sudah disetujui.");
      const no = await nextNo(t, "PO");
      await t.q(
        `insert into purchase_order (no, pr_id, vendor_id, material_id, qty, price, due_date, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [no, prId, vendorId, pr.material_id, pr.qty, price, due, s.username],
      );
      await t.q("update purchase_req set status='PO' where id=$1", [prId]);
      await t.q(
        `insert into vendor_price (vendor_id, material_id, price) values ($1,$2,$3)
         on conflict (vendor_id, material_id) do update set price=excluded.price, updated_at=current_date`,
        [vendorId, pr.material_id, price],
      );
      return `${no} dirilis ke vendor.`;
    });
  });
}

// ---------- Goods Receipt + QC incoming (FR-05, FR-06, FR-07) ----------

export async function postGR(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("GUDANG");
    const poId = num(fd.get("po_id"), "PO");
    const qty = num(fd.get("qty"), "Jumlah diterima");
    const carat = Number(String(fd.get("carat") || "0").replace(",", ".")) || 0;
    const qc = fd.get("qc") === "FAIL" ? "FAIL" : "PASS";
    const note = String(fd.get("qc_note") || "") || null;

    return tx(async (t) => {
      const po = await t.one<{ id: number; no: string; qty: number; received_qty: number; price: number; status: string; material_id: number; vendor_id: number; base_uom: string; kadar: number | null; mtype: string; mcode: string }>(
        `select po.*, m.base_uom, m.kadar, m.mtype, m.code mcode from purchase_order po join material m on m.id=po.material_id where po.id=$1 for update of po`,
        [poId],
      );
      if (!po || !["OPEN", "PARTIAL"].includes(po.status)) throw new UserError("PO sudah complete atau tidak ditemukan.");
      const remaining = Number(po.qty) - Number(po.received_qty);
      if (qty > remaining * 1.02) throw new UserError(`Jumlah melebihi sisa PO (${remaining}).`);

      const no = await nextNo(t, "GR");
      if (qc === "FAIL") {
        await t.q(
          `insert into goods_receipt (no, po_id, qty, weight_gr, carat, qc, qc_note, value, user_name) values ($1,$2,$3,$4,$5,'FAIL',$6,0,$7)`,
          [no, poId, qty, po.base_uom === "gr" ? qty : 0, carat, note, s.username],
        );
        return `${no}: barang gagal QC incoming dan diretur ke vendor. Stok tidak bertambah.`;
      }

      const value = Math.round(qty * Number(po.price));
      const lotNo = await nextNo(t, "LT");
      const lot = await t.one<{ id: number }>(
        `insert into lot (code, material_id, location_code, qty, weight_gr, carat, kadar, unit_cost, source_doc, vendor_id)
         values ($1,$2,'WH-RM',$3,$4,$5,$6,$7,$8,$9) returning id`,
        [lotNo, po.material_id, po.base_uom === "gr" ? 0 : qty, po.base_uom === "gr" ? qty : 0, carat, po.kadar, po.price, no, po.vendor_id],
      );
      await t.q(
        `insert into goods_receipt (no, po_id, qty, weight_gr, carat, qc, qc_note, lot_id, value, user_name) values ($1,$2,$3,$4,$5,'PASS',$6,$7,$8,$9)`,
        [no, poId, qty, po.base_uom === "gr" ? qty : 0, carat, note, lot!.id, value, s.username],
      );
      await t.q(
        `insert into stock_move (mtype, material_id, lot_id, to_loc, qty, weight_gr, carat, value, ref_doc, user_name)
         values ('GR',$1,$2,'WH-RM',$3,$4,$5,$6,$7,$8)`,
        [po.material_id, lot!.id, po.base_uom === "gr" ? 0 : qty, po.base_uom === "gr" ? qty : 0, carat, value, no, s.username],
      );
      const received = Number(po.received_qty) + qty;
      await t.q("update purchase_order set received_qty=$2, status=$3 where id=$1", [
        poId, received, received >= Number(po.qty) * 0.98 ? "COMPLETE" : "PARTIAL",
      ]);

      // INT-06: nilai persediaan → jurnal. INT-07: data PO & GR untuk 3-way matching.
      const jv = await postJournal(
        t,
        { source: "MM", ref: no, int: "INT-06", memo: `GR ${po.no} ${po.mcode} → ${lotNo}`, user: s.username },
        [{ acc: invAcc(po.mtype), d: value }, { acc: "2102", k: value }],
      );
      await logInt(t, "INT-06", no, { gr: no, material: po.mcode, lot: lotNo, qty, value, journal: jv }, s.username);
      await logInt(t, "INT-07", no, { po: po.no, gr: no, qty_po: Number(po.qty), qty_gr: qty, price: Number(po.price), value }, s.username);
      return `${no} diposting. Lot ${lotNo} dibuat, jurnal ${jv} terbentuk.`;
    });
  });
}

// ---------- Transfer stok (FR-10, INT-05) ----------

export async function requestTransfer(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("SALES", "GUDANG");
    const materialId = num(fd.get("material_id"), "Produk");
    const qty = num(fd.get("qty"), "Jumlah");
    const from = str(fd.get("from_loc"), "Lokasi asal");
    const to = str(fd.get("to_loc"), "Lokasi tujuan");
    if (from === to) throw new UserError("Lokasi asal dan tujuan sama.");
    return tx(async (t) => {
      const no = await nextNo(t, "TR");
      await t.q(`insert into transfer_req (no, material_id, qty, from_loc, to_loc, requested_by) values ($1,$2,$3,$4,$5,$6)`, [
        no, materialId, Math.round(qty), from, to, s.username,
      ]);
      await logInt(t, "INT-05", no, { request: no, material_id: materialId, qty, from, to }, s.username);
      return `${no} dikirim ke gudang (INT-05).`;
    });
  });
}

export async function executeTransfer(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("GUDANG");
    const id = num(fd.get("id"), "Permintaan");
    return tx(async (t) => {
      const r = await t.one<{ no: string; material_id: number; qty: number; from_loc: string; to_loc: string; status: string }>(
        "select * from transfer_req where id=$1 for update", [id]);
      if (!r || r.status !== "REQUESTED") throw new UserError("Permintaan sudah diproses.");
      const lots = await t.q<{ id: number; code: string; qty: number; weight_gr: number; unit_cost: number }>(
        `select id, code, qty, weight_gr, unit_cost from lot where material_id=$1 and location_code=$2 and status='AVAILABLE'
         order by received_at, id limit $3 for update`,
        [r.material_id, r.from_loc, r.qty],
      );
      if (lots.length < r.qty) throw new UserError(`Stok di ${r.from_loc} hanya ${lots.length} pcs.`);
      for (const l of lots) {
        await t.q("update lot set location_code=$2 where id=$1", [l.id, r.to_loc]);
        await t.q(
          `insert into stock_move (mtype, material_id, lot_id, from_loc, to_loc, qty, weight_gr, value, ref_doc, user_name)
           values ('TRANSFER',$1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [r.material_id, l.id, r.from_loc, r.to_loc, l.qty, l.weight_gr, Number(l.qty) * Number(l.unit_cost), r.no, s.username],
        );
      }
      const serials = lots.map((l) => l.code).join(", ");
      await t.q("update transfer_req set status='DONE', done_by=$2, done_at=now(), moved_serials=$3 where id=$1", [id, s.username, serials]);
      return `${r.no} selesai: ${serials} dipindah ke ${r.to_loc}.`;
    });
  });
}

// ---------- Stock opname (FR-11) ----------

export async function createCount(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("GUDANG");
    const code = str(fd.get("lot_code"), "Kode lot/serial").toUpperCase();
    const counted = num(fd.get("counted"), "Hasil hitung", { allowZero: true });
    return tx(async (t) => {
      const l = await t.one<{ id: number; qty: number; weight_gr: number; unit_cost: number; base_uom: string; status: string }>(
        `select l.*, m.base_uom from lot l join material m on m.id=l.material_id where l.code=$1`, [code]);
      if (!l) throw new UserError(`Lot ${code} tidak ditemukan.`);
      if (!["AVAILABLE", "RESERVED"].includes(l.status)) throw new UserError(`Lot ${code} berstatus ${l.status}, tidak dihitung.`);
      const sys = l.base_uom === "gr" ? Number(l.weight_gr) : Number(l.qty);
      const diff = Math.round((counted - sys) * 1000) / 1000;
      const no = await nextNo(t, "PI");
      await t.q(
        `insert into stock_count (no, lot_id, system_qty, counted_qty, diff, value, counted_by, status) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [no, l.id, sys, counted, diff, Math.round(diff * Number(l.unit_cost)), s.username, diff === 0 ? "POSTED" : "PENDING"],
      );
      return diff === 0 ? `${no}: tidak ada selisih.` : `${no}: selisih ${diff} tercatat, menunggu approval manager.`;
    });
  });
}

export async function approveCount(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("MANAGER");
    const id = num(fd.get("id"), "Dokumen");
    const approve = fd.get("decision") === "approve";
    return tx(async (t) => {
      const c = await t.one<{ no: string; lot_id: number; counted_qty: number; diff: number; value: number; status: string }>(
        "select * from stock_count where id=$1 for update", [id]);
      if (!c || c.status !== "PENDING") throw new UserError("Dokumen tidak menunggu approval.");
      if (!approve) {
        await t.q("update stock_count set status='REJECTED', approved_by=$2 where id=$1", [id, s.username]);
        return `${c.no} ditolak, hitung ulang diperlukan.`;
      }
      const l = await t.one<{ code: string; material_id: number; location_code: string; base_uom: string; mtype: string }>(
        `select l.code, l.material_id, l.location_code, m.base_uom, m.mtype from lot l join material m on m.id=l.material_id where l.id=$1`, [c.lot_id]);
      const col = l!.base_uom === "gr" ? "weight_gr" : "qty";
      await t.q(`update lot set ${col}=$2::float8, status=case when $2::float8 <= 0 then 'CONSUMED' else status end where id=$1`, [c.lot_id, c.counted_qty]);
      await t.q(
        `insert into stock_move (mtype, material_id, lot_id, from_loc, to_loc, qty, weight_gr, value, ref_doc, user_name)
         values ('ADJUST',$1,$2,$3,$3,$4,$5,$6,$7,$8)`,
        [l!.material_id, c.lot_id, l!.location_code, col === "qty" ? c.diff : 0, col === "weight_gr" ? c.diff : 0, c.value, c.no, s.username],
      );
      const v = Math.abs(Number(c.value));
      const inv = invAcc(l!.mtype);
      const lines = Number(c.diff) < 0 ? [{ acc: "5201", d: v }, { acc: inv, k: v }] : [{ acc: inv, d: v }, { acc: "5201", k: v }];
      const jv = await postJournal(t, { source: "MM", ref: c.no, int: "INT-06", memo: `Adjustment opname ${l!.code}`, user: s.username }, lines);
      await logInt(t, "INT-06", c.no, { adjustment: c.no, lot: l!.code, diff: Number(c.diff), value: Number(c.value), journal: jv }, s.username);
      await t.q("update stock_count set status='POSTED', approved_by=$2 where id=$1", [id, s.username]);
      return `${c.no} diposting, jurnal ${jv}.`;
    });
  });
}
