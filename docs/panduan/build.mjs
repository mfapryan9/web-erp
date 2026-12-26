// Membuat PDF panduan pengguna dari template.html.
//
//   node docs/panduan/build.mjs            pakai screenshot yang sudah ada di docs/panduan/shots
//   node docs/panduan/build.mjs --shots    ambil screenshot baru dulu dari web yang sedang jalan
//
// Screenshot diambil dari PANDUAN_URL (default http://localhost:3000) dengan login admin.
// Butuh Microsoft Edge atau Google Chrome. Lokasinya bisa diatur lewat BROWSER_PATH.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(DIR, "shots");
const BASE = process.env.PANDUAN_URL ?? "http://localhost:3000";

const browser = [
  process.env.BROWSER_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].find((p) => p && existsSync(p));
if (!browser) throw new Error("Edge/Chrome tidak ditemukan. Set BROWSER_PATH.");

// ---------- Hak akses: samakan dengan requireRole(...) di app/(erp)/*/actions.ts ----------
const R = ["ADMIN", "MANAGER", "PURCHASING", "GUDANG", "PPIC", "PRODUKSI", "SALES", "KEUANGAN"];
const H = ["Admin", "Mgr", "Purch", "Gudang", "PPIC", "Prod", "Sales", "Keu"];
const A = (...r) => new Set([...r, "ADMIN"]);
const ROWS = [
  ["MM · Material Management"],
  ["Membuat material request manual", "MM › Material request", A("GUDANG", "PPIC", "PURCHASING", "PRODUKSI")],
  ["Cek reorder point (MR otomatis)", "MM › Material request", A("GUDANG", "PPIC", "PURCHASING")],
  ["Memproses MR (cek stok / buat PR)", "MM › Material request", A("GUDANG", "PPIC", "PURCHASING")],
  ["Membatalkan MR", "MM › Material request", A("GUDANG", "PPIC", "PURCHASING")],
  ["Mengajukan PR manual", "MM › Purchase requisition", A("PURCHASING", "GUDANG", "PPIC")],
  ["Menyetujui / menolak PR", "MM › Purchase requisition", A("MANAGER")],
  ["Menerbitkan PO (pilih vendor & harga)", "MM › Purchase requisition", A("PURCHASING")],
  ["Posting goods receipt + QC incoming", "MM › Goods receipt & QC", A("GUDANG")],
  ["Mengajukan permintaan transfer stok", "MM › Transfer stok", A("SALES", "GUDANG")],
  ["Menjalankan transfer stok", "MM › Transfer stok", A("GUDANG")],
  ["Input hasil hitung stock opname", "MM › Stock opname", A("GUDANG")],
  ["Menyetujui / menolak selisih opname", "MM › Stock opname", A("MANAGER")],
  ["PP · Production Planning"],
  ["Membuat BOM sampel", "PP › BOM", A("PPIC")],
  ["Validasi sampel & tetapkan BOM aktif", "PP › BOM detail", A("PPIC")],
  ["Menerbitkan SPK sampel", "PP › BOM detail", A("PPIC")],
  ["Menyimpan forecast", "PP › Forecast, MPS & MRP", A("PPIC")],
  ["Menjalankan MRP", "PP › Forecast, MPS & MRP", A("PPIC")],
  ["Membuat SPK manual", "PP › SPK", A("PPIC")],
  ["Menjadwal ulang SPK", "PP › Kapasitas (CRP)", A("PPIC")],
  ["Release SPK & issue material", "PP › SPK detail", A("PPIC", "GUDANG")],
  ["Konfirmasi operasi (berat & susut)", "PP › SPK detail", A("PRODUKSI", "PPIC")],
  ["QC hasil produksi (lulus / rework / tolak-lebur)", "PP › SPK detail", A("PRODUKSI", "PPIC")],
  ["SD · Sales & Distribution"],
  ["Membuat sales order atau quotation", "SD › Sales order", A("SALES")],
  ["Konversi quotation menjadi SO", "SD › SO detail", A("SALES")],
  ["Scan serial ke SO", "SD › SO detail", A("SALES")],
  ["Menambah baris pesanan khusus", "SD › SO detail", A("SALES")],
  ["Menghapus baris SO (status draft)", "SD › SO detail", A("SALES")],
  ["Konfirmasi SO (cek kredit, INT-01)", "SD › SO detail", A("SALES")],
  ["Membatalkan SO", "SD › SO detail", A("SALES")],
  ["Posting pengiriman & goods issue", "SD › SO detail", A("SALES", "GUDANG")],
  ["Menerbitkan faktur", "SD › SO detail", A("SALES", "KEUANGAN")],
  ["Memproses retur penjualan", "SD › Retur penjualan", A("SALES")],
  ["FI · Financial Accounting"],
  ["Menerima pembayaran pelanggan", "FI › Piutang / SO detail", A("KEUANGAN", "SALES")],
  ["Posting tagihan vendor (3-way match)", "FI › Hutang", A("KEUANGAN")],
  ["Membayar vendor", "FI › Hutang", A("KEUANGAN")],
  ["Posting jurnal manual", "FI › Jurnal umum", A("KEUANGAN")],
  ["Terima pembayaran untuk beberapa faktur", "FI › Piutang", A("KEUANGAN", "SALES")],
  ["Mencatat pengingat tagihan (dunning)", "FI › Piutang", A("KEUANGAN")],
  ["Cash journal kas masuk/keluar per lokasi", "FI › Kas & bank", A("KEUANGAN")],
  ["Unggah mutasi bank & rekonsiliasi", "FI › Kas & bank", A("KEUANGAN")],
  ["Menambah akun di bagan akun", "FI › Bagan akun", A("KEUANGAN")],
  ["Menutup / membuka periode akuntansi", "FI › Periode & tutup buku", A("KEUANGAN", "MANAGER")],
  ["Pindah saldo tahunan (jurnal penutup)", "FI › Periode & tutup buku", A("KEUANGAN")],
  ["Master Data"],
  ["Membuat material baru", "Master › Material", A("PPIC", "GUDANG", "PURCHASING")],
  ["Mengubah reorder point & qty pesan", "Master › Material", A("PPIC", "GUDANG", "PURCHASING")],
  ["Memperbarui harga emas & perak", "SD › Kondisi harga", A("SALES", "KEUANGAN", "MANAGER")],
  ["Mengubah kondisi harga per desain (ongkos, batu, diskon)", "SD › Kondisi harga", A("SALES", "KEUANGAN", "MANAGER")],
  ["Menambah pelanggan", "Master › Pelanggan", A("SALES", "KEUANGAN")],
  ["Mengubah batas kredit reseller", "Master › Pelanggan", A("KEUANGAN", "MANAGER")],
  ["Menambah vendor", "Master › Vendor", A("PURCHASING")],
  ["Menambah lokasi gudang/toko/cabang", "Master › Lokasi", A("GUDANG", "MANAGER")],
];

