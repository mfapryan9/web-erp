// Menjalankan db/migrations.sql ke database di DATABASE_URL. Hanya menambah, tidak menghapus data.
// Jalankan: npm run db:migrate            (database di DATABASE_URL, biasanya development)
//          npm run db:migrate -- --prod  (database web online di PROD_DATABASE_URL)
import { Pool } from "@neondatabase/serverless";
import { readFileSync } from "node:fs";
import { randomBytes, scryptSync } from "node:crypto";

const prod = process.argv.includes("--prod");
const url = prod ? process.env.PROD_DATABASE_URL : process.env.DATABASE_URL;
if (!url) throw new Error(`${prod ? "PROD_DATABASE_URL" : "DATABASE_URL"} belum di-set di .env.local`);
const pool = new Pool({ connectionString: url });
try {
  await pool.query(readFileSync(new URL("../db/migrations.sql", import.meta.url), "utf8"));
  // FR-31: akun demo sales yang terikat ke Cabang Surabaya.
  const salt = randomBytes(16).toString("hex");
  await pool.query(
    `insert into app_user (username, name, role, pass_hash, location_code) values ('sales_sby','Dian Puspita','SALES',$1,'WH-MKT-CB1')
     on conflict (username) do nothing`,
    [`${salt}:${scryptSync("megah123", salt, 32).toString("hex")}`],
  );
  console.log(`Migrasi selesai di ${new URL(url).hostname}`);
} finally {
  await pool.end();
}
