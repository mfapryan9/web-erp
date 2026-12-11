import { connection } from "next/server";
import { q } from "@/lib/db";

// INT-02 (MM → SD): ketersediaan stok FG per lokasi dan serial number.
// Contoh: /api/int/stok-fg?lokasi=WH-MKT&material=FG-CIN-AU750-0001
export async function GET(req: Request) {
  await connection();
  const sp = new URL(req.url).searchParams;
  const rows = await q<{ serial: string; material: string; nama: string; lokasi: string; berat_gr: number; kadar: number | null }>(
    `select l.code serial, m.code material, m.name nama, l.location_code lokasi, l.weight_gr berat_gr, l.kadar
     from lot l join material m on m.id=l.material_id
     where m.mtype='FG' and l.status='AVAILABLE'
       and ($1 = '' or l.location_code = $1) and ($2 = '' or m.code = $2)
     order by l.location_code, m.code, l.code`,
    [sp.get("lokasi") ?? "", sp.get("material") ?? ""],
  );
  return Response.json({ interface: "INT-02", direction: "MM → SD", generated_at: new Date().toISOString(), count: rows.length, data: rows });
}
