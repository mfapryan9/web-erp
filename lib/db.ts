import "server-only";
import { neon, Pool } from "@neondatabase/serverless";

type Row = Record<string, unknown>;

const url = process.env.DATABASE_URL!;
const http = neon(url);

/** Query baca sederhana lewat HTTP (tanpa koneksi persisten). */
export async function q<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await http.query(text, params)) as T[];
}

export async function one<T = Row>(text: string, params: unknown[] = []): Promise<T | undefined> {
  return (await q<T>(text, params))[0];
}

export type Tx = {
  q: <T = Row>(text: string, params?: unknown[]) => Promise<T[]>;
  one: <T = Row>(text: string, params?: unknown[]) => Promise<T | undefined>;
};

/** Transaksi database: semua langkah berhasil, atau semuanya dibatalkan. */
export async function tx<T>(fn: (t: Tx) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  const t: Tx = {
    q: async (text, params = []) => (await client.query(text, params)).rows,
    one: async (text, params = []) => (await client.query(text, params)).rows[0],
  };
  try {
    await client.query("begin");
    const result = await fn(t);
    await client.query("commit");
    return result;
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}
