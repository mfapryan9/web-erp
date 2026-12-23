import "server-only";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { headers } from "next/headers";
import { getSession, UserError } from "./auth";
import { q } from "./db";

export type ActionState = { ok?: string; error?: string; at?: number };

/** Membungkus server action: pesan sukses/gagal dikembalikan ke form, data halaman disegarkan. */
export async function act(fn: () => Promise<string | void>): Promise<ActionState> {
  try {
    const msg = await fn();
    await audit(msg || "Tersimpan.");
    revalidatePath("/", "layout");
    return { ok: msg || "Tersimpan.", at: Date.now() };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof UserError) return { error: e.message, at: Date.now() };
    console.error(e);
    const msg = e instanceof Error ? e.message : "";
    if (!msg || /fetch failed|connect|ECONNRESET|timeout|websocket/i.test(msg)) {
      return { error: "Koneksi ke database terputus. Data belum tersimpan; silakan coba lagi.", at: Date.now() };
    }
    return { error: `Gagal diproses: ${msg}`, at: Date.now() };
  }
}

/** FR-32: audit trail. Setiap transaksi yang berhasil dicatat beserta pelaku, peran, dan halaman asalnya. */
export async function audit(message: string) {
  try {
    const s = await getSession();
    const ref = (await headers()).get("referer");
    const path = ref ? new URL(ref).pathname + new URL(ref).search : null;
    await q("insert into audit_log (user_name, role, path, message) values ($1,$2,$3,$4)", [s?.username ?? null, s?.role ?? null, path, message]);
  } catch (e) {
    // Gagal mencatat audit tidak boleh membatalkan transaksi yang sudah tersimpan.
    console.error("audit_log", e);
  }
}
