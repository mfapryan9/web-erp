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
      <div className="hidden flex-col gap-10 bg-forest px-12 py-10 text-white lg:flex">
        <div>
          <div className="flex items-center gap-3 text-[18px] font-medium"><span className="grid size-6 place-items-center rounded-md bg-lime text-[12px] font-bold text-forest" aria-hidden>M</span>PT Megah Abadi</div>
          <h1 className="mt-12 max-w-xl text-[40px] leading-[48px] font-medium tracking-[-0.02em]">
            Satu basis data untuk material, produksi, penjualan, dan keuangan.
          </h1>
          <p className="mt-4 max-w-xl text-[15px] leading-[22px] text-on-dark-muted">
            Prototype fase Realization dari Business Blueprint ERP. Modul Material Management dan Production Planning
            dirancang kelompok JAPUNDA, modul Sales &amp; Distribution dan Financial Accounting dirancang kelompok ChokDee.
            Pertukaran data antarmodul mengikuti antarmuka INT-01 sampai INT-08.
          </p>
        </div>
        <dl className="grid max-w-xl grid-cols-4 gap-px overflow-hidden rounded-[20px] bg-white/12 text-[13px]">
          {[["MM", "Material Management"], ["PP", "Production Planning"], ["SD", "Sales & Distribution"], ["FI", "Financial Accounting"]].map(([k, v]) => (
            <div key={k} className="bg-forest-2 px-4 py-4">
              <dt className="font-mono text-[14px] font-semibold text-lime">{k}</dt>
              <dd className="mt-1 text-on-dark-muted">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-auto text-[13px] text-on-dark-muted">Kelas TI-47-11 · Teknik Industri · Dosen: Fahmy Habib Hasanudin, S.T., M.T.</p>
      </div>

      <div className="flex flex-col justify-center px-4 py-10 sm:px-8">
        <div className="mx-auto w-full max-w-sm">
          <h1 className="text-[24px] leading-8 font-medium">Masuk ke ERP</h1>
          <p className="mt-1 mb-6 text-[13px] text-muted">Gunakan akun sesuai peran Anda.</p>
          <Suspense>
            {searchParams.then((sp) => (
              <LoginForm next={typeof sp.next === "string" ? sp.next : "/"} />
            ))}
          </Suspense>

          <div className="mt-8 overflow-hidden rounded-[20px] border border-line bg-panel">
            <div className="border-b border-divider bg-paper px-4 py-3 text-[13px] font-medium">
              Akun demo <span className="text-muted">· password semua akun: </span>
              <span className="font-mono">megah123</span>
            </div>
            <table className="w-full text-[13px]">
              <tbody>
                {DEMO.map(([u, d]) => (
                  <tr key={u} className="border-b border-divider last:border-0">
                    <td className="px-4 py-2 font-mono">{u}</td>
                    <td className="px-4 py-2 text-muted">{d}</td>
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
