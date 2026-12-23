import "server-only";
import { one } from "./db";

export type Task = { label: string; count: number; href: string; roles: string[] };

/** Antrean pekerjaan per peran. Dipakai dashboard dan lonceng notifikasi di header. */
export async function tasksFor(role: string | undefined): Promise<Task[]> {
  const T =
    (await one<Record<string, number>>(
      `select
        (select count(*) from purchase_req where status='PENDING')::int pr_pending,
        (select count(*) from purchase_req where status='APPROVED')::int pr_approved,
        (select count(*) from material_request where status='OPEN')::int mr_open,
        (select count(*) from purchase_order where status in ('OPEN','PARTIAL'))::int po_open,
        (select count(*) from purchase_order where status in ('OPEN','PARTIAL')
           and due_date < (now() at time zone 'Asia/Jakarta')::date)::int po_late,
        (select count(*) from purchase_order where status in ('OPEN','PARTIAL')
           and due_date between (now() at time zone 'Asia/Jakarta')::date and (now() at time zone 'Asia/Jakarta')::date + 3)::int po_soon,
        (select count(*) from transfer_req where status='REQUESTED')::int tr_open,
        (select count(*) from stock_count where status='PENDING')::int pi_pending,
        (select count(*) from spk where status='PLANNED')::int spk_planned,
        (select count(*) from spk where status in ('RELEASED','IN_PROGRESS'))::int spk_running,
        (select count(*) from spk where status='QC')::int spk_qc,
        (select count(*) from demand where status='OPEN')::int demand_open,
        (select count(*) from sales_order where status='DRAFT')::int so_draft,
        (select count(*) from sales_order where status='CONFIRMED')::int so_confirmed,
        (select count(*) from sales_order where status='DELIVERED')::int so_delivered,
        (select count(*) from invoice where status='OPEN')::int inv_open,
        (select count(*) from goods_receipt where qc='PASS' and not invoiced)::int gr_uninvoiced,
        (select count(*) from vendor_invoice where status='POSTED')::int vi_open`,
    )) ?? {};
  const all: Task[] = [
    { label: "PR menunggu approval", count: T.pr_pending, href: "/mm/pr", roles: ["MANAGER"] },
    { label: "Selisih opname menunggu approval", count: T.pi_pending, href: "/mm/opname", roles: ["MANAGER"] },
    { label: "PR disetujui, PO belum terbit", count: T.pr_approved, href: "/mm/pr", roles: ["PURCHASING"] },
    { label: "Material request belum diproses", count: T.mr_open, href: "/mm/mr", roles: ["PURCHASING", "GUDANG", "PPIC"] },
    { label: "PO terlambat dari vendor", count: T.po_late, href: "/mm/po", roles: ["PURCHASING", "MANAGER", "GUDANG"] },
    { label: "PO jatuh tempo ≤ 3 hari", count: T.po_soon, href: "/mm/po", roles: ["PURCHASING", "GUDANG"] },
    { label: "PO menunggu goods receipt", count: T.po_open, href: "/mm/gr", roles: ["GUDANG"] },
    { label: "Permintaan transfer dari SD", count: T.tr_open, href: "/mm/transfer", roles: ["GUDANG"] },
    { label: "Demand SO belum diproses MRP", count: T.demand_open, href: "/pp/mps", roles: ["PPIC"] },
    { label: "SPK planned siap dirilis", count: T.spk_planned, href: "/pp/spk?s=PLANNED", roles: ["PPIC", "GUDANG"] },
    { label: "SPK sedang dikerjakan", count: T.spk_running, href: "/pp/spk", roles: ["PRODUKSI"] },
    { label: "SPK menunggu QC", count: T.spk_qc, href: "/pp/spk?s=QC", roles: ["PRODUKSI", "PPIC"] },
    { label: "Sales order draft", count: T.so_draft, href: "/sd/so", roles: ["SALES"] },
    { label: "SO dikonfirmasi, belum dikirim", count: T.so_confirmed, href: "/sd/so", roles: ["SALES", "GUDANG"] },
    { label: "SO terkirim, belum difakturkan", count: T.so_delivered, href: "/sd/so", roles: ["SALES", "KEUANGAN"] },
    { label: "Faktur belum lunas", count: T.inv_open, href: "/fi/ar", roles: ["KEUANGAN"] },
    { label: "GR belum ditagih vendor", count: T.gr_uninvoiced, href: "/fi/ap", roles: ["KEUANGAN"] },
    { label: "Tagihan vendor belum dibayar", count: T.vi_open, href: "/fi/ap", roles: ["KEUANGAN"] },
  ];
  return all.filter((x) => x.count > 0 && (role === "ADMIN" || x.roles.includes(role ?? "")));
}