const PROFILES = [
  ["admin", "ADMIN", "Administrator", "Pengelola sistem dan pengguna untuk latihan atau demo.",
    "Semua transaksi di semua modul.", "–", "Semua antrean pekerjaan dari semua peran."],
  ["manager", "MANAGER", "Manager", "Pemberi persetujuan. Mengendalikan pengeluaran dan selisih stok.",
    "Menyetujui atau menolak PR; menyetujui atau menolak selisih stock opname; memperbarui harga emas & perak; mengubah batas kredit reseller; menambah lokasi.",
    "Tidak membuat PR, PO, GR, SO, atau jurnal sendiri (pemisahan tugas: yang menyetujui bukan yang mengajukan).",
    "PR menunggu approval, selisih opname menunggu approval, PO terlambat dari vendor."],
  ["purchasing", "PURCHASING", "Purchasing", "Bagian pembelian. Mengubah kebutuhan material menjadi pesanan ke vendor.",
    "Membuat, memproses, dan membatalkan MR serta cek reorder point; mengajukan PR manual; menerbitkan PO; membuat material baru dan mengubah ROP; menambah vendor.",
    "Tidak bisa menyetujui PR sendiri (harus manager) dan tidak bisa menerima barang (harus gudang).",
    "PR disetujui yang belum dibuat PO, MR yang belum diproses, PO terlambat, PO jatuh tempo ≤ 3 hari."],
  ["gudang", "GUDANG", "Gudang", "Penjaga fisik barang: menerima, menyimpan, mengeluarkan, dan menghitung stok.",
    "MR dan cek ROP; mengajukan PR; posting GR + QC incoming; mengajukan dan menjalankan transfer stok; input stock opname; release SPK & issue material; posting pengiriman SO; membuat material baru dan mengubah ROP; menambah lokasi gudang/toko/cabang.",
    "Tidak bisa menyetujui selisih opname hasil hitungnya sendiri (harus manager) dan tidak menerbitkan PO.",
    "MR belum diproses, PO terlambat dan jatuh tempo ≤ 3 hari, PO menunggu GR, permintaan transfer dari SD, SPK planned, SO menunggu pengiriman."],
  ["ppic", "PPIC", "PPIC", "Perencana produksi dan pengendali persediaan bahan.",
    "Semua transaksi PP (BOM, forecast, MRP, SPK, jadwal ulang, release), konfirmasi operasi dan QC sebagai cadangan produksi, MR dan PR di MM, material baru dan ROP.",
    "Tidak menerbitkan PO dan tidak memposting GR.",
    "Demand SO belum diproses MRP, SPK planned, SPK menunggu QC, MR belum diproses."],
  ["produksi", "PRODUKSI", "Produksi", "Operator dan QC di lantai produksi.",
    "Konfirmasi operasi SPK (berat masuk, berat batu dipasang, keluar, scrap); QC hasil produksi (lulus atau rework); membuat material request manual.",
    "Tidak bisa merilis SPK (material keluar lewat PPIC/gudang) dan tidak mengubah BOM.",
    "SPK sedang dikerjakan, SPK menunggu QC."],
  ["sales", "SALES", "Sales / Marketing", "Penjual di toko pusat, cabang, dan event. Akun cabang (contoh sales_sby) terikat ke satu lokasi.",
    "Semua transaksi SO (buat, scan, pesanan khusus, konfirmasi, batal, kirim, faktur); retur; terima pembayaran; permintaan transfer stok; update harga emas; menambah pelanggan.",
    "Tidak bisa mengubah batas kredit pelanggan, sehingga tidak bisa menaikkan limit untuk meloloskan order sendiri. Akun yang terikat lokasi hanya bisa memproses SO dan retur di lokasinya.",
    "SO draft, SO dikonfirmasi belum dikirim, SO terkirim belum difakturkan."],
  ["keuangan", "KEUANGAN", "Keuangan", "Pencatat dan pengendali uang: piutang, hutang, kas, dan laporan.",
    "Terima pembayaran dan clearing piutang (termasuk beberapa faktur sekaligus); tagihan vendor dengan 3-way match; bayar vendor; jurnal manual; menambah akun; tutup/buka periode dan jurnal penutup tahun; terbitkan faktur; update harga dan kondisi harga; menambah pelanggan; mengubah batas kredit.",
    "Tidak membuat PO atau GR. Hutang hanya tercatat jika PO dan GR dari MM cocok (3-way match).",
    "SO terkirim belum difakturkan, faktur belum lunas, GR belum ditagih vendor, tagihan vendor belum dibayar."],
];

