# Cara kerja tim

Repo ini dikerjakan bersama oleh kelompok ChokDee dan JAPUNDA. Ikuti aturan di bawah supaya pekerjaan tidak saling menimpa dan web online tidak rusak.

## Aturan utama

1. **Jangan push langsung ke `main`.** Branch `main` dilindungi: perubahan hanya bisa masuk lewat pull request (PR) yang disetujui minimal 1 anggota lain.
2. **Setiap push ke `main` langsung tampil di web online** (https://erpchookdeexjapunda.vercel.app). Karena itu `main` harus selalu dalam keadaan jalan.
3. **Database dev dan database online dipisah.** Uji coba di laptop memakai database development, bukan database web online.

## Alur kerja sehari-hari

```bash
# 1. Ambil versi terbaru
git switch main
git pull

# 2. Buat branch untuk pekerjaan Anda
git switch -c fitur/nama-singkat        # contoh: fitur/cetak-faktur, perbaikan/stok-negatif

# 3. Kerjakan, lalu simpan
git add -A
git commit -m "Jelaskan apa yang diubah"

# 4. Kirim branch ke GitHub
git push -u origin fitur/nama-singkat
```

Lalu buka repo di GitHub, klik **Compare & pull request**, tulis ringkasan perubahan, dan minta satu teman me-review. Setelah disetujui, klik **Merge**. Vercel otomatis men-deploy hasilnya.

Setiap PR juga mendapat **preview URL** dari Vercel (muncul sebagai komentar di PR). Gunakan untuk mengecek tampilan sebelum di-merge.

## Pembagian folder

| Folder | Isi | Pemilik utama |
| --- | --- | --- |
| `app/(erp)/mm`, `app/(erp)/pp` | Modul Material Management dan Production Planning | JAPUNDA |
| `app/(erp)/sd`, `app/(erp)/fi` | Modul Sales & Distribution dan Financial Accounting | ChokDee |
| `app/(erp)/master` | Master data | bersama |
| `components/`, `app/globals.css` | Tampilan bersama (sidebar, kartu, tabel, warna) | bersama, diskusikan dulu |
| `lib/` | Koneksi database, posting jurnal, log integrasi | bersama, diskusikan dulu |
| `db/` | Skema dan data awal | bersama, diskusikan dulu |

Mengubah file "bersama" berdampak ke semua halaman. Beri tahu tim di grup sebelum mengubahnya.

## Database

- File `.env.local` berisi alamat database. Jangan pernah di-commit (sudah diabaikan Git) dan jangan dibagikan di grup publik.
- Ada dua database Neon:
  - **produksi** (`DATABASE_URL` di Vercel), dipakai web online untuk demo;
  - **development** (`DEV_DATABASE_URL`, hanya di environment *Development* Vercel), dipakai di laptop.
- Di laptop, `DATABASE_URL` di `.env.local` harus berisi alamat database **development**. Pemilik repo membagikan `.env.local` yang sudah benar lewat chat pribadi. Jika Anda punya akses Vercel, jalankan `vercel env pull .env.local`, lalu salin nilai `DEV_DATABASE_URL` ke `DATABASE_URL`.
- `npm run db:setup` menghapus semua data lalu mengisi ulang data awal. Perintah ini meminta Anda mengetik ulang host database (`--konfirmasi=...`) sebagai pengaman. Jangan jalankan untuk database web online kecuali sudah disepakati, misalnya sebelum demo.

## Panduan pengguna (PDF)

Sumber panduan ada di `docs/panduan`. Lihat `docs/panduan/README.md` untuk cara memperbaruinya.
