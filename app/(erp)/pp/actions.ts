"use server";

import { redirect } from "next/navigation";
import { tx, type Tx } from "@/lib/db";
import { act, audit, type ActionState } from "@/lib/action";
import { requireRole, UserError } from "@/lib/auth";
import { logInt, nextNo, num, postJournal, str } from "@/lib/erp";
import { addDays, today } from "@/lib/fmt";

type BomItem = { component_id: number; qty: number; carat: number; code: string; base_uom: string; mtype: string; category: string | null; lead_time_days: number };

async function bomItems(t: Tx, bomId: number) {
  return t.q<BomItem>(
    `select bi.component_id, bi.qty, bi.carat, m.code, m.base_uom, m.mtype, m.category, m.lead_time_days
     from bom_item bi join material m on m.id=bi.component_id where bi.bom_id=$1`,
    [bomId],
  );
}

/** Kebutuhan komponen untuk sejumlah FG. Logam ditambah toleransi susut dari BOM. */
const need = (i: BomItem, qty: number, shrink: number) =>
  Math.round(Number(i.qty) * qty * (i.base_uom === "gr" ? 1 + shrink / 100 : 1) * 1000) / 1000;

// ---------- BOM (FR-19, FR-20) ----------

export async function createBOM(_: ActionState, fd: FormData) {
  return act(async () => {
    await requireRole("PPIC");
    const materialId = num(fd.get("material_id"), "Produk FG");
    const shrink = num(fd.get("shrink_pct"), "Toleransi susut", { allowZero: true });
    const comps = fd.getAll("component_id").map((c, i) => ({
      id: Number(c),
      qty: Number(String(fd.getAll("qty")[i] ?? "").replace(",", ".")),
      carat: Number(String(fd.getAll("carat")[i] ?? "0").replace(",", ".")) || 0,
    })).filter((c) => c.id && c.qty > 0);
    if (!comps.length) throw new UserError("Isi minimal satu komponen dengan jumlah lebih dari nol.");
    const bomId = await tx(async (t) => {
      const v = await t.one<{ v: number }>("select coalesce(max(version),0)+1 v from bom where material_id=$1", [materialId]);
      const b = await t.one<{ id: number }>(
        "insert into bom (material_id, version, status, shrink_pct, note) values ($1,$2,'SAMPLE',$3,$4) returning id",
        [materialId, v!.v, shrink, String(fd.get("note") || "") || null],
      );
      for (const c of comps) {
        await t.q("insert into bom_item (bom_id, component_id, qty, carat) values ($1,$2,$3,$4)", [b!.id, c.id, c.qty, c.carat]);
      }
      return b!.id;
    });
    await audit(`BOM sampel baru dibuat (id ${bomId}).`);
    redirect(`/pp/bom/${bomId}`);
  });
}

/** Validasi sampel: berat aktual memperbarui BOM, lalu versi ini menjadi BOM aktif. */
export async function releaseBOM(_: ActionState, fd: FormData) {
  return act(async () => {
    await requireRole("PPIC");
    const bomId = num(fd.get("bom_id"), "BOM");
    return tx(async (t) => {
      const b = await t.one<{ material_id: number; status: string; version: number }>("select * from bom where id=$1 for update", [bomId]);
      if (!b || b.status !== "SAMPLE") throw new UserError("Hanya BOM sampel yang bisa ditetapkan aktif.");
      const ids = fd.getAll("item_id").map(Number);
      const qtys = fd.getAll("item_qty").map((x) => Number(String(x).replace(",", ".")));
      for (let i = 0; i < ids.length; i++) {
        if (qtys[i] > 0) await t.q("update bom_item set qty=$2 where id=$1 and bom_id=$3", [ids[i], qtys[i], bomId]);
      }
      const shrink = fd.get("shrink_pct");
      if (shrink) await t.q("update bom set shrink_pct=$2 where id=$1", [bomId, Number(String(shrink).replace(",", "."))]);
      await t.q("update bom set status='OBSOLETE' where material_id=$1 and status='ACTIVE'", [b.material_id]);
      await t.q("update bom set status='ACTIVE' where id=$1", [bomId]);
      return `BOM versi ${b.version} ditetapkan sebagai BOM aktif.`;
    });
  });
}

