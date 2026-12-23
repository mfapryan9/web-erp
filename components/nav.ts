import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight, BookOpen, CalendarCheck, Boxes, Building2, CalendarRange, ChartColumn, ChartPie, ClipboardList, CreditCard, Factory,
  FileCheck2, Gauge, Hammer, LayoutDashboard, Layers, ListTree, MapPin, Package, PackageCheck, Receipt, ScanBarcode,
  ScanSearch, ShoppingCart, Tag, Undo2, Users, Wallet, Workflow,
} from "lucide-react";

export type NavItem = { href: string; label: string; tcode?: string; icon: LucideIcon };
export type NavGroup = { key: string; title: string; owner?: string; items: NavItem[] };

// T-code SAP dicantumkan sebagai acuan, sesuai hierarki proses di kedua laporan.
export const NAV: NavGroup[] = [
  {
    key: "home",
    title: "Ringkasan",
    items: [
      { href: "/", icon: LayoutDashboard, label: "Dashboard" },
      { href: "/integrasi", icon: Workflow, label: "Log integrasi INT-01–08" },
    ],
  },
  {
    key: "mm",
    title: "Material Management",
    owner: "JAPUNDA",
    items: [
      { href: "/mm/stok", icon: Boxes, label: "Stok & lot/serial", tcode: "MB52" },
      { href: "/mm/mr", icon: ClipboardList, label: "Material request", tcode: "MD04" },
      { href: "/mm/pr", icon: FileCheck2, label: "Purchase requisition", tcode: "ME51N" },
      { href: "/mm/po", icon: ShoppingCart, label: "Purchase order", tcode: "ME21N" },
      { href: "/mm/gr", icon: PackageCheck, label: "Goods receipt & QC", tcode: "MIGO" },
      { href: "/mm/transfer", icon: ArrowLeftRight, label: "Transfer stok", tcode: "MB1B" },
      { href: "/mm/opname", icon: ScanBarcode, label: "Stock opname", tcode: "MI01" },
    ],
  },
  {
    key: "pp",
    title: "Production Planning",
    owner: "JAPUNDA",
    items: [
      { href: "/pp/bom", icon: Layers, label: "BOM berbasis berat", tcode: "CS01" },
      { href: "/pp/workcenter", icon: Factory, label: "Work center & routing", tcode: "CR01" },
      { href: "/pp/mps", icon: CalendarRange, label: "Forecast, MPS & MRP", tcode: "MD61" },
      { href: "/pp/crp", icon: Gauge, label: "Kapasitas (CRP)", tcode: "CM01" },
      { href: "/pp/spk", icon: Hammer, label: "SPK / production order", tcode: "CO01" },
    ],
  },
  {
    key: "sd",
    title: "Sales & Distribution",
    owner: "ChokDee",
    items: [
      { href: "/sd/so", icon: Receipt, label: "Sales order", tcode: "VA01" },
      { href: "/sd/retur", icon: Undo2, label: "Retur penjualan", tcode: "VA01-RE" },
      { href: "/sd/laporan", icon: ChartColumn, label: "Analisis penjualan", tcode: "MCTA" },
      { href: "/sd/telusur", icon: ScanSearch, label: "Riwayat serial FG", tcode: "IQ03" },
    ],
  },
  {
    key: "fi",
    title: "Financial Accounting",
    owner: "ChokDee",
    items: [
      { href: "/fi/ar", icon: Wallet, label: "Piutang (AR)", tcode: "F-28" },
      { href: "/fi/ap", icon: CreditCard, label: "Hutang & 3-way match", tcode: "MIRO" },
      { href: "/fi/jurnal", icon: BookOpen, label: "Jurnal umum", tcode: "FB50" },
      { href: "/fi/coa", icon: ListTree, label: "Bagan akun & saldo", tcode: "FS00" },
      { href: "/fi/laporan", icon: ChartPie, label: "Neraca & laba rugi", tcode: "F.01" },
      { href: "/fi/periode", icon: CalendarCheck, label: "Periode & tutup buku", tcode: "OB52" },
    ],
  },
  {
    key: "md",
    title: "Master Data",
    items: [
      { href: "/master/material", icon: Package, label: "Material", tcode: "MM01" },
      { href: "/master/harga", icon: Tag, label: "Harga emas & perak", tcode: "VK11" },
      { href: "/master/customer", icon: Users, label: "Pelanggan", tcode: "XD01" },
      { href: "/master/vendor", icon: Building2, label: "Vendor", tcode: "XK01" },
      { href: "/master/lokasi", icon: MapPin, label: "Lokasi gudang & toko" },
    ],
  },
];
