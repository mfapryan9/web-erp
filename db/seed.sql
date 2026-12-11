-- Data awal PT Megah Abadi (fiktif, untuk prototype).

insert into location (code, name, type, parent, branch, is_sales) values
  ('WH-RM',      'Gudang Bahan Baku',         'WAREHOUSE',  null,     'PUSAT',      false),
  ('WH-WIP',     'Lantai Produksi (WIP)',     'PRODUCTION', null,     'PUSAT',      false),
  ('WH-FG',      'Gudang Barang Jadi',        'WAREHOUSE',  null,     'PUSAT',      false),
  ('WH-MKT',     'Toko Pusat (Head Office)',  'STORE',      null,     'PUSAT',      true),
  ('WH-MKT-CB1', 'Cabang Surabaya',           'BRANCH',     'WH-MKT', 'CABANG-SBY', true),
  ('WH-MKT-EVT', 'Event / Pameran',           'EVENT',      'WH-MKT', 'EVENT',      true);

insert into vendor (code, name, contact, lead_time_days) values
  ('V-001', 'PT Logam Mulia Sentosa',   'Budi Hartono · 0812-1100-2200', 5),
  ('V-002', 'CV Permata Nusantara',     'Dewi Lestari · 0813-3300-4400', 10),
  ('V-003', 'UD Perak Sumber Rejeki',   'Agus Salim · 0815-5500-6600', 7),
  ('V-004', 'CV Findings Jaya',         'Rudi Gunawan · 0817-7700-8800', 7);

insert into customer (code, name, type, credit_limit, term_days, phone) values
  ('C-0001', 'Pelanggan Umum',             'RETAIL',   0,          0,  null),
  ('C-0002', 'Toko Emas Sinar Jaya',       'RESELLER', 150000000,  30, '031-555-0101'),
  ('C-0003', 'CV Permata Indah',           'RESELLER', 75000000,   30, '022-555-0202'),
  ('C-0004', 'Rina Kartika',               'RETAIL',   0,          0,  '0811-2345-678');

-- Material: id 1..12 dipakai oleh BOM dan stok awal di bawah.
insert into material (code, name, mtype, category, family, metal, kadar, base_uom, uom2, tracking, lead_time_days, reorder_point, reorder_qty, std_cost, ongkos, stone_price) values
  ('RM-AU-750-0001', 'Emas paduan 18K (butiran)',      'RM', 'LOGAM',    null,     'AU', 75,   'gr',  null, 'LOT',    5,  100, 200,  1000000, 0, 0),
  ('RM-AU-999-0001', 'Emas murni 24K (butiran)',       'RM', 'LOGAM',    null,     'AU', 99.9, 'gr',  null, 'LOT',    5,  50,  100,  1300000, 0, 0),
  ('RM-AG-925-0001', 'Perak sterling 925',             'RM', 'LOGAM',    null,     'AG', 92.5, 'gr',  null, 'LOT',    7,  500, 1000, 15000,   0, 0),
  ('SC-BT-ZRC-0001', 'Batu zirkonia putih 2 mm',       'SC', 'BATU',     null,     null, null, 'pcs', 'ct', 'LOT',    10, 200, 500,  5000,    0, 0),
  ('SC-BT-RBY-0001', 'Batu ruby sintetis 3 mm',        'SC', 'BATU',     null,     null, null, 'pcs', 'ct', 'LOT',    10, 30,  50,   150000,  0, 0),
  ('SC-KMP-0001',    'Klip pengait anting 18K',        'SC', 'KOMPONEN', null,     'AU', 75,   'pcs', null, 'LOT',    7,  50,  100,  200000,  0, 0),
  ('SC-SCR-AU750',   'Scrap & serbuk emas 18K',        'SC', 'SCRAP',    null,     'AU', 75,   'gr',  null, 'LOT',    0,  0,   0,    1000000, 0, 0),
  ('FG-CIN-AU750-0001', 'Cincin Solitaire Zirkonia 18K', 'FG', 'CINCIN', 'CINCIN', 'AU', 75,   'pcs', null, 'SERIAL', 0,  0,   0,    0, 300000, 75000),
  ('FG-CIN-AU750-0002', 'Cincin Polos 18K',              'FG', 'CINCIN', 'CINCIN', 'AU', 75,   'pcs', null, 'SERIAL', 0,  0,   0,    0, 250000, 0),
  ('FG-ANT-AU750-0001', 'Anting Tusuk Ruby 18K (pasang)','FG', 'ANTING', 'ANTING', 'AU', 75,   'pcs', null, 'SERIAL', 0,  0,   0,    0, 350000, 800000),
  ('FG-KAL-AG925-0001', 'Kalung Liontin Perak 925',      'FG', 'KALUNG', 'KALUNG', 'AG', 92.5, 'pcs', null, 'SERIAL', 0,  0,   0,    0, 75000,  0),
  ('FG-GLG-AU750-0001', 'Gelang Rantai 18K',             'FG', 'GELANG', 'GELANG', 'AU', 75,   'pcs', null, 'SERIAL', 0,  0,   0,    0, 500000, 0);

