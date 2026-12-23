"use server";

import { tx } from "@/lib/db";
import { act, type ActionState } from "@/lib/action";
import { requireRole, UserError } from "@/lib/auth";
import { num, str } from "@/lib/erp";

const ABBR: Record<string, string> = {
  CINCIN: "CIN", ANTING: "ANT", KALUNG: "KAL", GELANG: "GLG", LIONTIN: "LIO",
  BATU: "BT", KOMPONEN: "KMP", LOGAM: "", SCRAP: "SCR",
};

/** Material baru dengan kode otomatis, contoh RM-AU-750-0001 atau FG-CIN-AU750-0003 (FR-21). */
export async function createMaterial(_: ActionState, fd: FormData) {
  return act(async () => {
    await requireRole("PPIC", "GUDANG", "PURCHASING");
    const mtype = str(fd.get("mtype"), "Tipe");
    const name = str(fd.get("name"), "Nama");
    const metal = String(fd.get("metal") || "") || null;
    const kadar = fd.get("kadar") ? num(fd.get("kadar"), "Kadar") : null;
    const category = String(fd.get("category") || "").toUpperCase() || (mtype === "RM" ? "LOGAM" : null);
    if (mtype === "FG" && !category) throw new UserError("Family wajib diisi untuk barang jadi.");
    if ((mtype === "RM" || mtype === "FG") && (!metal || !kadar)) throw new UserError("Logam dan kadar wajib untuk RM dan FG.");
    const fineness = kadar ? String(Math.round(kadar * 10)) : "";

    let prefix: string;
    if (mtype === "FG") prefix = `FG-${ABBR[category!] ?? category!.slice(0, 3)}-${metal}${fineness}`;
    else if (mtype === "RM") prefix = `RM-${metal}-${fineness}`;
    else prefix = `SC-${ABBR[category ?? ""] || (category ?? "LN").slice(0, 3)}${category === "BATU" ? "-" + (String(fd.get("stone") || "LN").toUpperCase().slice(0, 3)) : ""}`;

    const base_uom = mtype === "FG" || category === "BATU" || category === "KOMPONEN" ? "pcs" : "gr";
    return tx(async (t) => {
      const c = await t.one<{ c: number }>("select count(*)::int c from material where code like $1", [`${prefix}-%`]);
      const code = `${prefix}-${String(c!.c + 1).padStart(4, "0")}`;
      await t.q(
        `insert into material (code, name, mtype, category, family, metal, kadar, base_uom, uom2, tracking, lead_time_days, reorder_point, reorder_qty, std_cost, ongkos, stone_price, discount)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
        [
          code, name, mtype, category, mtype === "FG" ? category : null, metal, kadar, base_uom, category === "BATU" ? "ct" : null,
          mtype === "FG" ? "SERIAL" : "LOT", Number(fd.get("lead_time_days") || 7), Number(fd.get("reorder_point") || 0),
          Number(fd.get("reorder_qty") || 0), Number(fd.get("std_cost") || 0), Number(fd.get("ongkos") || 0), Number(fd.get("stone_price") || 0), Number(fd.get("discount") || 0),
        ],
      );
      return `Material ${code} dibuat.`;
    });
  });
}

export async function updateROP(_: ActionState, fd: FormData) {
  return act(async () => {
    await requireRole("PPIC", "GUDANG", "PURCHASING");
    const id = num(fd.get("id"), "Material");
    return tx(async (t) => {
      await t.q("update material set reorder_point=$2, reorder_qty=$3 where id=$1", [
        id, num(fd.get("reorder_point"), "ROP", { allowZero: true }), num(fd.get("reorder_qty"), "Qty pesan", { allowZero: true }),
      ]);
      return "Parameter reorder disimpan.";
    });
  });
}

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

export async function createCustomer(_: ActionState, fd: FormData) {
  return act(async () => {
    await requireRole("SALES", "KEUANGAN");
    const name = str(fd.get("name"), "Nama");
    const type = fd.get("type") === "RESELLER" ? "RESELLER" : "RETAIL";
    return tx(async (t) => {
      const c = await t.one<{ c: number }>("select count(*)::int c from customer");
      const code = `C-${String(c!.c + 1).padStart(4, "0")}`;
      await t.q("insert into customer (code, name, type, credit_limit, term_days, phone, address) values ($1,$2,$3,$4,$5,$6,$7)", [
        code, name, type, type === "RESELLER" ? Number(fd.get("credit_limit") || 0) : 0, type === "RESELLER" ? Number(fd.get("term_days") || 30) : 0,
        String(fd.get("phone") || "") || null, String(fd.get("address") || "") || null,
      ]);
      return `Pelanggan ${code} dibuat.`;
    });
  });
}

export async function updateCredit(_: ActionState, fd: FormData) {
  return act(async () => {
    await requireRole("KEUANGAN", "MANAGER");
    const id = num(fd.get("id"), "Pelanggan");
    return tx(async (t) => {
      await t.q("update customer set credit_limit=$2 where id=$1", [id, num(fd.get("credit_limit"), "Batas kredit", { allowZero: true })]);
      return "Batas kredit disimpan.";
    });
  });
}

export async function createVendor(_: ActionState, fd: FormData) {
  return act(async () => {
    await requireRole("PURCHASING");
    const name = str(fd.get("name"), "Nama");
    return tx(async (t) => {
      const c = await t.one<{ c: number }>("select count(*)::int c from vendor");
      const code = `V-${String(c!.c + 1).padStart(3, "0")}`;
      await t.q("insert into vendor (code, name, contact, lead_time_days) values ($1,$2,$3,$4)", [
        code, name, String(fd.get("contact") || "") || null, Number(fd.get("lead_time_days") || 7),
      ]);
      return `Vendor ${code} dibuat.`;
    });
  });
}

/** Lokasi gudang, toko, cabang, atau event baru (FR-21). */
export async function createLocation(_: ActionState, fd: FormData) {
  return act(async () => {
    await requireRole("GUDANG", "MANAGER");
    const code = str(fd.get("code"), "Kode lokasi").toUpperCase();
    if (!/^WH-[A-Z0-9]+(-[A-Z0-9]+)*$/.test(code)) throw new UserError("Kode lokasi harus diawali WH-, contoh WH-MKT-CB2.");
    const name = str(fd.get("name"), "Nama lokasi");
    const type = str(fd.get("type"), "Jenis lokasi");
    if (!["WAREHOUSE", "PRODUCTION", "STORE", "BRANCH", "EVENT"].includes(type)) throw new UserError("Jenis lokasi tidak dikenal.");
    const parent = String(fd.get("parent") || "") || null;
    const branch = str(fd.get("branch"), "Kode cabang jurnal").toUpperCase().replace(/\s+/g, "-");
    const isSales = ["STORE", "BRANCH", "EVENT"].includes(type);
    return tx(async (t) => {
      const dup = await t.one("select 1 from location where code=$1", [code]);
      if (dup) throw new UserError(`Lokasi ${code} sudah ada.`);
      await t.q("insert into location (code, name, type, parent, branch, is_sales) values ($1,$2,$3,$4,$5,$6)", [
        code, name, type, parent, branch, isSales,
      ]);
      return `Lokasi ${code} dibuat${isSales ? " dan bisa dipilih di sales order" : ""}.`;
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