const tx = ROWS.filter((r) => r.length === 3);
const count = Object.fromEntries(R.map((r) => [r, tx.filter((x) => x[2].has(r)).length]));
const matrix = [
  `<table class="mx"><thead><tr><th>Transaksi</th><th>Letak menu</th>${H.map((h) => `<th class="c">${h}</th>`).join("")}</tr></thead><tbody>`,
  ...ROWS.map((r) =>
    r.length === 1
      ? `<tr class="grp"><td colspan="10">${r[0]}</td></tr>`
      : `<tr><td>${r[0]}</td><td class="loc">${r[1]}</td>${R.map((x) => `<td class="c">${r[2].has(x) ? "●" : ""}</td>`).join("")}</tr>`,
  ),
  `<tr class="tot"><td colspan="2">Jumlah transaksi yang boleh dijalankan</td>${R.map((x) => `<td class="c">${count[x]}</td>`).join("")}</tr></tbody></table>`,
].join("\n");
const profiles = PROFILES.map(([u, role, label, desc, can, cannot, queue]) => `<div class="actor">
  <div class="ah"><span class="mono">${u}</span><b>${label}</b><span class="cnt">${count[role]} transaksi</span></div>
  <p class="ad">${desc}</p>
  <table class="at"><tr><td>Boleh</td><td>${can}</td></tr><tr><td>Batasan</td><td>${cannot}</td></tr><tr><td>Antrean di dashboard</td><td>${queue}</td></tr></table>
</div>`).join("\n");

