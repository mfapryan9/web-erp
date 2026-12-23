// Membuat ulang skema dan mengisi data awal di Neon.
// Jalankan: npm run db:setup -- --konfirmasi=<host database>
// PERINGATAN: seluruh tabel di schema public dihapus terlebih dahulu.
import { Pool } from "@neondatabase/serverless";
import { readFileSync } from "node:fs";
import { scryptSync, randomBytes } from "node:crypto";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL belum di-set");

// Pengaman: host database harus diketik ulang, supaya database produksi tidak terhapus karena salah .env.
const host = new URL(url).hostname;
const confirm = process.argv.find((a) => a.startsWith("--konfirmasi="))?.split("=")[1];
if (confirm !== host) {
  console.error(`
db:setup akan MENGHAPUS SEMUA DATA di database:
  ${host}

Pastikan ini database development Anda, BUKAN database web online.
Jika yakin, jalankan:
  npm run db:setup -- --konfirmasi=${host}
`);
  process.exit(1);
}

const pool = new Pool({ connectionString: url });
const c = await pool.connect();

function hash(pw) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(pw, salt, 32).toString("hex")}`;
}

try {
  await c.query("drop schema if exists public cascade; create schema public;");
  await c.query(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
  await c.query(readFileSync(new URL("../db/seed.sql", import.meta.url), "utf8"));
  await c.query(readFileSync(new URL("../db/migrations.sql", import.meta.url), "utf8"));

  const users = [
    ["admin", "Administrator Sistem", "ADMIN"],
    ["manager", "Hendra Wijaya", "MANAGER"],
    ["purchasing", "Lina Marlina", "PURCHASING"],
    ["gudang", "Joko Susanto", "GUDANG"],
    ["ppic", "Sri Rahayu", "PPIC"],
    ["produksi", "Bambang Prasetyo", "PRODUKSI"],
    ["sales", "Maya Anggraini", "SALES"],
    ["keuangan", "Teguh Santoso", "KEUANGAN"],
    ["sales_sby", "Dian Puspita", "SALES", "WH-MKT-CB1"],
  ];
  for (const [u, n, r, loc] of users) {
    await c.query("insert into app_user (username, name, role, pass_hash, location_code) values ($1,$2,$3,$4,$5)", [u, n, r, hash("megah123"), loc ?? null]);
  }

  // ---------- Riwayat penjualan 4 minggu terakhir (agar dashboard & laporan berisi) ----------
  // Barang yang terjual dulunya stok awal, jadi ikut dihitung di jurnal saldo awal lalu keluar lewat goods issue.
  const jkt = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
  const todayStr = jkt(new Date());
  const dayStr = (back) => jkt(new Date(Date.parse(todayStr + "T05:00:00Z") - back * 864e5));
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const PRODUCTS = [
    // id, berat rata-rata, harga pokok rata-rata, harga/gram, ongkos, batu
    [8, 3.22, 3440000, 1200000, 300000, 75000], [8, 3.22, 3440000, 1200000, 300000, 75000],
    [9, 4.05, 4270000, 1200000, 250000, 0], [9, 4.05, 4270000, 1200000, 250000, 0],
    [10, 2.56, 3240000, 1200000, 350000, 800000],
    [11, 8.41, 290000, 25000, 75000, 0], [11, 8.41, 290000, 25000, 75000, 0], [11, 8.41, 290000, 25000, 75000, 0],
    [12, 9.1, 9600000, 1200000, 500000, 0],
  ];
  const LOCS = [["WH-MKT", "PUSAT"], ["WH-MKT", "PUSAT"], ["WH-MKT", "PUSAT"], ["WH-MKT-CB1", "CABANG-SBY"], ["WH-MKT-CB1", "CABANG-SBY"], ["WH-MKT-EVT", "EVENT"]];
  const seq = { SN: 14, SO: 0, DO: 0, INV: 0, RCV: 0, JV: 1 };
  const no = (p) => `${p}-${String(++seq[p]).padStart(p === "SN" ? 6 : 4, "0")}`;
  const sales = [];
  for (let back = 27; back >= 1; back--) {
    const orders = rnd() < 0.25 ? 0 : rnd() < 0.7 ? 1 : 2;
    for (let o = 0; o < orders; o++) {
      const reseller = rnd() < 0.22;
      const cust = reseller ? pick([2, 3]) : pick([1, 1, 1, 4]);
      const [loc, branch] = reseller ? ["WH-MKT", "PUSAT"] : pick(LOCS);
      const items = [];
      for (let i = 0, k = reseller ? 2 + Math.floor(rnd() * 2) : rnd() < 0.8 ? 1 : 2; i < k; i++) {
        const [mid, w, cost, ppg, ongkos, stone] = pick(PRODUCTS);
        const weight = Math.round((w + (rnd() - 0.5) * 0.12) * 100) / 100;
        const unitCost = Math.round((cost * weight) / w / 1000) * 1000;
        const sn = no("SN");
        const { rows } = await c.query(
          `insert into lot (code, material_id, location_code, qty, weight_gr, kadar, unit_cost, status, source_doc, received_at)
           select $1, $2, $3, 1, $4, kadar, $5, 'SOLD', 'SALDO-AWAL', $6::date - 3 from material where id=$2 returning id`,
          [sn, mid, loc, weight, unitCost, dayStr(back)]);
        items.push({ lot: rows[0].id, sn, mid, weight, ppg, ongkos, stone, cost: unitCost, amount: Math.round(weight * ppg + ongkos + stone) });
      }
      sales.push({ back, cust, reseller, loc, branch, items });
    }
  }

  // Jurnal saldo awal: persediaan dari stok awal, kas & bank, lawan modal.
  const { rows: inv } = await c.query(`
    select
      coalesce(sum(case when m.mtype in ('RM','SC') then (case when m.base_uom='gr' then l.weight_gr else l.qty end) * l.unit_cost end),0) as rm,
      coalesce(sum(case when m.mtype = 'FG' then l.qty * l.unit_cost end),0) as fg
    from lot l join material m on m.id = l.material_id`);
  const rm = Math.round(inv[0].rm), fg = Math.round(inv[0].fg);
  const kas = 250000000, bank = 1500000000;
  const { rows: j } = await c.query(
    "insert into journal (no, jdate, source, ref_doc, branch, memo, user_name, created_at) values ('JV-0001',$1,'OPENING','SALDO-AWAL','PUSAT','Saldo awal pembukaan sistem ERP','admin',$1::date) returning id",
    [dayStr(35)]);
  const lines = [["1101", kas, 0], ["1102", bank, 0], ["1301", rm, 0], ["1303", fg, 0], ["3101", 0, kas + bank + rm + fg]];
  for (const [a, d, k] of lines) {
    await c.query("insert into journal_line (journal_id, account_code, debit, credit) values ($1,$2,$3,$4)", [j[0].id, a, d, k]);
  }

  async function jv(date, ref, branch, memo, user, intCode, rows) {
    const { rows: h } = await c.query(
      `insert into journal (no, jdate, source, ref_doc, int_code, branch, memo, user_name, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id, no`,
      [no("JV"), date.slice(0, 10), intCode === "SD-FI" ? "SD" : "FI", ref, intCode, branch, memo, user, date]);
    for (const [a, d, k] of rows) {
      await c.query("insert into journal_line (journal_id, account_code, debit, credit) values ($1,$2,$3,$4)", [h[0].id, a, d, k]);
    }
    return h[0].no;
  }
  const at = (back, hh) => `${dayStr(back)}T${String(hh).padStart(2, "0")}:${String(Math.floor(rnd() * 60)).padStart(2, "0")}:00+07:00`;

  for (const s of sales) {
    const total = s.items.reduce((a, i) => a + i.amount, 0);
    const cost = s.items.reduce((a, i) => a + i.cost, 0);
    const term = s.reseller ? 30 : 0;
    // Reseller yang membeli 2 minggu terakhir belum melunasi, sebagian lagi lunas lewat transfer.
    const paid = !s.reseller || s.back > 14 || rnd() < 0.3;
    const soNo = no("SO"), doNo = no("DO"), invNo = no("INV");
    const tSo = at(s.back, 10), tDo = at(s.back, 13), tInv = at(s.back, 14);
    const { rows: so } = await c.query(
      `insert into sales_order (no, customer_id, location_code, so_type, status, order_date, total, created_by, created_at)
       values ($1,$2,$3,'READY',$4,$5,$6,'sales',$7) returning id`,
      [soNo, s.cust, s.loc, paid ? "PAID" : "INVOICED", dayStr(s.back), total, tSo]);
    for (const i of s.items) {
      await c.query(
        `insert into so_line (so_id, material_id, lot_id, qty, weight_gr, price_per_gram, ongkos, stone_amt, amount, cost, delivered)
         values ($1,$2,$3,1,$4,$5,$6,$7,$8,$9,true)`,
        [so[0].id, i.mid, i.lot, i.weight, i.ppg, i.ongkos, i.stone, i.amount, i.cost]);
      await c.query(
        `insert into stock_move (mtype, material_id, lot_id, from_loc, qty, weight_gr, value, ref_doc, user_name, created_at)
         values ('GI_SALE',$1,$2,$3,1,$4,$5,$6,'sales',$7)`,
        [i.mid, i.lot, s.loc, i.weight, i.cost, doNo, tDo]);
    }
    await c.query("insert into delivery (no, so_id, user_name, created_at) values ($1,$2,'sales',$3)", [doNo, so[0].id, tDo]);
    const jvHpp = await jv(tDo, doNo, s.branch, `Goods issue ${soNo}`, "sales", "SD-FI", [["5101", cost, 0], ["1303", 0, cost]]);
    await c.query(
      `insert into invoice (no, so_id, customer_id, branch, amount, paid, due_date, status, created_at)
       values ($1,$2,$3,$4,$5,$6,$7::date + $8::int,$9,$10) returning id`,
      [invNo, so[0].id, s.cust, s.branch, total, paid ? total : 0, dayStr(s.back), term, paid ? "PAID" : "OPEN", tInv]);
    const jvInv = await jv(tInv, invNo, s.branch, `Faktur ${soNo}`, "sales", "SD-FI", [["1201", total, 0], ["4101", 0, total]]);
    const logs = [
      ["INT-02", "MM → SD", soNo, { so: soNo, serial: s.items.map((i) => i.sn), lokasi: s.loc }, tSo],
      ["INT-04", "SD → MM", doNo, { so: soNo, delivery: doNo, serial: s.items.map((i) => i.sn), tipe: "penjualan" }, tDo],
      ["SD-FI", "SD → FI", doNo, { delivery: doNo, hpp: cost, journal: jvHpp }, tDo],
      ["SD-FI", "SD → FI", invNo, { invoice: invNo, so: soNo, amount: total, journal: jvInv }, tInv],
    ];
    for (const [code, dir, ref, payload, t] of logs) {
      await c.query("insert into int_log (code, direction, ref_doc, payload, user_name, created_at) values ($1,$2,$3,$4,'sales',$5)", [code, dir, ref, JSON.stringify(payload), t]);
    }
    if (paid) {
      const back = s.reseller ? Math.max(1, s.back - 12) : s.back;
      const tPay = at(back, s.reseller ? 11 : 14);
      const method = s.reseller ? "TRANSFER" : pick(["TUNAI", "TUNAI", "KARTU", "TRANSFER"]);
      const rcv = no("RCV");
      const { rows: invRow } = await c.query("select id from invoice where no=$1", [invNo]);
      const { rows: pay } = await c.query("insert into payment (no, invoice_id, customer_id, amount, method, branch, user_name, created_at) values ($1,$2,$3,$4,$5,$6,'keuangan',$7) returning id",
        [rcv, invRow[0].id, s.cust, total, method, s.branch, tPay]);
      await c.query("insert into payment_alloc (payment_id, invoice_id, amount) values ($1,$2,$3)", [pay[0].id, invRow[0].id, total]);
      await jv(tPay, rcv, s.branch, `Pembayaran ${invNo} (${method.toLowerCase()})`, "keuangan", null,
        [[method === "TUNAI" ? "1101" : "1102", total, 0], ["1201", 0, total]]);
    }
  }
  for (const [p, last] of Object.entries(seq)) {
    await c.query("insert into doc_seq (prefix, last) values ($1,$2) on conflict (prefix) do update set last=excluded.last", [p, last]);
  }

  // Satu PR menunggu approval dan satu PO yang sudah lewat jatuh tempo, agar alur pengadaan bisa langsung dicoba.
  await c.query(`insert into material_request (no, material_id, qty, source, status, need_date, created_by, note, created_at)
                 values ('MR-0001', 5, 50, 'ROP', 'PR', '2026-12-20', 'gudang', 'Stok di bawah reorder point', '2026-12-05')`);
  await c.query(`insert into purchase_req (no, mr_id, material_id, qty, need_date, status, requested_by, created_at)
                 values ('PR-0001', 1, 5, 50, '2026-12-20', 'PENDING', 'purchasing', '2026-12-05')`);
  await c.query(`insert into purchase_req (no, material_id, qty, need_date, status, requested_by, approved_by, approved_at, created_at)
                 values ('PR-0002', 2, 100, '2026-12-10', 'PO', 'purchasing', 'manager', '2026-12-02', '2026-12-02')`);
  await c.query(`insert into purchase_order (no, pr_id, vendor_id, material_id, qty, price, due_date, status, created_by, created_at)
                 values ('PO-0001', 2, 1, 2, 100, 1300000, '2026-12-08', 'OPEN', 'purchasing', '2026-12-03')`);
  await c.query("insert into doc_seq (prefix, last) values ('MR',1),('PR',2),('PO',1)");

  console.log(`Selesai. Persediaan bahan Rp${rm.toLocaleString("id-ID")}, barang jadi Rp${fg.toLocaleString("id-ID")}.`);
} finally {
  c.release();
  await pool.end();
}
