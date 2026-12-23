// Menjalankan db/migrations.sql ke database di DATABASE_URL. Hanya menambah, tidak menghapus data.
// Jalankan: npm run db:migrate            (database di DATABASE_URL, biasanya development)
//          npm run db:migrate -- --prod  (database web online di PROD_DATABASE_URL)
import { Pool } from "@neondatabase/serverless";
import { readFileSync } from "node:fs";

const prod = process.argv.includes("--prod");
const url = prod ? process.env.PROD_DATABASE_URL : process.env.DATABASE_URL;
if (!url) throw new Error(`${prod ? "PROD_DATABASE_URL" : "DATABASE_URL"} belum di-set di .env.local`);
const pool = new Pool({ connectionString: url });
try {
  await pool.query(readFileSync(new URL("../db/migrations.sql", import.meta.url), "utf8"));
  console.log(`Migrasi selesai di ${new URL(url).hostname}`);
} finally {
  await pool.end();
}