export async function createSampleSPK(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("PPIC");
    const bomId = num(fd.get("bom_id"), "BOM");
    const spkId = await tx(async (t) => {
      const b = await t.one<{ material_id: number }>("select material_id from bom where id=$1", [bomId]);
      const no = await nextNo(t, "SPK");
      const r = await t.one<{ id: number }>(
        `insert into spk (no, material_id, bom_id, qty, due_date, is_sample, created_by) values ($1,$2,$3,1,$4,true,$5) returning id`,
        [no, b!.material_id, bomId, addDays(today(), 7), s.username],
      );
      return r!.id;
    });
    await audit(`SPK baru diterbitkan (id ${spkId}).`);
    redirect(`/pp/spk/${spkId}`);
  });
}

// ---------- Forecast, MPS, MRP (FR-12, FR-13) ----------

export async function saveForecast(_: ActionState, fd: FormData) {
  return act(async () => {
    await requireRole("PPIC");
    const period = str(fd.get("period"), "Periode");
    return tx(async (t) => {
      const ids = fd.getAll("material_id").map(Number);
      const qtys = fd.getAll("qty").map((x) => Math.max(0, Math.round(Number(x) || 0)));
      for (let i = 0; i < ids.length; i++) {
        await t.q(
          `insert into forecast (material_id, period, qty) values ($1,$2,$3)
           on conflict (material_id, period) do update set qty=excluded.qty`,
          [ids[i], period, qtys[i]],
        );
      }
      return `Forecast ${period} disimpan.`;
    });
  });
}

