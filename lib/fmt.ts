const rp = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const num = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });
const dt = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });
const dtt = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta",
});

export const idr = (v: unknown) => `Rp${rp.format(Math.round(Number(v) || 0))}`;
export const n = (v: unknown, unit?: string | null) => `${num.format(Number(v) || 0)}${unit ? ` ${unit}` : ""}`;
export const gr = (v: unknown) => `${num.format(Number(v) || 0)} g`;
export const pct = (v: unknown, digits = 1) => `${(Number(v) || 0).toFixed(digits).replace(".", ",")}%`;
export const date = (v: unknown) => (v ? dt.format(new Date(v as string)) : "–");
export const datetime = (v: unknown) => (v ? dtt.format(new Date(v as string)) : "–");

/** Jumlah dalam satuan dasar material: gram untuk logam, pcs untuk lainnya. */
export const baseQty = (m: { base_uom: string }, l: { weight_gr: number; qty: number }) =>
  m.base_uom === "gr" ? Number(l.weight_gr) : Number(l.qty);

/** Tanggal hari ini (zona Jakarta) dalam format YYYY-MM-DD. */
export function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
}

export function addDays(d: string, days: number): string {
  const x = new Date(d + "T00:00:00Z");
  x.setUTCDate(x.getUTCDate() + days);
  return x.toISOString().slice(0, 10);
}
