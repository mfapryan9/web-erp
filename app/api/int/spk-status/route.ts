import { connection } from "next/server";
import { q } from "@/lib/db";

// INT-03 (PP → SD): status dan estimasi selesai SPK, termasuk SPK untuk pesanan pelanggan.
// Contoh: /api/int/spk-status?so=SO-0001
export async function GET(req: Request) {
  await connection();
  const so = new URL(req.url).searchParams.get("so") ?? "";
  const rows = await q<{ spk: string; sales_order: string | null; produk: string; qty: number; status: string; estimasi_selesai: string; operasi_selesai: number; operasi_total: number }>(
    `select s.no spk, so.no sales_order, m.code produk, s.qty, s.status, to_char(s.due_date,'YYYY-MM-DD') estimasi_selesai,
       (select count(*) from spk_op o where o.spk_id=s.id and o.status='DONE')::int operasi_selesai,
       (select count(*) from spk_op o where o.spk_id=s.id)::int operasi_total
     from spk s join material m on m.id=s.material_id left join sales_order so on so.id=s.so_id
     where ($1 = '' or so.no = $1) order by s.id desc limit 200`,
    [so],
  );
  return Response.json({ interface: "INT-03", direction: "PP → SD", generated_at: new Date().toISOString(), count: rows.length, data: rows });
}
