-- Perubahan skema untuk database yang sudah berjalan (tidak menghapus data).
-- Aman dijalankan berulang kali: npm run db:migrate

-- 2026-12: berat batu yang dipasang per operasi SPK (laporan JAPUNDA FR-16, 6.3).
alter table spk_op add column if not exists stone_gr double precision;