export async function runMRP(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("PPIC");
    const period = str(fd.get("period"), "Periode");
    const periodEnd = addDays(`${period}-01`, 40).slice(0, 7) + "-01";
    const dueMts = addDays(periodEnd, -1);

    return tx(async (t) => {
      const created: string[] = [];

      // 1) Pesanan khusus dari SD (INT-01): make-to-order, satu SPK per demand.
      const demands = await t.q<{ id: number; so_id: number; material_id: number; qty: number; due_date: string; so_no: string }>(
        `select d.*, to_char(d.due_date,'YYYY-MM-DD') due_date, so.no so_no from demand d join sales_order so on so.id=d.so_id
         where d.status='OPEN' order by d.due_date for update of d`);
      for (const d of demands) {
        const bom = await t.one<{ id: number }>("select id from bom where material_id=$1 and status='ACTIVE'", [d.material_id]);
        if (!bom) throw new UserError(`Produk pesanan ${d.so_no} belum memiliki BOM aktif. Buat BOM sampel dan validasi dulu.`);
        const no = await nextNo(t, "SPK");
        await t.q(
          `insert into spk (no, material_id, bom_id, qty, due_date, so_id, created_by) values ($1,$2,$3,$4,$5,$6,$7)`,
          [no, d.material_id, bom.id, d.qty, d.due_date, d.so_id, s.username],
        );
        await t.q("update demand set status='PLANNED' where id=$1", [d.id]);
        await logInt(t, "INT-03", d.so_no, { so: d.so_no, spk: no, status: "PLANNED", estimasi_selesai: d.due_date }, s.username);
        created.push(`${no} (${d.so_no})`);
      }

      // 2) Make-to-stock: forecast periode dikurangi stok FG dan SPK stok yang masih berjalan.
      const mts = await t.q<{ material_id: number; code: string; fc: number; stock: number; open_spk: number; bom_id: number | null }>(
        `select m.id material_id, m.code,
           coalesce((select qty from forecast f where f.material_id=m.id and f.period=$1),0)::int fc,
           (select count(*) from lot l where l.material_id=m.id and l.status='AVAILABLE')::int stock,
           coalesce((select sum(qty) from spk where material_id=m.id and so_id is null and not is_sample and status not in ('CLOSED')),0)::int open_spk,
           (select id from bom b where b.material_id=m.id and b.status='ACTIVE') bom_id
         from material m where m.mtype='FG' and m.active order by m.code`,
        [period],
      );
      for (const m of mts) {
        const net = m.fc - m.stock - m.open_spk;
        if (net <= 0) continue;
        if (!m.bom_id) throw new UserError(`${m.code} butuh ${net} pcs tapi belum memiliki BOM aktif.`);
        const no = await nextNo(t, "SPK");
        await t.q(`insert into spk (no, material_id, bom_id, qty, due_date, created_by) values ($1,$2,$3,$4,$5,$6)`, [
          no, m.material_id, m.bom_id, net, dueMts, s.username,
        ]);
        created.push(`${no} (${m.code} ${net} pcs)`);
      }

      // 3) Kebutuhan material dari semua SPK planned dibandingkan stok + PO terbuka + MR/PR yang belum jadi PO.
      const planned = await t.q<{ id: number; no: string; bom_id: number; qty: number; shrink_pct: number }>(
        "select s.id, s.no, s.bom_id, s.qty, b.shrink_pct from spk s join bom b on b.id=s.bom_id where s.status='PLANNED'");
      const req = new Map<number, { qty: number; item: BomItem; spk: number }>();
      for (const p of planned) {
        for (const i of await bomItems(t, p.bom_id)) {
          const cur = req.get(i.component_id) ?? { qty: 0, item: i, spk: p.id };
          cur.qty += need(i, p.qty, Number(p.shrink_pct));
          req.set(i.component_id, cur);
        }
      }
      const mrs: string[] = [];
      for (const [mid, r] of req) {
        const sup = await t.one<{ stock: number; po: number; mr: number }>(
          `select
            coalesce((select sum(case when m.base_uom='gr' then l.weight_gr else l.qty end) from lot l join material m on m.id=l.material_id
                      where l.material_id=$1 and l.status='AVAILABLE' and l.location_code='WH-RM'),0)::float8 stock,
            coalesce((select sum(qty-received_qty) from purchase_order where material_id=$1 and status in ('OPEN','PARTIAL')),0)::float8 po,
            coalesce((select sum(qty) from material_request mr where mr.material_id=$1 and mr.status in ('OPEN','PR')
                      and not exists (select 1 from purchase_req pr join purchase_order po on po.pr_id=pr.id where pr.mr_id=mr.id)),0)::float8 mr`,
          [mid],
        );
        const shortage = Math.round((r.qty - Number(sup!.stock) - Number(sup!.po) - Number(sup!.mr)) * 1000) / 1000;
        if (shortage > 0) {
          const no = await nextNo(t, "MR");
          await t.q(
            `insert into material_request (no, material_id, qty, source, spk_id, need_date, note, created_by)
             values ($1,$2,$3,'MRP',$4,$5,$6,$7)`,
            [no, mid, shortage, r.spk, addDays(today(), r.item.lead_time_days), `Kebutuhan MRP ${r.qty} vs pasokan ${r.qty - shortage}`, s.username],
          );
          mrs.push(`${no} (${r.item.code})`);
        }
      }

      const parts = [
        created.length ? `SPK planned: ${created.join(", ")}` : "Tidak ada SPK baru",
        mrs.length ? `MR ke MM: ${mrs.join(", ")}` : "material mencukupi",
      ];
      return `MRP ${period} selesai. ${parts.join(". ")}.`;
    });
  });
}

// ---------- SPK ----------

export async function createSPK(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("PPIC");
    const materialId = num(fd.get("material_id"), "Produk");
    const qty = Math.round(num(fd.get("qty"), "Jumlah"));
    const due = str(fd.get("due_date"), "Tanggal selesai");
    const spkId = await tx(async (t) => {
      const b = await t.one<{ id: number }>("select id from bom where material_id=$1 and status='ACTIVE'", [materialId]);
      if (!b) throw new UserError("Produk belum memiliki BOM aktif.");
      const no = await nextNo(t, "SPK");
      const r = await t.one<{ id: number }>(
        "insert into spk (no, material_id, bom_id, qty, due_date, created_by) values ($1,$2,$3,$4,$5,$6) returning id",
        [no, materialId, b.id, qty, due, s.username],
      );
      return r!.id;
    });
    await audit(`SPK baru diterbitkan (id ${spkId}).`);
    redirect(`/pp/spk/${spkId}`);
  });
}

