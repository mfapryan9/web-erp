# ERP ChokDee × JAPUNDA · PT Megah Abadi

Prototype fase Realization dari Business Blueprint ERP PT Megah Abadi (manufaktur perhiasan emas dan perak).
Satu aplikasi web dan satu basis data untuk empat modul:

| Modul | Kelompok | Isi |
| --- | --- | --- |
| MM · Material Management | JAPUNDA | Master material (kode otomatis, dual UOM), MR, PR + approval, PO + monitoring, GR + QC incoming, lot/serial, transfer, stock opname |
| PP · Production Planning | JAPUNDA | BOM berbasis berat (sampel → aktif), work center & routing, forecast/MPS, MRP, CRP, SPK dengan konfirmasi berat & susut per operasi, QC, FG berserial |
| SD · Sales & Distribution | ChokDee | Sales order dengan scan serial dan harga otomatis (berat × harga/gram + ongkos + batu), cek kredit, pesanan khusus ke PP, pengiriman/GI, faktur, retur |
| FI · Financial Accounting | ChokDee | Jurnal otomatis dari SD/MM/PP, piutang + umur piutang, hutang + 3-way matching, jurnal manual, neraca saldo, neraca & laba rugi per cabang |

Antarmuka INT-01 sampai INT-08 dari kedua laporan dicatat di menu **Log integrasi**. INT-02 dan INT-03 juga tersedia sebagai REST API:
`GET /api/int/stok-fg?lokasi=WH-MKT` dan `GET /api/int/spk-status?so=SO-0001`.

## Teknologi

Next.js 16 (App Router, Server Actions), Tailwind CSS 4, PostgreSQL di Neon, hosting di Vercel (region Singapura).

## Menjalankan di komputer sendiri

```bash
npm install
vercel env pull .env.local      # mengambil DATABASE_URL dari Vercel/Neon
# tambahkan SESSION_SECRET="<teks acak panjang>" ke .env.local
npm run db:setup                # PERINGATAN: menghapus seluruh data; ikuti instruksi konfirmasi yang muncul
npm run dev
```

Akun demo (password `megah123`): `admin`, `manager`, `purchasing`, `gudang`, `ppic`, `produksi`, `sales`, `keuangan`.

## Struktur

```
app/(erp)/mm, pp, sd, fi, master   halaman dan server action per modul
app/api/int/                       REST API integrasi (INT-02, INT-03)
lib/erp.ts                         penomoran dokumen, posting jurnal, log integrasi
db/schema.sql, db/seed.sql         skema dan data awal
```

## Kerja tim

Baca [CONTRIBUTING.md](CONTRIBUTING.md): branch per orang, pull request ke `main`, dan pemisahan database dev dan online.
Panduan pengguna (PDF) dibuat dari [docs/panduan](docs/panduan).
