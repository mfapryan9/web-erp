"use client";

/** Tombol cetak dokumen (surat jalan, faktur). Sidebar dan header tidak ikut tercetak (kelas no-print). */
export function PrintButton({ label = "Cetak" }: { label?: string }) {
  return (
    <button type="button" className="btn btn-primary" onClick={() => window.print()}>
      {label}
    </button>
  );
}