export async function rescheduleSPK(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("PPIC");
    const id = num(fd.get("id"), "SPK");
    const due = str(fd.get("due_date"), "Tanggal baru");
    return tx(async (t) => {
      const sp = await t.one<{ no: string; so_no: string | null; status: string }>(
        "select s.no, s.status, so.no so_no from spk s left join sales_order so on so.id=s.so_id where s.id=$1", [id]);
      if (!sp || sp.status === "CLOSED") throw new UserError("SPK sudah ditutup.");
      await t.q("update spk set due_date=$2 where id=$1", [id, due]);
      if (sp.so_no) await logInt(t, "INT-03", sp.so_no, { spk: sp.no, status: sp.status, estimasi_selesai: due }, s.username);
      return `${sp.no} dijadwalkan ulang ke ${due}.`;
    });
  });
}

/** Release SPK (FR-15) dan issue material per SPK dari gudang secara FIFO (FR-09). */
export async function releaseSPK(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("PPIC", "GUDANG");
    const id = num(fd.get("id"), "SPK");
    return tx(async (t) => {
      const sp = await t.one<{ id: number; no: string; qty: number; bom_id: number; status: string; so_id: number | null; family: string; shrink_pct: number; due: string; is_sample: boolean; bstatus: string }>(
        `select s.*, to_char(s.due_date,'YYYY-MM-DD') due, m.family, b.shrink_pct, b.status bstatus from spk s join material m on m.id=s.material_id
         join bom b on b.id=s.bom_id where s.id=$1 for update of s`, [id]);
      if (!sp || sp.status !== "PLANNED") throw new UserError("Hanya SPK planned yang bisa dirilis.");
      if (!sp.is_sample && sp.bstatus !== "ACTIVE") throw new UserError("BOM SPK ini sudah tidak aktif.");

      const items = await bomItems(t, sp.bom_id);
      let totalValue = 0;
      let metal = 0;
      const issued: string[] = [];
      for (const i of items) {
        let remaining = need(i, sp.qty, Number(sp.shrink_pct));
        const col = i.base_uom === "gr" ? "weight_gr" : "qty";
        const lots = await t.q<{ id: number; code: string; avail: number; unit_cost: number; carat: number; qty: number }>(
          `select id, code, ${col}::float8 avail, unit_cost, carat, qty from lot where material_id=$1 and location_code='WH-RM' and status='AVAILABLE'
           order by received_at, id for update`, [i.component_id]);
        const have = lots.reduce((a, l) => a + Number(l.avail), 0);
        if (have + 1e-9 < remaining) {
          throw new UserError(`Stok ${i.code} kurang: butuh ${remaining} ${i.base_uom}, tersedia ${have}. Jalankan MRP atau proses MR terlebih dahulu.`);
        }
        for (const l of lots) {
          if (remaining <= 1e-9) break;
          const take = Math.min(Number(l.avail), remaining);
          remaining = Math.round((remaining - take) * 1000) / 1000;
          const left = Math.round((Number(l.avail) - take) * 1000) / 1000;
          const caratTake = col === "qty" && Number(l.qty) > 0 ? (Number(l.carat) * take) / Number(l.qty) : 0;
          await t.q(
            `update lot set ${col}=$2::float8, carat=greatest(carat-$3::float8,0), status=case when $2::float8 <= 0 then 'CONSUMED' else status end where id=$1`,
            [l.id, left, caratTake],
          );
          const value = Math.round(take * Number(l.unit_cost));
          totalValue += value;
          if (i.base_uom === "gr") metal += take;
          await t.q(
            `insert into stock_move (mtype, material_id, lot_id, from_loc, to_loc, qty, weight_gr, carat, value, ref_doc, spk_id, user_name)
             values ('GI_SPK',$1,$2,'WH-RM','WH-WIP',$3,$4,$5,$6,$7,$8,$9)`,
            [i.component_id, l.id, col === "qty" ? take : 0, col === "weight_gr" ? take : 0, caratTake, value, sp.no, id, s.username],
          );
          issued.push(`${l.code} ${take}${i.base_uom === "gr" ? "g" : "pcs"}`);
        }
      }

      const hasStone = items.some((i) => i.category === "BATU");
      const ops = await t.q<{ seq: number; op_name: string; wc_code: string; std_min_per_unit: number }>(
        "select seq, op_name, wc_code, std_min_per_unit from routing where family=$1 order by seq", [sp.family]);
      for (const o of ops) {
        if (o.wc_code === "WC-BTU" && !hasStone) continue;
        await t.q("insert into spk_op (spk_id, seq, op_name, wc_code, planned_min) values ($1,$2,$3,$4,$5)", [
          id, o.seq, o.op_name, o.wc_code, Number(o.std_min_per_unit) * sp.qty,
        ]);
      }
      metal = Math.round(metal * 1000) / 1000;
      await t.q("update spk set status='RELEASED', released_at=now(), issued_weight=$2, wip_value=$3 where id=$1", [id, metal, totalValue]);

      const jv = await postJournal(t, { source: "PP", ref: sp.no, int: "INT-06", memo: `Issue material ke ${sp.no}`, user: s.username }, [
        { acc: "1302", d: totalValue }, { acc: "1301", k: totalValue },
      ]);
      await logInt(t, "INT-06", sp.no, { spk: sp.no, issue: issued, value: totalValue, journal: jv }, s.username);
      if (sp.so_id) {
        const so = await t.one<{ no: string }>("select no from sales_order where id=$1", [sp.so_id]);
        await logInt(t, "INT-03", so!.no, { spk: sp.no, status: "RELEASED", estimasi_selesai: sp.due }, s.username);
      }
      return `${sp.no} dirilis. Material keluar: ${issued.join(", ")}.`;
    });
  });
}

