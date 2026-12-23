-- Perubahan skema untuk database yang sudah berjalan (tidak menghapus data).
-- Aman dijalankan berulang kali: npm run db:migrate

-- 2026-12: berat batu yang dipasang per operasi SPK (laporan JAPUNDA FR-16, 6.3).
alter table spk_op add column if not exists stone_gr double precision;

-- 2026-12: penyesuaian laporan ChokDee (SD & FI).
-- FR-03 / CR-01: diskon sebagai bagian kondisi harga per kode desain.
alter table material add column if not exists discount double precision not null default 0;
alter table so_line add column if not exists discount double precision not null default 0;
-- Tabel V.2: alamat pelanggan.
alter table customer add column if not exists address text;
-- FR-31: pengguna terikat lokasi (kasir/sales cabang).
alter table app_user add column if not exists location_code text references location(code);
-- FR-10: serial yang dipindai saat picking.
alter table delivery add column if not exists picked_serials text;
-- FR-27: buka/tutup periode akuntansi.
create table if not exists period (
  period text primary key,            -- YYYY-MM
  status text not null default 'OPEN',
  closed_by text,
  closed_at timestamptz
);
-- FR-20 / ERD ALOKASI_BAYAR: satu pembayaran dapat dialokasikan ke beberapa faktur.
alter table payment add column if not exists customer_id int references customer(id);
alter table payment alter column invoice_id drop not null;
create table if not exists payment_alloc (
  payment_id int not null references payment(id),
  invoice_id int not null references invoice(id),
  amount double precision not null,
  primary key (payment_id, invoice_id)
);
insert into payment_alloc (payment_id, invoice_id, amount)
  select p.id, p.invoice_id, p.amount from payment p
  where p.invoice_id is not null and not exists (select 1 from payment_alloc a where a.payment_id = p.id);
update payment p set customer_id = i.customer_id from invoice i where i.id = p.invoice_id and p.customer_id is null;

-- 2026-12: kelengkapan laporan ChokDee (prioritas Sedang) dan audit trail.
-- FR-04: quotation (sales_order berstatus QUOTATION) dengan masa berlaku.
alter table sales_order add column if not exists valid_until date;
-- FR-21: riwayat pengingat tagihan (dunning).
create table if not exists dunning (
  id serial primary key,
  invoice_id int not null references invoice(id),
  level int not null,
  user_name text,
  created_at timestamptz not null default now()
);
-- FR-30: mutasi rekening bank yang diunggah untuk rekonsiliasi.
create table if not exists bank_stmt (
  id serial primary key,
  stmt_date date not null,
  description text,
  amount double precision not null,         -- positif = uang masuk, negatif = keluar
  journal_line_id int references journal_line(id),
  status text not null default 'UNMATCHED', -- UNMATCHED, MATCHED
  uploaded_by text,
  created_at timestamptz not null default now()
);
-- FR-32: audit trail setiap transaksi yang berhasil.
create table if not exists audit_log (
  id serial primary key,
  user_name text,
  role text,
  path text,
  message text not null,
  created_at timestamptz not null default now()
);
