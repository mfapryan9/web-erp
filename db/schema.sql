-- Skema basis data ERP PT Megah Abadi
-- Modul MM & PP (JAPUNDA) dan SD & FI (ChokDee) berbagi satu basis data.
-- Angka uang disimpan dalam Rupiah bulat, berat dalam gram, batu dalam karat.

-- ========== SISTEM ==========
create table app_user (
  id serial primary key,
  username text unique not null,
  name text not null,
  role text not null,           -- ADMIN, MANAGER, PURCHASING, GUDANG, PPIC, PRODUKSI, SALES, KEUANGAN
  pass_hash text not null
);

create table doc_seq (
  prefix text primary key,
  last int not null
);

create table int_log (
  id serial primary key,
  code text not null,           -- INT-01 .. INT-08, SD-FI
  direction text not null,      -- contoh: SD → PP
  ref_doc text not null,
  payload jsonb not null,
  user_name text,
  created_at timestamptz not null default now()
);

-- ========== MASTER DATA ==========
create table location (
  code text primary key,        -- WH-RM, WH-WIP, WH-FG, WH-MKT, ...
  name text not null,
  type text not null,           -- WAREHOUSE, PRODUCTION, STORE, BRANCH, EVENT
  parent text references location(code),
  branch text not null,         -- kode cabang untuk jurnal: PUSAT, CABANG-SBY, EVENT
  is_sales boolean not null default false
);

create table vendor (
  id serial primary key,
  code text unique not null,
  name text not null,
  contact text,
  lead_time_days int not null default 7
);

create table customer (
  id serial primary key,
  code text unique not null,
  name text not null,
  type text not null default 'RETAIL',   -- RETAIL, RESELLER
  credit_limit double precision not null default 0,
  term_days int not null default 0,
  phone text
);