/** Konfirmasi operasi: berat masuk, keluar, dan scrap; sistem menghitung susut (FR-16). */
export async function confirmOp(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("PRODUKSI", "PPIC");
    const opId = num(fd.get("op_id"), "Operasi");
    const win = num(fd.get("weight_in"), "Berat masuk");
    const wout = num(fd.get("weight_out"), "Berat keluar");
    const scrap = num(fd.get("scrap_gr"), "Scrap", { allowZero: true });
    const stone = fd.get("stone_gr") ? num(fd.get("stone_gr"), "Berat batu", { allowZero: true }) : 0;
    if (wout + scrap > win + stone + 1e-9) throw new UserError("Berat keluar + scrap tidak boleh melebihi berat masuk + berat batu yang dipasang.");
    return tx(async (t) => {
      const op = await t.one<{ id: number; spk_id: number; seq: number; op_name: string; status: string; wc_code: string }>(
        "select * from spk_op where id=$1 for update", [opId]);
      if (!op || op.status !== "PENDING") throw new UserError("Operasi sudah dikonfirmasi.");
      if (op.wc_code === "WC-QC") throw new UserError("Operasi QC dikonfirmasi lewat form QC.");
      const prev = await t.one<{ c: number }>(
        "select count(*)::int c from spk_op where spk_id=$1 and seq<$2 and status='PENDING' and wc_code<>'WC-QC'", [op.spk_id, op.seq]);
      if (prev!.c > 0) throw new UserError("Selesaikan operasi sebelumnya terlebih dahulu.");
      const sp = await t.one<{ no: string; status: string; so_id: number | null; shrink_pct: number; ops: number }>(
        `select s.no, s.status, s.so_id, b.shrink_pct, (select count(*) from spk_op o where o.spk_id=s.id)::int ops
         from spk s join bom b on b.id=s.bom_id where s.id=$1`, [op.spk_id]);
      if (!sp || !["RELEASED", "IN_PROGRESS"].includes(sp.status)) throw new UserError("SPK belum dirilis atau sudah selesai.");

      // Susut = berat masuk + berat batu yang dipasang − berat keluar − scrap (laporan JAPUNDA 6.3).
      const susut = Math.round((win + stone - wout - scrap) * 1000) / 1000;
      await t.q(
        "update spk_op set weight_in=$2, weight_out=$3, scrap_gr=$4, susut_gr=$5, stone_gr=$7, status='DONE', operator=$6, done_at=now() where id=$1",
        [opId, win, wout, scrap, susut, s.username, stone],
      );
      const left = await t.one<{ c: number }>(
        "select count(*)::int c from spk_op where spk_id=$1 and status='PENDING' and wc_code<>'WC-QC'", [op.spk_id]);
      const newStatus = left!.c === 0 ? "QC" : "IN_PROGRESS";
      await t.q("update spk set status=$2 where id=$1", [op.spk_id, newStatus]);
      if (sp.so_id && newStatus !== sp.status) {
        const so = await t.one<{ no: string }>("select no from sales_order where id=$1", [sp.so_id]);
        await logInt(t, "INT-03", so!.no, { spk: sp.no, status: newStatus, operasi: op.op_name }, s.username);
      }
      // Toleransi susut per operasi = toleransi BOM dibagi jumlah operasi produksi.
      const tol = Number(sp.shrink_pct) / Math.max(1, sp.ops - 1);
      const pctSusut = win + stone > 0 ? (susut / (win + stone)) * 100 : 0;
      const warn = pctSusut > tol ? ` PERINGATAN: susut ${pctSusut.toFixed(2)}% melebihi toleransi ${tol.toFixed(2)}% per operasi.` : "";
      return `${op.op_name} dikonfirmasi, susut ${susut} g (${pctSusut.toFixed(2)}%).${warn}`;
    });
  });
}

