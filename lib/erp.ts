import "server-only";
import type { Tx } from "./db";
import { UserError } from "./auth";

/** Nomor dokumen berurutan: PO-0001, SO-0001, LT-000008, SN-000015, ... */
export async function nextNo(t: Tx, prefix: string): Promise<string> {
  const r = await t.one<{ last: number }>(
    `insert into doc_seq (prefix, last) values ($1, 1)
     on conflict (prefix) do update set last = doc_seq.last + 1 returning last`,
    [prefix],
  );
  const width = prefix === "LT" || prefix === "SN" ? 6 : 4;
  return `${prefix}-${String(r!.last).padStart(width, "0")}`;
}

export type JLine = { acc: string; d?: number; k?: number };

/** Posting jurnal berpasangan. Menolak jurnal yang tidak seimbang. */
export async function postJournal(
  t: Tx,
  j: { source: string; ref: string; memo: string; int?: string; branch?: string; user?: string; date?: string; allowClosed?: boolean },
  lines: JLine[],
): Promise<string> {
  // FR-27: posting ke periode yang sudah ditutup ditolak (kecuali jurnal penutup tahun).
  if (!j.allowClosed) {
    const per = await t.one<{ period: string; status: string }>(
      `select p.period, p.status from period p
       where p.period = to_char(coalesce($1::date, (now() at time zone 'Asia/Jakarta')::date), 'YYYY-MM')`,
      [j.date ?? null],
    );
    if (per?.status === "CLOSED") {
      throw new UserError(`Periode ${per.period} sudah ditutup. Buka periode di menu FI › Periode & tutup buku, atau posting ke periode berjalan.`);
    }
  }
  const clean = lines
    .map((l) => ({ acc: l.acc, d: Math.round(l.d ?? 0), k: Math.round(l.k ?? 0) }))
    .filter((l) => l.d !== 0 || l.k !== 0);
  if (!clean.length) return "";
  const td = clean.reduce((s, l) => s + l.d, 0);
  const tk = clean.reduce((s, l) => s + l.k, 0);
  if (td !== tk) {
    // selisih pembulatan ditaruh di baris terakhir sisi yang lebih kecil
    const diff = td - tk;
    const last = clean[clean.length - 1];
    if (Math.abs(diff) > 2) throw new Error(`Jurnal ${j.ref} tidak seimbang (${td} vs ${tk})`);
    if (diff > 0) last.k += diff; else last.d -= diff;
  }
  const no = await nextNo(t, "JV");
  const h = await t.one<{ id: number }>(
    `insert into journal (no, jdate, source, ref_doc, int_code, branch, memo, user_name)
     values ($1, coalesce($2::date, (now() at time zone 'Asia/Jakarta')::date), $3, $4, $5, $6, $7, $8) returning id`,
    [no, j.date ?? null, j.source, j.ref, j.int ?? null, j.branch ?? "PUSAT", j.memo, j.user ?? null],
  );
  for (const l of clean) {
    await t.q("insert into journal_line (journal_id, account_code, debit, credit) values ($1,$2,$3,$4)", [h!.id, l.acc, l.d, l.k]);
  }
  return no;
}

export const INT_DIR: Record<string, string> = {
  "INT-01": "SD → PP",
  "INT-02": "MM → SD",
  "INT-03": "PP → SD",
  "INT-04": "SD → MM",
  "INT-05": "SD → MM",
  "INT-06": "MM → FI",
  "INT-07": "MM → FI",
  "INT-08": "PP → FI",
  "SD-FI": "SD → FI",
};

export const INT_DESC: Record<string, string> = {
  "INT-01": "Sales order dikonfirmasi menjadi demand MPS/MRP",
  "INT-02": "Cek stok FG per lokasi dan serial",
  "INT-03": "Status dan estimasi selesai SPK",
  "INT-04": "Goods issue penjualan / retur (serial FG)",
  "INT-05": "Permintaan transfer stok ke toko, cabang, atau event",
  "INT-06": "Nilai persediaan dari GR, issue, dan adjustment",
  "INT-07": "Data PO dan GR untuk 3-way matching",
  "INT-08": "Konsumsi material, susut, dan biaya SPK",
  "SD-FI": "Faktur dan goods issue membentuk jurnal",
};

/** Mencatat pertukaran data antarmodul ke log integrasi. */
export async function logInt(t: Tx, code: string, ref: string, payload: unknown, user?: string) {
  await t.q("insert into int_log (code, direction, ref_doc, payload, user_name) values ($1,$2,$3,$4,$5)", [
    code, INT_DIR[code] ?? "-", ref, JSON.stringify(payload), user ?? null,
  ]);
}

export async function branchOf(t: Tx, loc: string): Promise<string> {
  const r = await t.one<{ branch: string }>("select branch from location where code = $1", [loc]);
  return r?.branch ?? "PUSAT";
}

/** Harga emas/perak per gram yang berlaku untuk logam dan kadar tertentu (VK11). */
export async function pricePerGram(t: Tx, metal: string | null, kadar: number | null): Promise<number> {
  if (!metal) return 0;
  const r = await t.one<{ price_per_gram: number }>(
    `select price_per_gram from price_condition where metal = $1 and kadar = $2
     order by valid_from desc, id desc limit 1`,
    [metal, kadar],
  );
  if (!r) throw new UserError(`Harga ${metal} kadar ${kadar}% belum diisi di menu SD › Kondisi harga.`);
  return Number(r.price_per_gram);
}

export function num(v: FormDataEntryValue | null, label: string, opts: { min?: number; allowZero?: boolean } = {}): number {
  const s = String(v ?? "").trim().replace(",", ".");
  const x = Number(s);
  if (s === "" || !Number.isFinite(x)) throw new UserError(`${label} wajib diisi dengan angka.`);
  if (!opts.allowZero && x === 0) throw new UserError(`${label} tidak boleh nol.`);
  if (x < (opts.min ?? 0)) throw new UserError(`${label} tidak boleh negatif.`);
  return x;
}

export function str(v: FormDataEntryValue | null, label: string): string {
  const s = String(v ?? "").trim();
  if (!s) throw new UserError(`${label} wajib diisi.`);
  return s;
}

/**
 * Stok bebas WH-RM per material (satuan dasar): stok tersedia di gudang bahan baku dikurangi kebutuhan
 * SPK planned yang belum mengambil material. Stok itu sudah dialokasikan ke SPK, jadi tidak boleh
 * dipakai lagi untuk menutup MR lain.
 */
export const FREE_STOCK_SQL = `
  select m.id material_id,
    coalesce((select sum(case when m.base_uom='gr' then l.weight_gr else l.qty end) from lot l
              where l.material_id=m.id and l.status='AVAILABLE' and l.location_code='WH-RM'),0)::float8 stock,
    coalesce((select sum(bi.qty * s.qty * case when m.base_uom='gr' then 1 + b.shrink_pct/100 else 1 end)
              from spk s join bom b on b.id=s.bom_id join bom_item bi on bi.bom_id=b.id
              where s.status='PLANNED' and bi.component_id=m.id),0)::float8 allocated
  from material m`;

export async function freeStock(t: Tx, materialId: number) {
  const r = await t.one<{ stock: number; allocated: number }>(`${FREE_STOCK_SQL} where m.id=$1`, [materialId]);
  const stock = Number(r?.stock ?? 0), allocated = Number(r?.allocated ?? 0);
  return { stock, allocated, free: Math.max(0, Math.round((stock - allocated) * 1000) / 1000) };
}