create table material (
  id serial primary key,
  code text unique not null,    -- contoh RM-AU-750-0001
  name text not null,
  mtype text not null check (mtype in ('RM','SC','FG')),
  category text,                -- LOGAM, BATU, KOMPONEN, SCRAP, CINCIN, ...
  family text,                  -- family produk untuk FG
  metal text,                   -- AU, AG
  kadar double precision,       -- persen, contoh 75
  base_uom text not null,       -- gr atau pcs
  uom2 text,                    -- ct untuk batu
  tracking text not null default 'LOT',  -- LOT atau SERIAL
  lead_time_days int not null default 7,
  reorder_point double precision not null default 0,
  reorder_qty double precision not null default 0,
  std_cost double precision not null default 0,
  ongkos double precision not null default 0,       -- ongkos pembuatan (harga jual FG)
  stone_price double precision not null default 0,  -- harga batu per FG (harga jual)
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table price_condition (
  id serial primary key,
  metal text not null,
  kadar double precision not null,
  price_per_gram double precision not null,
  valid_from date not null default current_date,
  created_by text,
  created_at timestamptz not null default now()
);

create table vendor_price (
  vendor_id int not null references vendor(id),
  material_id int not null references material(id),
  price double precision not null,
  updated_at date not null default current_date,
  primary key (vendor_id, material_id)
);

-- ========== FI: BAGAN AKUN & JURNAL ==========
create table account (
  code text primary key,
  name text not null,
  type text not null,           -- ASSET, LIABILITY, EQUITY, REVENUE, EXPENSE
  normal text not null          -- D atau K
);

create table journal (
  id serial primary key,
  no text unique not null,
  jdate date not null default current_date,
  source text not null,         -- SD, MM, PP, FI, OPENING
  ref_doc text,
  int_code text,
  branch text not null default 'PUSAT',
  memo text,
  user_name text,
  created_at timestamptz not null default now()
);

create table journal_line (
  id serial primary key,
  journal_id int not null references journal(id),
  account_code text not null references account(code),
  debit double precision not null default 0,
  credit double precision not null default 0
);

-- ========== MM: PERSEDIAAN ==========
create table lot (
  id serial primary key,
  code text unique not null,    -- LT-xxxxxx (lot) atau SN-xxxxxx (serial FG)
  material_id int not null references material(id),
  location_code text not null references location(code),
  qty double precision not null default 0,         -- pcs
  weight_gr double precision not null default 0,   -- gram
  carat double precision not null default 0,       -- karat (batu)
  kadar double precision,
  unit_cost double precision not null default 0,   -- per satuan dasar material
  status text not null default 'AVAILABLE',        -- AVAILABLE, RESERVED, SOLD, CONSUMED, QC_HOLD
  source_doc text,
  spk_id int,
  vendor_id int references vendor(id),
  received_at timestamptz not null default now()
);

create table stock_move (
  id serial primary key,
  mtype text not null,          -- GR, GI_SPK, RETURN_SPK, FG_RECEIPT, TRANSFER, GI_SALE, SALE_RETURN, ADJUST
  material_id int not null references material(id),
  lot_id int references lot(id),
  from_loc text,
  to_loc text,
  qty double precision not null default 0,
  weight_gr double precision not null default 0,
  carat double precision not null default 0,
  value double precision not null default 0,
  ref_doc text,
  spk_id int,
  user_name text,
  created_at timestamptz not null default now()
);

-- ========== MM: PENGADAAN ==========
create table material_request (
  id serial primary key,
  no text unique not null,
  material_id int not null references material(id),
  qty double precision not null,
  source text not null,         -- MRP, ROP, MANUAL
  spk_id int,
  need_date date,
  status text not null default 'OPEN',  -- OPEN, COVERED, PR, CANCELLED
  note text,
  created_by text,
  created_at timestamptz not null default now()
);

create table purchase_req (
  id serial primary key,
  no text unique not null,
  mr_id int references material_request(id),
  material_id int not null references material(id),
  qty double precision not null,
  need_date date,
  status text not null default 'PENDING', -- PENDING, APPROVED, REJECTED, PO
  requested_by text,
  approved_by text,
  approved_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);

create table purchase_order (
  id serial primary key,
  no text unique not null,
  pr_id int references purchase_req(id),
  vendor_id int not null references vendor(id),
  material_id int not null references material(id),
  qty double precision not null,
  price double precision not null,      -- per satuan dasar
  due_date date not null,
  status text not null default 'OPEN',  -- OPEN, PARTIAL, COMPLETE, CANCELLED
  received_qty double precision not null default 0,
  created_by text,
  created_at timestamptz not null default now()
);

create table goods_receipt (
  id serial primary key,
  no text unique not null,
  po_id int not null references purchase_order(id),
  qty double precision not null,
  weight_gr double precision not null default 0,
  carat double precision not null default 0,
  qc text not null,             -- PASS, FAIL
  qc_note text,
  lot_id int references lot(id),
  value double precision not null default 0,
  invoiced boolean not null default false,
  user_name text,
  created_at timestamptz not null default now()
);

create table transfer_req (
  id serial primary key,
  no text unique not null,
  material_id int not null references material(id),
  qty int not null,
  from_loc text not null references location(code),
  to_loc text not null references location(code),
  status text not null default 'REQUESTED', -- REQUESTED, DONE
  requested_by text,
  done_by text,
  moved_serials text,
  created_at timestamptz not null default now(),
  done_at timestamptz
);

create table stock_count (
  id serial primary key,
  no text unique not null,
  lot_id int not null references lot(id),
  system_qty double precision not null,
  counted_qty double precision not null,
  diff double precision not null,
  value double precision not null,
  status text not null default 'PENDING',   -- PENDING, POSTED, REJECTED
  counted_by text,
  approved_by text,
  created_at timestamptz not null default now()
);

-- ========== PP ==========
create table work_center (
  code text primary key,
  name text not null,
  capacity_min_per_day int not null,
  rate_per_min double precision not null
);

create table routing (
  id serial primary key,
  family text not null,
  seq int not null,
  op_name text not null,
  wc_code text not null references work_center(code),
  std_min_per_unit double precision not null
);

create table bom (
  id serial primary key,
  material_id int not null references material(id),
  version int not null,
  status text not null,         -- SAMPLE, ACTIVE, OBSOLETE
  shrink_pct double precision not null default 3,
  note text,
  created_at timestamptz not null default now(),
  unique (material_id, version)
);

create table bom_item (
  id serial primary key,
  bom_id int not null references bom(id),
  component_id int not null references material(id),
  qty double precision not null,      -- satuan dasar komponen per 1 FG
  carat double precision not null default 0
);

create table forecast (
  id serial primary key,
  material_id int not null references material(id),
  period text not null,               -- YYYY-MM
  qty int not null,
  unique (material_id, period)
);

create table sales_order (
  id serial primary key,
  no text unique not null,
  customer_id int not null references customer(id),
  location_code text not null references location(code),
  so_type text not null,              -- READY, PESANAN
  status text not null default 'DRAFT', -- DRAFT, CONFIRMED, DELIVERED, INVOICED, PAID, CANCELLED
  order_date date not null default current_date,
  due_date date,
  total double precision not null default 0,
  note text,
  created_by text,
  created_at timestamptz not null default now()
);

create table demand (
  id serial primary key,
  source text not null,               -- SO
  so_id int references sales_order(id),
  material_id int not null references material(id),
  qty int not null,
  due_date date not null,
  status text not null default 'OPEN',  -- OPEN, PLANNED
  created_at timestamptz not null default now()
);

create table spk (
  id serial primary key,
  no text unique not null,
  material_id int not null references material(id),
  bom_id int not null references bom(id),
  qty int not null,
  due_date date not null,
  status text not null default 'PLANNED', -- PLANNED, RELEASED, IN_PROGRESS, QC, DONE, CLOSED
  so_id int references sales_order(id),
  is_sample boolean not null default false,
  issued_weight double precision not null default 0,
  wip_value double precision not null default 0,
  qc_result text,
  qc_note text,
  created_by text,
  created_at timestamptz not null default now(),
  released_at timestamptz,
  closed_at timestamptz
);

create table spk_op (
  id serial primary key,
  spk_id int not null references spk(id),
  seq int not null,
  op_name text not null,
  wc_code text not null references work_center(code),
  planned_min double precision not null,
  weight_in double precision,
  weight_out double precision,
  stone_gr double precision,          -- berat batu yang dipasang pada operasi ini
  scrap_gr double precision,
  susut_gr double precision,
  status text not null default 'PENDING',
  operator text,
  done_at timestamptz
);

-- ========== SD ==========
create table so_line (
  id serial primary key,
  so_id int not null references sales_order(id),
  material_id int not null references material(id),
  lot_id int references lot(id),
  qty int not null default 1,
  weight_gr double precision not null default 0,
  price_per_gram double precision not null default 0,
  ongkos double precision not null default 0,
  stone_amt double precision not null default 0,
  amount double precision not null default 0,
  cost double precision not null default 0,
  delivered boolean not null default false,
  returned boolean not null default false
);

create table delivery (
  id serial primary key,
  no text unique not null,
  so_id int not null references sales_order(id),
  user_name text,
  created_at timestamptz not null default now()
);

create table invoice (
  id serial primary key,
  no text unique not null,
  kind text not null default 'INV',   -- INV, CM (nota kredit)
  so_id int not null references sales_order(id),
  customer_id int not null references customer(id),
  branch text not null,
  amount double precision not null,
  paid double precision not null default 0,
  due_date date not null,
  status text not null default 'OPEN',  -- OPEN, PAID
  created_at timestamptz not null default now()
);

create table payment (
  id serial primary key,
  no text unique not null,
  invoice_id int not null references invoice(id),
  amount double precision not null,
  method text not null,               -- TUNAI, TRANSFER, KARTU
  branch text not null,
  user_name text,
  created_at timestamptz not null default now()
);

create table sales_return (
  id serial primary key,
  no text unique not null,
  so_line_id int not null references so_line(id),
  amount double precision not null,
  reason text,
  user_name text,
  created_at timestamptz not null default now()
);

-- ========== FI: HUTANG ==========
create table vendor_invoice (
  id serial primary key,
  no text unique not null,
  vendor_inv_no text not null,
  gr_id int not null references goods_receipt(id),
  po_id int not null references purchase_order(id),
  vendor_id int not null references vendor(id),
  amount double precision not null,
  variance double precision not null default 0,
  status text not null default 'POSTED',  -- POSTED, PAID
  due_date date not null,
  paid double precision not null default 0,
  user_name text,
  created_at timestamptz not null default now()
);

create table vendor_payment (
  id serial primary key,
  no text unique not null,
  vendor_invoice_id int not null references vendor_invoice(id),
  amount double precision not null,
  user_name text,
  created_at timestamptz not null default now()
);

create index on lot (material_id, location_code, status);
create index on stock_move (material_id);
create index on journal_line (journal_id);
create index on journal_line (account_code);
create index on int_log (created_at desc);
