import { redirect } from "next/navigation";

/** Kondisi harga dipindah ke modul SD (bukan master data); alamat lama tetap diarahkan. */
export default function OldHargaPage() {
  redirect("/sd/harga");
}
