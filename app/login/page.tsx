import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk" };

const DEMO = [
  ["admin", "Semua modul"],
  ["manager", "Approval PR & opname"],
  ["purchasing", "PR, PO"],
  ["gudang", "GR, stok, transfer"],
  ["ppic", "BOM, MPS, MRP, SPK"],
  ["produksi", "Konfirmasi operasi, QC"],
  ["sales", "Sales order, retur"],
  ["keuangan", "AR, AP, jurnal"],
];

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_440px]">
      <div className="hidden flex-col gap-10 border-r border-line bg-panel px-12 py-10 lg:flex">
        <div>
          <div className="text-[13px] font-semibold tracking-wide text-muted uppercase">PT Megah Abadi</div>
          <h1 className="mt-6 max-w-xl text-[30px] leading-tight font-semibold tracking-tight">
            Satu basis data untuk material, produksi, penjualan, dan keuangan.
          </h1>
          <p className="mt-4 max-w-xl text-[14px] leading-relaxed text-muted">
            Prototype fase Realization dari Business Blueprint ERP. Modul Material Management dan Production Planning
            dirancang kelompok JAPUNDA, modul Sales &amp; Distribution dan Financial Accounting dirancang kelompok ChokDee.
            Pertukaran data antarmodul mengikuti antarmuka INT-01 sampai INT-08.
          </p>
        </div>
        <dl className="grid max-w-xl grid-cols-4 gap-px overflow-hidden rounded-md border border-line bg-line text-[12px]">
          {[["MM", "Material Management"], ["PP", "Production Planning"], ["SD", "Sales & Distribution"], ["FI", "Financial Accounting"]].map(([k, v]) => (
            <div key={k} className="bg-panel px-3 py-3">
              <dt className="font-mono text-[13px] font-semibold">{k}</dt>
              <dd className="mt-0.5 text-muted">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-auto text-[12px] text-faint">Kelas TI-47-11 · Teknik Industri · Dosen: Fahmy Habib Hasanudin, S.T., M.T.</p>
      </div>

      <div className="flex flex-col justify-center px-8 py-10">
        <div className="mx-auto w-full max-w-sm">
          <h2 className="text-[18px] font-semibold">Masuk ke ERP</h2>
          <p className="mt-1 mb-6 text-[13px] text-muted">Gunakan akun sesuai peran Anda.</p>
          <Suspense>
            {searchParams.then((sp) => (
              <LoginForm next={typeof sp.next === "string" ? sp.next : "/"} />
            ))}
          </Suspense>

          <div className="mt-8 rounded-md border border-line bg-panel">
            <div className="border-b border-line px-3 py-2 text-[12px] font-medium">
              Akun demo <span className="text-muted">· password semua akun: </span>
              <span className="font-mono">megah123</span>
            </div>
            <table className="w-full text-[12px]">
              <tbody>
                {DEMO.map(([u, d]) => (
                  <tr key={u} className="border-b border-line last:border-0">
                    <td className="px-3 py-1.5 font-mono">{u}</td>
                    <td className="px-3 py-1.5 text-muted">{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
