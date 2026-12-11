import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, verifySession, type Session } from "./session";

export const ROLE_LABEL: Record<string, string> = {
  ADMIN: "Administrator",
  MANAGER: "Manager",
  PURCHASING: "Purchasing",
  GUDANG: "Gudang",
  PPIC: "PPIC",
  PRODUKSI: "Produksi",
  SALES: "Sales / Marketing",
  KEUANGAN: "Keuangan",
};

export async function getSession(): Promise<Session | null> {
  return verifySession((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}

/** Dipakai di server action. ADMIN selalu lolos. Melempar error yang ditampilkan ke pengguna. */
export async function requireRole(...roles: string[]): Promise<Session> {
  const s = await getSession();
  if (!s) throw new UserError("Sesi berakhir. Silakan masuk lagi.");
  if (s.role !== "ADMIN" && roles.length && !roles.includes(s.role)) {
    throw new UserError(`Transaksi ini hanya untuk peran: ${roles.map((r) => ROLE_LABEL[r] ?? r).join(", ")}.`);
  }
  return s;
}

export class UserError extends Error {}
