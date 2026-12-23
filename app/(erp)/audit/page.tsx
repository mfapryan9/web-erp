import type { Metadata } from "next";
import Link from "next/link";
import { q } from "@/lib/db";
import { datetime } from "@/lib/fmt";
import { ROLE_LABEL } from "@/lib/auth";
import { Card, Empty, PageHeader, Tabs } from "@/components/ui";

export const metadata: Metadata = { title: "Audit trail" };

/** FR-32: jejak setiap transaksi yang berhasil (siapa, peran, halaman, apa, kapan). */
export default async function AuditPage({ searchParams }: PageProps<"/audit">) {
  const sp = await searchParams;
  const user = typeof sp.u === "string" ? sp.u : "";
  const [rows, users] = await Promise.all([
    q<{ id: number; user_name: string | null; role: string | null; path: string | null; message: string; created_at: string }>(
      "select * from audit_log where ($1='' or user_name=$1) order by id desc limit 300", [user]),
    q<{ user_name: string; c: number }>("select user_name, count(*)::int c from audit_log where user_name is not null group by user_name order by user_name"),
  ]);

  return (
    <>
      <PageHeader
        title="Audit trail"
        desc="Setiap transaksi yang berhasil disimpan tercatat di sini beserta pelaku, peran, halaman asal, dan waktunya. Dokumen dan jurnal juga menyimpan nama pembuat dan penyetujunya. Basis data Neon menyediakan pemulihan data (point-in-time restore) sebagai backup."
      />
      <Tabs
        className="mb-4"
        items={[
          { href: "/audit", label: "Semua pengguna", on: !user, count: users.reduce((a, u) => a + u.c, 0) },
          ...users.map((u) => ({ href: `/audit?u=${u.user_name}`, label: u.user_name, on: user === u.user_name, count: u.c })),
        ]}
      />
      <Card title="Catatan transaksi" aside="300 terakhir" flush>
        {rows.length === 0 ? (
          <Empty>Belum ada transaksi tercatat.</Empty>
        ) : (
          <table className="tbl">
            <thead><tr><th>Waktu</th><th>Pengguna</th><th>Halaman</th><th>Yang terjadi</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="text-[12px] whitespace-nowrap text-muted">{datetime(r.created_at)}</td>
                  <td><span className="code">{r.user_name ?? "–"}</span><div className="text-[11.5px] text-muted">{r.role ? ROLE_LABEL[r.role] ?? r.role : ""}</div></td>
                  <td>{r.path ? <Link href={r.path} className="code link text-[11.5px]">{r.path}</Link> : "–"}</td>
                  <td className="text-[13px]">{r.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