insert into price_condition (metal, kadar, price_per_gram, valid_from, created_by) values
  ('AU', 75,   1200000, '2026-12-01', 'admin'),
  ('AU', 99.9, 1550000, '2026-12-01', 'admin'),
  ('AG', 92.5, 25000,   '2026-12-01', 'admin');

insert into vendor_price (vendor_id, material_id, price) values
  (1, 1, 1000000), (1, 2, 1300000), (3, 3, 15000), (2, 4, 5000), (2, 5, 150000), (4, 6, 200000);

insert into account (code, name, type, normal) values
  ('1101', 'Kas',                                  'ASSET',     'D'),
  ('1102', 'Bank',                                 'ASSET',     'D'),
  ('1201', 'Piutang Usaha',                        'ASSET',     'D'),
  ('1301', 'Persediaan Bahan Baku & Komponen',     'ASSET',     'D'),
  ('1302', 'Persediaan Barang Dalam Proses (WIP)', 'ASSET',     'D'),
  ('1303', 'Persediaan Barang Jadi',               'ASSET',     'D'),
  ('2101', 'Hutang Usaha',                         'LIABILITY', 'K'),
  ('2102', 'GR/IR Clearing',                       'LIABILITY', 'K'),
  ('3101', 'Modal Disetor',                        'EQUITY',    'K'),
  ('3201', 'Laba Ditahan',                         'EQUITY',    'K'),
  ('4101', 'Pendapatan Penjualan',                 'REVENUE',   'K'),
  ('4102', 'Retur Penjualan',                      'REVENUE',   'D'),
  ('5101', 'Harga Pokok Penjualan',                'EXPENSE',   'D'),
  ('5201', 'Selisih Persediaan',                   'EXPENSE',   'D'),
  ('5202', 'Selisih Harga Pembelian',              'EXPENSE',   'D'),
  ('5301', 'Overhead Pabrik Dibebankan',           'EXPENSE',   'K'),
  ('6101', 'Beban Gaji',                           'EXPENSE',   'D'),
  ('6102', 'Beban Sewa',                           'EXPENSE',   'D'),
  ('6103', 'Beban Listrik & Utilitas',             'EXPENSE',   'D'),
  ('6104', 'Beban Pemasaran & Event',              'EXPENSE',   'D');

insert into work_center (code, name, capacity_min_per_day, rate_per_min) values
  ('WC-LLN', 'Pembuatan Lilin',  960,  1500),
  ('WC-COR', 'Cor (Casting)',    960,  2000),
  ('WC-RKT', 'Rakit',            1440, 1500),
  ('WC-BTU', 'Pasang Batu',      960,  2000),
  ('WC-POL', 'Poles',            1440, 1200),
  ('WC-QC',  'Quality Control',  480,  1000);

insert into routing (family, seq, op_name, wc_code, std_min_per_unit) values
  ('CINCIN', 10, 'Lilin',       'WC-LLN', 20), ('CINCIN', 20, 'Cor', 'WC-COR', 15), ('CINCIN', 30, 'Rakit', 'WC-RKT', 25),
  ('CINCIN', 40, 'Pasang batu', 'WC-BTU', 30), ('CINCIN', 50, 'Poles', 'WC-POL', 20), ('CINCIN', 60, 'QC', 'WC-QC', 5),
  ('ANTING', 10, 'Lilin',       'WC-LLN', 20), ('ANTING', 20, 'Cor', 'WC-COR', 15), ('ANTING', 30, 'Rakit', 'WC-RKT', 30),
  ('ANTING', 40, 'Pasang batu', 'WC-BTU', 40), ('ANTING', 50, 'Poles', 'WC-POL', 20), ('ANTING', 60, 'QC', 'WC-QC', 5),
  ('KALUNG', 10, 'Lilin',       'WC-LLN', 25), ('KALUNG', 20, 'Cor', 'WC-COR', 15), ('KALUNG', 30, 'Rakit', 'WC-RKT', 40),
  ('KALUNG', 50, 'Poles',       'WC-POL', 30), ('KALUNG', 60, 'QC', 'WC-QC', 5),
  ('GELANG', 10, 'Lilin',       'WC-LLN', 30), ('GELANG', 20, 'Cor', 'WC-COR', 20), ('GELANG', 30, 'Rakit', 'WC-RKT', 60),
  ('GELANG', 50, 'Poles',       'WC-POL', 35), ('GELANG', 60, 'QC', 'WC-QC', 5);

