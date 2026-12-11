export type NavItem = { href: string; label: string; tcode?: string };
export type NavGroup = { key: string; title: string; owner?: string; items: NavItem[] };

// T-code SAP dicantumkan sebagai acuan, sesuai hierarki proses di kedua laporan.
export const NAV: NavGroup[] = [
  {
    key: "home",
    title: "Ringkasan",
    items: [
      { href: "/", label: "Dashboard" },
      { href: "/integrasi", label: "Log integrasi INT-01–08" },
    ],
  },
  {
    key: "mm",
    title: "Material Management",
    owner: "JAPUNDA",
    items: [
      { href: "/mm/stok", label: "Stok & lot/serial", tcode: "MB52" },
      { href: "/mm/mr", label: "Material request", tcode: "MD04" },
      { href: "/mm/pr", label: "Purchase requisition", tcode: "ME51N" },
      { href: "/mm/po", label: "Purchase order", tcode: "ME21N" },
      { href: "/mm/gr", label: "Goods receipt & QC", tcode: "MIGO" },
      { href: "/mm/transfer", label: "Transfer stok", tcode: "MB1B" },
      { href: "/mm/opname", label: "Stock opname", tcode: "MI01" },
    ],
  },
  {
    key: "pp",
    title: "Production Planning",
    owner: "JAPUNDA",
    items: [
      { href: "/pp/bom", label: "BOM berbasis berat", tcode: "CS01" },
      { href: "/pp/workcenter", label: "Work center & routing", tcode: "CR01" },
      { href: "/pp/mps", label: "Forecast, MPS & MRP", tcode: "MD61" },
      { href: "/pp/crp", label: "Kapasitas (CRP)", tcode: "CM01" },
      { href: "/pp/spk", label: "SPK / production order", tcode: "CO01" },
    ],
  },
  {
    key: "sd",
    title: "Sales & Distribution",
    owner: "ChokDee",
    items: [
      { href: "/sd/so", label: "Sales order", tcode: "VA01" },
      { href: "/sd/retur", label: "Retur penjualan", tcode: "VA01-RE" },
      { href: "/sd/laporan", label: "Analisis penjualan", tcode: "MCTA" },
      { href: "/sd/telusur", label: "Riwayat serial FG", tcode: "IQ03" },
    ],
  },
  {
    key: "fi",
    title: "Financial Accounting",
    owner: "ChokDee",
    items: [
      { href: "/fi/ar", label: "Piutang (AR)", tcode: "F-28" },
      { href: "/fi/ap", label: "Hutang & 3-way match", tcode: "MIRO" },
      { href: "/fi/jurnal", label: "Jurnal umum", tcode: "FB50" },
      { href: "/fi/coa", label: "Bagan akun & saldo", tcode: "FS00" },
      { href: "/fi/laporan", label: "Neraca & laba rugi", tcode: "F.01" },
    ],
  },
  {
    key: "md",
    title: "Master Data",
    items: [
      { href: "/master/material", label: "Material", tcode: "MM01" },
      { href: "/master/harga", label: "Harga emas & perak", tcode: "VK11" },
      { href: "/master/customer", label: "Pelanggan", tcode: "XD01" },
      { href: "/master/vendor", label: "Vendor", tcode: "XK01" },
      { href: "/master/lokasi", label: "Lokasi gudang & toko" },
    ],
  },
];