// ---------- Screenshot (opsional) ----------
const PAGES = [
  ["dashboard.png", "/"], ["cari.png", "/cari?q=SN-00000"], ["mm_stok.png", "/mm/stok"], ["mm_po.png", "/mm/po"],
  ["pp_bom_1.png", "/pp/bom/1"], ["pp_mps.png", "/pp/mps"], ["pp_spk.png", "/pp/spk"], ["sd_so.png", "/sd/so"],
  ["sd_laporan.png", "/sd/laporan"], ["fi_ar.png", "/fi/ar"], ["fi_laporan.png", "/fi/laporan"], ["integrasi.png", "/integrasi"],
];

async function takeShots() {
  mkdirSync(SHOTS, { recursive: true });
  const port = 9400 + Math.floor(Math.random() * 400);
  const proc = spawn(browser, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "panduan-"))}`, "about:blank"], { stdio: "ignore" });
  let info;
  for (let i = 0; i < 80 && !info; i++) {
    try { info = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch { await new Promise((r) => setTimeout(r, 250)); }
  }
  const ws = new WebSocket(info.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let seq = 0;
  const pending = new Map();
  ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); pending.delete(m.id); });
  const send = (method, params = {}) => new Promise((r) => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const go = async (path) => { await send("Page.navigate", { url: BASE + path }); await wait(3500); };
  const shot = async (name) => {
    const r = await send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(SHOTS, name), Buffer.from(r.result.data, "base64"));
    console.log("  screenshot", name);
  };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1.5, mobile: false });
  await go("/login");
  await shot("login.png");
  await send("Runtime.evaluate", {
    expression: `const set=(n,v)=>{const el=document.querySelector('input[name='+n+']');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));};set('username','admin');set('password','megah123');document.querySelector('form button').click();`,
  });
  await wait(6000);
  for (const [name, path] of PAGES) { await go(path); await shot(name); }
  ws.close();
  proc.kill();
}

if (process.argv.includes("--shots")) {
  console.log(`Mengambil screenshot dari ${BASE} …`);
  await takeShots();
}

const tanggal = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" }).format(new Date());

/** Mengisi placeholder template lalu mencetaknya ke PDF lewat Edge/Chrome headless. */
function buildPdf(template, pdfName) {
  const html = readFileSync(join(DIR, template), "utf8")
    .replace("{{MATRIKS}}", matrix)
    .replace("{{PROFIL}}", profiles)
    .replace("{{JUMLAH_TRANSAKSI}}", String(tx.length))
    .replace("{{TANGGAL}}", tanggal);
  const built = join(DIR, template.replace(".html", ".build.html"));
  writeFileSync(built, html);
  const out = join(DIR, pdfName);
  const r = spawnSync(browser, ["--headless=new", "--disable-gpu", "--no-pdf-header-footer", `--user-data-dir=${mkdtempSync(join(tmpdir(), "panduan-pdf-"))}`, `--print-to-pdf=${out}`, pathToFileURL(built).href], { stdio: "ignore" });
  if (r.status !== 0 || !existsSync(out)) throw new Error(`Gagal mencetak ${pdfName}`);
  console.log(`PDF dibuat: ${out}`);
}

buildPdf("template.html", "Panduan-Web-ERP.pdf");
buildPdf("alur.html", "Alur-Penggunaan-Web-ERP.pdf");
buildPdf("demo.html", "Naskah-Demo-Integrasi.pdf");
