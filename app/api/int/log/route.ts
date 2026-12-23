import { connection } from "next/server";
import { q } from "@/lib/db";

// FR-33: log pertukaran data INT-01 s.d. INT-08 (dan SD-FI) dalam format JSON.
// Contoh: /api/int/log?code=INT-06&limit=20
export async function GET(req: Request) {
  await connection();
  const sp = new URL(req.url).searchParams;
  const code = sp.get("code") ?? "";
  const limit = Math.min(200, Math.max(1, Number(sp.get("limit") ?? 50) || 50));
  const rows = await q<{ code: string; direction: string; ref_doc: string; payload: unknown; user_name: string | null; created_at: string }>(
    `select code, direction, ref_doc, payload, user_name, created_at from int_log
     where ($1 = '' or code = $1) order by id desc limit $2`,
    [code, limit],
  );
  return Response.json({ interface: code || "semua", count: rows.length, data: rows });
}
