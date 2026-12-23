import "server-only";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { UserError } from "./auth";

export type ActionState = { ok?: string; error?: string; at?: number };

/** Membungkus server action: pesan sukses/gagal dikembalikan ke form, data halaman disegarkan. */
export async function act(fn: () => Promise<string | void>): Promise<ActionState> {
  try {
    const msg = await fn();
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
