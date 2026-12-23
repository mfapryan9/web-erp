import type { Metadata } from "next";
import Link from "next/link";
import { q } from "@/lib/db";
import { date } from "@/lib/fmt";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { SearchBox } from "@/components/topbar";

export const metadata: Metadata = { title: "Pencarian" };

type Hit = { kind: string; no: string; title: string; sub: string | null; status: string | null; href: string; at: string | null };

const KIND: Record<string, string> = {
  SO: "Sales order", PO: "Purchase order", PR: "Purchase requisition", MR: "Material request", SPK: "SPK",
  LOT: "Lot / serial", MAT: "Material", CUS: "Pelanggan", VEN: "Vendor", INV: "Faktur",
};

export default async function CariPage({ searchParams }: PageProps<"/cari">) {
  const sp = await searchParams;
  const term = typeof sp.q === "string" ? sp.q.trim() : "";
  const like = `%${term}%`;

  const hits = term.length < 2 ? [] : await q<Hit>(
    `select * from (
       select 'SO' kind, so.no, c.name title, l.name sub, so.status, '/sd/so/'||so.id href, so.order_date::text at
         from sales_order so join customer c on c.id=so.customer_id join location l on l.code=so.location_code
         where so.no ilike $1 or c.name ilike $1
       union all
       select 'INV', i.no, c.name, 'Rp'||to_char(i.amount,'FM999G999G999G999'), i.status, '/sd/so/'||i.so_id, i.created_at::date::text
         from invoice i join customer c on c.id=i.customer_id where i.no ilike $1
       union all
       select 'PO', po.no, v.name, m.code, po.status, '/mm/po', po.created_at::date::text
         from purchase_order po join vendor v on v.id=po.vendor_id join material m on m.id=po.material_id where po.no ilike $1 or v.name ilike $1
       union all
       select 'PR', pr.no, m.name, m.code, pr.status, '/mm/pr', pr.created_at::date::text
         from purchase_req pr join material m on m.id=pr.material_id where pr.no ilike $1
       union all
       select 'MR', mr.no, m.name, m.code, mr.status, '/mm/mr', mr.created_at::date::text
         from material_request mr join material m on m.id=mr.material_id where mr.no ilike $1
       union all
       select 'SPK', s.no, m.name, m.code, s.status, '/pp/spk/'||s.id, s.due_date::text
         from spk s join material m on m.id=s.material_id where s.no ilike $1
       union all
       select 'LOT', l.code, m.name, l.location_code, l.status,
              case when l.code like 'SN-%' then '/sd/telusur?sn='||l.code else '/mm/stok?q='||l.code end, l.received_at::date::text
         from lot l join material m on m.id=l.material_id where l.code ilike $1
       union all
       select 'MAT', m.code, m.name, m.mtype, null, '/master/material', null from material m where m.code ilike $1 or m.name ilike $1
       union all
       select 'CUS', c.code, c.name, c.type, null, '/master/customer', null from customer c where c.code ilike $1 or c.name ilike $1
       union all
       select 'VEN', v.code, v.name, v.contact, null, '/master/vendor', null from vendor v where v.code ilike $1 or v.name ilike $1
     ) x order by (upper(no) = upper($2)) desc, kind, no limit 60`,
    [like, term],
  );

  // Kode yang cocok persis (mis. hasil scan barcode) langsung ditampilkan paling atas.
  const groups = Object.keys(KIND).filter((k) => hits.some((h) => h.kind === k));

  return (
    <>
      <PageHeader title="Pencarian dokumen" desc="Cari berdasarkan nomor dokumen, nomor lot/serial hasil scan, kode atau nama material, pelanggan, dan vendor." />
      <SearchBox className="mb-6 max-w-[640px] lg:hidden" />
      {term.length < 2 ? (
        <Card><Empty>Ketik minimal 2 karakter di kolom pencarian, misalnya <span className="code">SN-000001</span>, <span className="code">PO-0001</span>, atau <span className="code">cincin</span>.</Empty></Card>
      ) : hits.length === 0 ? (
        <Card><Empty>Tidak ada hasil untuk <b>“{term}”</b>.</Empty></Card>
      ) : (
        <div className="space-y-4">
          <p className="text-[13px] text-muted">{hits.length} hasil untuk <b className="text-ink">“{term}”</b></p>
          {groups.map((g) => (
            <Card key={g} title={KIND[g]} aside={`${hits.filter((h) => h.kind === g).length} hasil`} flush>
              <ul className="divide-y divide-divider">
                {hits.filter((h) => h.kind === g).map((h) => (
                  <li key={h.kind + h.no}>
                    <Link href={h.href} className="flex items-center justify-between gap-4 px-6 py-3 hover:bg-paper">
                      <div className="min-w-0">
                        <span className="code font-medium">{h.no}</span> <span className="text-[14px]">{h.title}</span>
                        {h.sub && <div className="truncate text-[12px] text-muted">{h.sub}</div>}
                      </div>
                      <div className="flex shrink-0 items-center gap-3 text-[12px] text-muted">
                        {h.at && date(h.at)}
                        {h.status && <Badge s={h.status} />}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

