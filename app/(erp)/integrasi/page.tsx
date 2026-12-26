import type { Metadata } from "next";
import Link from "next/link";
import { q } from "@/lib/db";
import { datetime } from "@/lib/fmt";
import { INT_DESC, INT_DIR } from "@/lib/erp";
import { Card, Empty, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Log integrasi" };

export default async function IntegrasiPage({ searchParams }: PageProps<"/integrasi">) {
  const sp = await searchParams;
  const code = typeof sp.code === "string" ? sp.code : "";
  const [rows, counts] = await Promise.all([
    q<{ id: number; code: string; direction: string; ref_doc: string; payload: unknown; user_name: string | null; created_at: string }>(
      "select * from int_log where ($1='' or code=$1) order by id desc limit 150", [code]),
    q<{ code: string; c: number; last: string }>("select code, count(*)::int c, max(created_at) last from int_log group by code"),
  ]);

  return (
    <>
      <PageHeader
        title="Log integrasi antarmodul"
        desc="Setiap transaksi pemicu mencatat kode antarmuka, arah, dan data yang dipertukarkan. Keempat modul (SD, FI, MM, PP) berbagi satu basis data; INT-02, INT-03, dan log integrasi juga tersedia sebagai REST API JSON."
      >
        <a href="/api/int/stok-fg" className="btn" target="_blank">GET /api/int/stok-fg</a>
        <a href="/api/int/spk-status" className="btn" target="_blank">GET /api/int/spk-status</a>
      </PageHeader>

      <div className="mb-4 grid grid-cols-1 gap-px overflow-hidden rounded-[14px] border border-line bg-line md:grid-cols-3">
        {Object.keys(INT_DIR).map((k) => {
          const c = counts.find((x) => x.code === k);
          return (
            <Link key={k} href={code === k ? "/integrasi" : `/integrasi?code=${k}`} className={`px-4 py-3 ${code === k ? "bg-gold-soft" : "bg-panel hover:bg-paper"}`}>
              <div className="flex items-baseline justify-between">
                <span className="code font-semibold">{k}</span>
                <span className="text-[12px] text-muted">{INT_DIR[k]}</span>
              </div>
              <div className="mt-0.5 text-[13px]">{INT_DESC[k]}</div>
              <div className="mt-1 text-[12px] text-muted">{c ? `${c.c} pesan · terakhir ${datetime(c.last)}` : "belum ada"}</div>
            </Link>
          );
        })}
      </div>

      <Card title={code ? `Pesan ${code}` : "Semua pesan"} flush>
        {rows.length === 0 ? (
          <Empty>Belum ada pesan.</Empty>
        ) : (
          <table className="tbl">
            <thead><tr><th>Waktu</th><th>Kode</th><th>Dokumen</th><th>Payload JSON</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="text-[12px] whitespace-nowrap text-muted">{datetime(r.created_at)}<div>{r.user_name}</div></td>
                  <td><span className="code font-medium">{r.code}</span><div className="text-[12px] text-muted">{r.direction}</div></td>
                  <td className="code">{r.ref_doc}</td>
                  <td><pre className="max-w-[640px] overflow-x-auto font-mono text-[12px] whitespace-pre-wrap text-muted">{JSON.stringify(r.payload)}</pre></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
