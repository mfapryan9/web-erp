# Panduan pengguna (PDF)

| File | Isi |
| --- | --- |
| `template.html` | Teks panduan. Edit file ini untuk mengubah isi. |
| `build.mjs` | Membuat PDF. Daftar hak akses (bab 2) ada di sini; samakan dengan `requireRole(...)` di `app/(erp)/*/actions.ts`. |
| `shots/` | Screenshot halaman yang dipakai di panduan. |
| `Panduan-Web-ERP.pdf` | Hasil akhir: penjelasan tiap menu dan hak akses. |
| `alur.html` | Teks dokumen alur penggunaan 47 langkah. |
| `Alur-Penggunaan-Web-ERP.pdf` | Hasil akhir: alur penggunaan dari awal sampai akhir. |
| `style.css` | Gaya tampilan bersama kedua dokumen. |

## Membuat ulang PDF

```bash
npm run dev                                # jalankan web di laptop (database development)
node docs/panduan/build.mjs --shots        # ambil screenshot baru + buat PDF
node docs/panduan/build.mjs                # hanya buat PDF dari screenshot yang ada
```

Screenshot diambil dari `http://localhost:3000` dengan login `admin`. Alamat lain bisa diatur lewat `PANDUAN_URL`.
Skrip butuh Microsoft Edge atau Google Chrome (atur `BROWSER_PATH` jika lokasinya tidak standar).