insert into bom (material_id, version, status, shrink_pct, note) values
  (8,  1, 'ACTIVE', 3,   'Hasil validasi sampel'),
  (9,  1, 'ACTIVE', 3,   null),
  (10, 1, 'ACTIVE', 3.5, null),
  (11, 1, 'ACTIVE', 2.5, null),
  (12, 1, 'ACTIVE', 3,   null);

insert into bom_item (bom_id, component_id, qty, carat) values
  (1, 1, 3.20, 0), (1, 4, 5, 0.20),
  (2, 1, 4.00, 0),
  (3, 1, 2.40, 0), (3, 5, 2, 0.50), (3, 6, 2, 0),
  (4, 3, 8.50, 0),
  (5, 1, 9.00, 0);

-- Stok awal bahan baku dan komponen
insert into lot (code, material_id, location_code, qty, weight_gr, carat, kadar, unit_cost, source_doc, vendor_id, received_at) values
  ('LT-000001', 1, 'WH-RM', 0,   150, 0,  75,   1000000, 'SALDO-AWAL', 1, '2026-11-20'),
  ('LT-000002', 1, 'WH-RM', 0,   60,  0,  75,   1020000, 'SALDO-AWAL', 1, '2026-11-28'),
  ('LT-000003', 2, 'WH-RM', 0,   40,  0,  99.9, 1300000, 'SALDO-AWAL', 1, '2026-11-15'),
  ('LT-000004', 3, 'WH-RM', 0,   1200,0,  92.5, 15000,   'SALDO-AWAL', 3, '2026-11-18'),
  ('LT-000005', 4, 'WH-RM', 350, 0,   14, null, 5000,    'SALDO-AWAL', 2, '2026-11-10'),
  ('LT-000006', 5, 'WH-RM', 20,  0,   5,  null, 150000,  'SALDO-AWAL', 2, '2026-11-10'),
  ('LT-000007', 6, 'WH-RM', 120, 0,   0,  75,   200000,  'SALDO-AWAL', 4, '2026-11-12');

-- Stok awal barang jadi berserial
insert into lot (code, material_id, location_code, qty, weight_gr, kadar, unit_cost, source_doc, received_at) values
  ('SN-000001', 8,  'WH-MKT',     1, 3.24, 75,   3450000, 'SALDO-AWAL', '2026-11-25'),
  ('SN-000002', 8,  'WH-MKT',     1, 3.22, 75,   3430000, 'SALDO-AWAL', '2026-11-25'),
  ('SN-000003', 8,  'WH-MKT-CB1', 1, 3.25, 75,   3460000, 'SALDO-AWAL', '2026-11-25'),
  ('SN-000004', 8,  'WH-FG',      1, 3.21, 75,   3420000, 'SALDO-AWAL', '2026-11-26'),
  ('SN-000005', 9,  'WH-MKT',     1, 4.05, 75,   4280000, 'SALDO-AWAL', '2026-11-22'),
  ('SN-000006', 9,  'WH-MKT',     1, 4.02, 75,   4250000, 'SALDO-AWAL', '2026-11-22'),
  ('SN-000007', 9,  'WH-MKT-CB1', 1, 4.08, 75,   4310000, 'SALDO-AWAL', '2026-11-22'),
  ('SN-000008', 10, 'WH-MKT',     1, 2.58, 75,   3250000, 'SALDO-AWAL', '2026-11-27'),
  ('SN-000009', 10, 'WH-MKT',     1, 2.55, 75,   3230000, 'SALDO-AWAL', '2026-11-27'),
  ('SN-000010', 11, 'WH-MKT',     1, 8.42, 92.5, 290000,  'SALDO-AWAL', '2026-11-19'),
  ('SN-000011', 11, 'WH-MKT',     1, 8.40, 92.5, 290000,  'SALDO-AWAL', '2026-11-19'),
  ('SN-000012', 11, 'WH-MKT-EVT', 1, 8.45, 92.5, 292000,  'SALDO-AWAL', '2026-11-19'),
  ('SN-000013', 11, 'WH-MKT-EVT', 1, 8.38, 92.5, 289000,  'SALDO-AWAL', '2026-11-19'),
  ('SN-000014', 12, 'WH-FG',      1, 9.10, 75,   9620000, 'SALDO-AWAL', '2026-11-29');

insert into doc_seq (prefix, last) values ('LT', 7), ('SN', 14);

insert into forecast (material_id, period, qty) values
  (8, '2026-12', 6), (9, '2026-12', 4), (10, '2026-12', 3), (11, '2026-12', 6), (12, '2026-12', 1),
  (8, '2027-01', 8), (9, '2027-01', 5), (10, '2027-01', 4), (11, '2027-01', 8), (12, '2027-01', 2);
