// Membuat ulang skema dan mengisi data awal di Neon.
// Jalankan: npm run db:setup   (membaca DATABASE_URL dari .env.local)
// PERINGATAN: seluruh tabel di schema public dihapus terlebih dahulu.
import { Pool } from "@neondatabase/serverless";
import { readFileSync } from "node:fs";
import { scryptSync, randomBytes } from "node:crypto";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL belum di-set");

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

  const users = [
    ["admin", "Administrator Sistem", "ADMIN"],
    ["manager", "Hendra Wijaya", "MANAGER"],
    ["purchasing", "Lina Marlina", "PURCHASING"],
    ["gudang", "Joko Susanto", "GUDANG"],
    ["ppic", "Sri Rahayu", "PPIC"],
    ["produksi", "Bambang Prasetyo", "PRODUKSI"],
    ["sales", "Maya Anggraini", "SALES"],
    ["keuangan", "Teguh Santoso", "KEUANGAN"],
  ];
  for (const [u, n, r] of users) {
    await c.query("insert into app_user (username, name, role, pass_hash) values ($1,$2,$3,$4)", [u, n, r, hash("megah123")]);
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
    "insert into journal (no, jdate, source, ref_doc, branch, memo, user_name) values ('JV-0001','2026-12-01','OPENING','SALDO-AWAL','PUSAT','Saldo awal pembukaan sistem ERP','admin') returning id");
  const lines = [["1101", kas, 0], ["1102", bank, 0], ["1301", rm, 0], ["1303", fg, 0], ["3101", 0, kas + bank + rm + fg]];
  for (const [a, d, k] of lines) {
    await c.query("insert into journal_line (journal_id, account_code, debit, credit) values ($1,$2,$3,$4)", [j[0].id, a, d, k]);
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
  await c.query("insert into doc_seq (prefix, last) values ('JV',1),('MR',1),('PR',2),('PO',1)");

  console.log(`Selesai. Persediaan bahan Rp${rm.toLocaleString("id-ID")}, barang jadi Rp${fg.toLocaleString("id-ID")}.`);
} finally {
  c.release();
  await pool.end();
}