/**
 * QC hasil produksi (FR-17). Lulus: FG berserial diterima di gudang FG, scrap kembali ke stok,
 * SPK ditutup dan biayanya dikirim ke FI (FR-18, INT-08). Rework: operasi poles diulang.
 */
export async function qcSPK(_: ActionState, fd: FormData) {
  return act(async () => {
    const s = await requireRole("PRODUKSI", "PPIC");
    const id = num(fd.get("id"), "SPK");
    const r0 = String(fd.get("result") || "PASS");
    const result = r0 === "REWORK" ? "REWORK" : r0 === "REJECT" ? "REJECT" : "PASS";
    const note = String(fd.get("note") || "") || null;
    return tx(async (t) => {
      const sp = await t.one<{ id: number; no: string; qty: number; status: string; material_id: number; bom_id: number; so_id: number | null; wip_value: number; issued_weight: number; kadar: number | null; is_sample: boolean; mcode: string }>(
        `select s.*, m.kadar, m.code mcode from spk s join material m on m.id=s.material_id where s.id=$1 for update of s`, [id]);
      if (!sp || sp.status !== "QC") throw new UserError("SPK belum siap QC.");
      const so = sp.so_id ? await t.one<{ no: string }>("select no from sales_order where id=$1", [sp.so_id]) : undefined;

      if (result === "REWORK") {
        const last = await t.one<{ id: number }>(
          "select id from spk_op where spk_id=$1 and wc_code<>'WC-QC' order by seq desc limit 1", [id]);
        await t.q("update spk_op set status='PENDING', weight_in=null, weight_out=null, scrap_gr=null, susut_gr=null where id=$1", [last!.id]);
        await t.q("update spk set status='IN_PROGRESS', qc_result='REWORK', qc_note=$2 where id=$1", [id, note]);
        if (so) await logInt(t, "INT-03", so.no, { spk: sp.no, status: "REWORK", catatan: note }, s.username);
        return `${sp.no} dikembalikan ke operasi terakhir untuk rework.`;
      }

      const ops = await t.q<{ id: number; wc_code: string; planned_min: number; weight_out: number | null; stone_gr: number | null; scrap_gr: number | null; susut_gr: number | null; rate_per_min: number }>(
        `select o.*, w.rate_per_min from spk_op o join work_center w on w.code=o.wc_code where o.spk_id=$1 order by o.seq`, [id]);
      const prod = ops.filter((o) => o.wc_code !== "WC-QC");
      const metalOut = Number(prod[prod.length - 1]?.weight_out ?? 0);
      const scrap = prod.reduce((a, o) => a + Number(o.scrap_gr ?? 0), 0);
      const susut = prod.reduce((a, o) => a + Number(o.susut_gr ?? 0), 0);
      const conversion = Math.round(ops.reduce((a, o) => a + Number(o.planned_min) * Number(o.rate_per_min), 0));
      await t.q("update spk_op set status='DONE', operator=$2, done_at=now() where spk_id=$1 and wc_code='WC-QC'", [id, s.username]);

      // Nilai scrap dikembalikan ke stok dengan harga pokok rata-rata logam yang dikeluarkan.
      const avgMetal = Number(sp.issued_weight) > 0
        ? (await t.one<{ v: number }>(
            "select coalesce(sum(value)/nullif(sum(weight_gr),0),0)::float8 v from stock_move where spk_id=$1 and mtype='GI_SPK' and weight_gr>0", [id]))!.v
        : 0;
      const scrapMatId = (await t.one<{ id: number }>("select id from material where code='SC-SCR-AU750'"))?.id;

      // Tolak/lebur (laporan JAPUNDA Tabel VI.2): produk tidak bisa di-rework, seluruh logam dilebur menjadi lot scrap.
      if (result === "REJECT") {
        const stoneRecorded = prod.reduce((a, o) => a + Number(o.stone_gr ?? 0), 0);
        const melted = Math.round((scrap + Math.max(0, metalOut - stoneRecorded)) * 1000) / 1000;
        const meltValue = Math.round(melted * Number(avgMetal));
        const loss = Math.round(Number(sp.wip_value) + conversion - meltValue);
        await t.q("update spk_op set status='DONE', operator=$2, done_at=now() where spk_id=$1 and wc_code='WC-QC'", [id, s.username]);
        let lotNo = "";
        if (melted > 0 && scrapMatId) {
          lotNo = await nextNo(t, "LT");
          const l = await t.one<{ id: number }>(
            `insert into lot (code, material_id, location_code, weight_gr, kadar, unit_cost, source_doc, spk_id) values ($1,$2,'WH-RM',$3,$4,$5,$6,$7) returning id`,
            [lotNo, scrapMatId, melted, sp.kadar, avgMetal, sp.no, id]);
          await t.q(
            `insert into stock_move (mtype, material_id, lot_id, from_loc, to_loc, weight_gr, value, ref_doc, spk_id, user_name)
             values ('RETURN_SPK',$1,$2,'WH-WIP','WH-RM',$3,$4,$5,$6,$7)`,
            [scrapMatId, l!.id, melted, meltValue, sp.no, id, s.username]);
        }
        await t.q("update spk set status='CLOSED', qc_result='REJECT', qc_note=$2, closed_at=now(), wip_value=0 where id=$1", [id, note]);
        const jv = await postJournal(t, { source: "PP", ref: sp.no, int: "INT-08", memo: `Penutupan ${sp.no}: produk ditolak QC dan dilebur`, user: s.username }, [
          { acc: "1302", d: conversion }, { acc: "5301", k: conversion },
          { acc: "1301", d: meltValue }, { acc: "5201", d: loss },
          { acc: "1302", k: Number(sp.wip_value) + conversion },
        ]);
        await logInt(t, "INT-08", sp.no, { spk: sp.no, hasil: "DITOLAK_DILEBUR", lot_scrap: lotNo, berat_lebur: melted, nilai_lebur: meltValue, kerugian: loss, journal: jv }, s.username);
        if (sp.so_id && so) {
          // Pesanan pelanggan tetap harus dipenuhi: demand baru agar MRP menerbitkan SPK pengganti.
          const due = await t.one<{ d: string }>("select to_char(due_date,'YYYY-MM-DD') d from spk where id=$1", [id]);
          await t.q("insert into demand (source, so_id, material_id, qty, due_date) values ('SO',$1,$2,$3,$4)", [sp.so_id, sp.material_id, sp.qty, due!.d]);
          await logInt(t, "INT-03", so.no, { spk: sp.no, status: "DITOLAK", catatan: "SPK pengganti dibuat saat MRP berikutnya" }, s.username);
        }
        return `${sp.no} ditolak QC: ${melted} g dilebur menjadi ${lotNo || "scrap"}, kerugian Rp${loss.toLocaleString("id-ID")} dibebankan ke selisih persediaan. Jurnal ${jv}.${sp.so_id ? " Demand pengganti dikirim ke MRP." : ""}`;
      }

      const scrapValue = Math.round(scrap * Number(avgMetal));
      const scrapMat = scrapMatId ? { id: scrapMatId } : undefined;
      let scrapLot = "";
      if (scrap > 0 && scrapMat) {
        scrapLot = await nextNo(t, "LT");
        const l = await t.one<{ id: number }>(
          `insert into lot (code, material_id, location_code, weight_gr, kadar, unit_cost, source_doc, spk_id) values ($1,$2,'WH-RM',$3,$4,$5,$6,$7) returning id`,
          [scrapLot, scrapMat.id, scrap, sp.kadar, avgMetal, sp.no, id]);
        await t.q(
          `insert into stock_move (mtype, material_id, lot_id, from_loc, to_loc, weight_gr, value, ref_doc, spk_id, user_name)
           values ('RETURN_SPK',$1,$2,'WH-WIP','WH-RM',$3,$4,$5,$6,$7)`,
          [scrapMat.id, l!.id, scrap, scrapValue, sp.no, id, s.username]);
      }

      // FG berserial: biaya = material netto + biaya konversi work center.
      const fgValue = Number(sp.wip_value) - scrapValue + conversion;
      const unitCost = Math.round(fgValue / sp.qty);
      const stone = await t.one<{ g: number }>(
        "select coalesce(sum(bi.carat),0)::float8*0.2 g from bom_item bi where bi.bom_id=$1", [sp.bom_id]);
      // Jika berat batu dicatat saat operasi, batu sudah termasuk di berat keluar terakhir.
      const stoneRecorded = prod.reduce((a, o) => a + Number(o.stone_gr ?? 0), 0);
      const unitWeight = Math.round((metalOut / sp.qty + (stoneRecorded > 0 ? 0 : Number(stone!.g))) * 100) / 100;
      const serials: string[] = [];
      for (let i = 0; i < sp.qty; i++) {
        const sn = await nextNo(t, "SN");
        const l = await t.one<{ id: number }>(
          `insert into lot (code, material_id, location_code, qty, weight_gr, kadar, unit_cost, source_doc, spk_id) values ($1,$2,'WH-FG',1,$3,$4,$5,$6,$7) returning id`,
          [sn, sp.material_id, unitWeight, sp.kadar, unitCost, sp.no, id]);
        await t.q(
          `insert into stock_move (mtype, material_id, lot_id, from_loc, to_loc, qty, weight_gr, value, ref_doc, spk_id, user_name)
           values ('FG_RECEIPT',$1,$2,'WH-WIP','WH-FG',1,$3,$4,$5,$6,$7)`,
          [sp.material_id, l!.id, unitWeight, unitCost, sp.no, id, s.username]);
        serials.push(sn);
      }
      await t.q("update spk set status='CLOSED', qc_result='PASS', qc_note=$2, closed_at=now(), wip_value=0 where id=$1", [id, note]);

      const jv = await postJournal(t, { source: "PP", ref: sp.no, int: "INT-08", memo: `Penutupan ${sp.no}: FG ${serials.length} pcs`, user: s.username }, [
        { acc: "1302", d: conversion },
        { acc: "5301", k: conversion },
        { acc: "1303", d: unitCost * sp.qty },
        { acc: "1301", d: scrapValue },
        { acc: "1302", k: unitCost * sp.qty + scrapValue },
      ]);
      await logInt(t, "INT-08", sp.no, {
        spk: sp.no, produk: sp.mcode, qty: sp.qty, material_issue: Number(sp.wip_value), scrap_gr: scrap, scrap_value: scrapValue,
        susut_gr: Math.round(susut * 1000) / 1000, biaya_konversi: conversion, harga_pokok_per_pcs: unitCost, serial: serials, journal: jv,
      }, s.username);
      if (so) await logInt(t, "INT-03", so.no, { spk: sp.no, status: "CLOSED", serial: serials }, s.username);
      return `QC lulus. FG ${serials.join(", ")} diterima di gudang FG. ${scrapLot ? `Scrap ${scrap} g kembali sebagai ${scrapLot}. ` : ""}Jurnal ${jv}.`;
    });
  });
}
