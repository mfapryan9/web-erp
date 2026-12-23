// Menjalankan 47 langkah "Alur Penggunaan" di browser sambil memotret layarnya ke docs/panduan/shots/alur.
//
//   npm run build && npm start            (web di laptop, .env.local = database DEVELOPMENT yang baru di-reset)
//   node docs/panduan/alur-shots.mjs
//
// PERINGATAN: skrip ini MEMBUAT TRANSAKSI SUNGGUHAN. Hanya berjalan terhadap localhost.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "shots", "alur");
const BASE = process.env.PANDUAN_URL ?? "http://localhost:3000";
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error("Hanya boleh dijalankan terhadap web di localhost (database development).");
mkdirSync(DIR, { recursive: true });

const browser = [
  process.env.BROWSER_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].find((p) => p && existsSync(p));

const port = 9500 + Math.floor(Math.random() * 300);
const proc = spawn(browser, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "alur-"))}`, "about:blank"], { stdio: "ignore" });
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
const js = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;

await send("Page.enable");
await send("Network.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1366, height: 820, deviceScaleFactor: 1.4, mobile: false });

// ---------- helper di dalam halaman ----------
const HELPER = `window.__h = {
  setVal(el, v) {
    const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, String(v));
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  },
  anchorEl(text) {
    const all = [...document.querySelectorAll("main *")].filter((e) => e.children.length === 0 && e.textContent.includes(text));
    return all[0];
  },
  findForm(button, anchor) {
    let forms = [...document.querySelectorAll("main form")];
    if (anchor) {
      const a = this.anchorEl(anchor);
      if (!a) return null;
      forms = forms.filter((f) => f.contains(a) || (a.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING));
    }
    return forms.find((f) => [...f.querySelectorAll("button[type=submit]")].some((b) => b.textContent.trim() === button));
  },
  fill(form, values) {
    for (const [k, v] of Object.entries(values)) {
      const els = [...form.querySelectorAll('[name="' + k + '"]')];
      const vals = Array.isArray(v) ? v : [v];
      vals.forEach((x, i) => {
        const el = els[i];
        if (!el) return;
        if (el.tagName === "SELECT" && ![...el.options].some((o) => o.value === String(x))) {
          const o = [...el.options].find((o) => o.textContent.includes(String(x)));
          this.setVal(el, o ? o.value : x);
        } else this.setVal(el, x);
      });
    }
  },
  submit(button, anchor, values) {
    document.querySelectorAll("form[data-act]").forEach((f) => f.removeAttribute("data-act"));
    const f = this.findForm(button, anchor);
    if (!f) return "NOFORM";
    this.fill(f, values || {});
    f.setAttribute("data-act", "1");
    f.scrollIntoView({ block: "center" });
    [...f.querySelectorAll("button[type=submit]")].find((b) => b.textContent.trim() === button).click();
    return "ok";
  },
  msg() {
    const f = document.querySelector("form[data-act]");
    const m = (f && f.querySelector(".msg-err,.msg-ok")) || document.querySelector("main .msg-err, main .msg-ok");
    return m ? (m.classList.contains("msg-err") ? "MERAH: " : "HIJAU: ") + m.textContent : "";
  },
  scrollTo(text) {
    const el = this.anchorEl(text) || document.querySelector(text);
    if (el) el.scrollIntoView({ block: "center" });
    return !!el;
  },
};`;

async function go(path) {
  // Muat ulang bila halaman gagal (mis. koneksi database terputus sesaat).
  for (let i = 0; i < 4; i++) {
    await send("Page.navigate", { url: BASE + path });
    await wait(2800 + i * 1500);
    const ok = await js("!!document.querySelector('main h1, main h2, form') && !document.body.innerText.includes('Application error')");
    if (ok || path.startsWith("/login")) break;
    console.log(`  (memuat ulang ${path})`);
  }
  await js(HELPER);
}
async function login(user) {
  await send("Network.clearBrowserCookies");
  await go("/login");
  await js(`(() => { const s=(n,v)=>__h.setVal(document.querySelector('input[name='+n+']'),v); s('username','${user}'); s('password','megah123'); document.querySelector('form button').click(); })()`);
  for (let i = 0; i < 40; i++) {
    await wait(300);
    if (!(await js("location.pathname")).startsWith("/login")) break;
  }
  await wait(1500);
  console.log(`— login ${user}`);
}
/** Klik tombol `button` pada form setelah teks `anchor`; isi `values`; konfirmasi dialog jika muncul. */
async function act(label, button, anchor, values, opts = {}) {
  for (let i = 0; i < 4; i++) {
    const m = await actOnce(label, button, anchor, values, opts);
    if (!m.includes("Koneksi ke database terputus")) return m;
    console.log(`  (${label}: koneksi terputus, coba lagi)`);
    await wait(2000);
    await js("location.reload()");
    await wait(3500);
    await js(HELPER);
  }
  throw new Error(`${label}: koneksi database terus gagal`);
}
async function actOnce(label, button, anchor, values, { dialogShot } = {}) {
  let r = "";
  for (let i = 0; i < 4; i++) {
    r = await js(`__h.submit(${JSON.stringify(button)}, ${JSON.stringify(anchor ?? null)}, ${JSON.stringify(values ?? {})})`);
    if (r === "ok") break;
    // Halaman belum termuat sempurna: muat ulang lalu cari form lagi.
    await js("location.reload()");
    await wait(3500 + i * 1500);
    await js(HELPER);
  }
  if (r !== "ok") throw new Error(`${label}: form "${button}" tidak ditemukan`);
  await wait(600);
  if (await js("!!document.querySelector('dialog[open]')")) {
    if (dialogShot) await shot(dialogShot);
    await js("document.querySelector('dialog[open] button:last-child').click()");
  }
  for (let i = 0; i < 40; i++) {
    await wait(400);
    const busy = await js("[...document.querySelectorAll('button')].some(b => b.textContent.includes('Memproses'))");
    if (!busy) break;
  }
  await wait(900);
  await js(HELPER);
  const m = await js("__h.msg()");
  console.log(`  ${label}: ${m || "(tanpa pesan / pindah halaman)"}`);
  return m ?? "";
}
async function shot(name, scroll) {
  if (scroll === "top") await js("window.scrollTo(0,0)");
  else if (scroll) await js(`__h.scrollTo(${JSON.stringify(scroll)})`);
  await wait(500);
  const r = await send("Page.captureScreenshot", { format: "jpeg", quality: 82 });
  writeFileSync(join(DIR, name + ".jpg"), Buffer.from(r.result.data, "base64"));
}
const link = (re) => js(`(() => { const a=[...document.querySelectorAll('main a')].find(a => ${re}.test(a.closest('tr')?.textContent ?? a.textContent)); return a ? a.getAttribute('href') : null; })()`);
const mrpLabel = () => js("[...document.querySelectorAll('main button[type=submit]')].map(b => b.textContent.trim()).find(t => t.startsWith('Jalankan MRP'))");
async function runOps(spkPath, pctSusut, prefix) {
  for (let i = 1; i <= 10; i++) {
    await go(spkPath);
    const has = await js("!!__h.findForm('Konfirmasi operasi')");
    if (!has) break;
    const win = Number(await js("__h.findForm('Konfirmasi operasi').querySelector('[name=weight_in]').value"));
    const stone = Number(await js("__h.findForm('Konfirmasi operasi').querySelector('[name=stone_gr]')?.value || 0"));
    const scrap = Math.round(win * 0.01 * 1000) / 1000;
    const out = Math.round((win + stone - scrap - ((win + stone) * pctSusut) / 100) * 1000) / 1000;
    if (prefix && i === 1) await shot(`${prefix}-form`, "Konfirmasi operasi");
    await act(`operasi ${i}`, "Konfirmasi operasi", null, { weight_out: out, scrap_gr: scrap });
  }
}

// ================= TAHAP 1: persiapan =================
await login("sales");
await go("/master/harga");
await act("1 harga", "Simpan harga", null, { key: "AU:75", price: 1225000 });
await shot("01-harga", "top");

await login("gudang");
await go("/");
await js("document.querySelector('header details, div details')?.setAttribute('open','')");
await shot("02-lonceng", "top");
await go("/mm/stok?t=SC");
await shot("02-stok-rop", "top");
await go("/mm/mr");
await act("3 cek ROP", "Cek reorder point sekarang");
await shot("03-rop", "top");

// ================= TAHAP 2: pengadaan =================
await login("sales");
await go("/mm/pr");
await act("4 sales setujui (ditolak)", "Setujui", "PR-0001");
await shot("04-ditolak", "Transaksi ini hanya");

await login("manager");
await go("/mm/pr");
await act("5 manager setujui", "Setujui", "PR-0001");
await shot("05-pr-disetujui", "top");

await login("purchasing");
await go("/mm/pr");
await act("6 terbitkan PO", "Terbitkan PO", "PR-0001", { vendor_id: "CV Permata Nusantara" });
await go("/mm/po");
await shot("06-po", "top");

await login("gudang");
await go("/mm/gr");
await shot("07-gr-form", "top");
await act("7 GR gagal", "Posting GR", "PO-0002", { qty: 50, carat: 12.5, qc: "FAIL", qc_note: "Warna tidak seragam" });
await shot("07-gr-gagal", "Riwayat goods receipt");
await go("/mm/gr");
await act("8a GR ruby lulus", "Posting GR", "PO-0002", { qty: 50, carat: 12.5, qc: "PASS", qc_note: "Sesuai sampel" });
await go("/mm/gr");
await act("8b GR emas lulus", "Posting GR", "PO-0001", { qty: 100, qc: "PASS", qc_note: "Kadar 99,9% sesuai" });
await shot("08-gr-lulus", "Riwayat goods receipt");

await login("keuangan");
await go("/fi/ap");
await act("9a tagihan selisih", "Cocokkan & posting", "PO-0001", { vendor_inv_no: "INV-LMS-881", amount: 136500000 });
await shot("09-3way-ditahan", "3-way match gagal");
await act("9b tagihan cocok", "Cocokkan & posting", "PO-0001", { vendor_inv_no: "INV-LMS-881", amount: 130000000 });
await go("/fi/ap");
await act("10 bayar", "Bayar", "INV-LMS-881", {}, { dialogShot: "10-bayar-dialog" });
await go("/fi/ap");
await shot("10-hutang-lunas", "Tagihan vendor");

// ================= TAHAP 3: perencanaan =================
await login("ppic");
await go("/pp/mps");
await shot("11-mps", "top");
await act("12 MRP", await mrpLabel());
await shot("12-mrp", "top");
await go("/pp/crp");
await shot("13-crp", "top");

// ================= TAHAP 4: produksi =================
await login("gudang");
await go("/pp/spk?s=PLANNED");
const spkSol = await link("/FG-CIN-AU750-0001/");
await go(spkSol);
await shot("14-spk-planned", "top");
await act("14 release", "Release SPK & issue material");
await go(spkSol);
await shot("14-spk-released", "top");

await login("produksi");
await runOps(spkSol, 0.4, "15-operasi");
await go(spkSol);
await shot("16-menunggu-qc", "Quality control");
await act("17a QC rework", "Simpan hasil QC", null, { result: "REWORK", note: "Poles kurang rata" });
await runOps(spkSol, 0.2);
await go(spkSol);
await act("17b QC lulus", "Simpan hasil QC", null, { result: "PASS", note: "Lolos QC" });
await go(spkSol);
await shot("17-spk-closed", "top");
const snBaru = await js("[...document.querySelectorAll('main a')].map(a=>a.textContent).find(t=>/^SN-\\d+$/.test(t))");
await go(`/cari?q=${snBaru}`);
await shot("18-cari-serial", "top");
await go(`/sd/telusur?sn=${snBaru}`);
await shot("18-riwayat-serial", "top");

// ================= TAHAP 5: penjualan tunai =================
await login("sales");
await go("/sd/so");
await act("19 SO baru", "Buat & isi barang", null, { customer_id: "Pelanggan Umum", location_code: "WH-MKT", so_type: "READY" });
const so1 = await js("location.pathname");
await shot("19-so-draft", "top");
await act("20 scan SN-000003", "Tambah", null, { serial: "SN-000003" });
await shot("20-serial-ditolak", "Serial SN-000003");
await act("21 scan SN-000001", "Tambah", null, { serial: "SN-000001" });
await shot("21-serial-masuk", "top");
await act("22 konfirmasi", "Konfirmasi sales order");
await act("23a kirim", "Posting pengiriman & goods issue", null, { picked: await js("[...document.querySelectorAll('main a')].map(a => a.textContent.trim()).filter(t => /^SN-\\d+$/.test(t)).join('\\n')") });
await go(so1);
await act("23b faktur", "Terbitkan faktur");
await go(so1);
await shot("23-difakturkan", "top");
await act("24 bayar tunai", "Terima pembayaran", null, { method: "TUNAI" });
await go(so1);
await shot("24-lunas", "top");

// ================= TAHAP 6: pesanan khusus =================
await go("/sd/so");
await act("25 SO pesanan", "Buat & isi barang", null, { customer_id: "Toko Emas Sinar Jaya", location_code: "WH-MKT", so_type: "PESANAN" });
const so2 = await js("location.pathname");
await act("26a scan SN-000008", "Tambah", null, { serial: "SN-000008" });
await act("26b pesanan gelang", "Tambah pesanan", null, { material_id: "Gelang Rantai 18K", qty: 1 });
await go(so2);
await shot("26-so-pesanan", "top");
await act("27 konfirmasi", "Konfirmasi sales order");
await go(so2);
await act("28 kirim (ditolak)", "Posting pengiriman & goods issue", null, { picked: "SN-000008" });
await shot("28-kirim-ditolak", "baru 0 dari");

await login("ppic");
await go("/pp/mps");
await act("29 MRP", await mrpLabel());
await go(so2);
const spkGlg = await link("/FG-GLG-AU750-0001/");
await go(spkGlg);
await act("30 release gelang", "Release SPK & issue material");
await go(so2);
await shot("30-status-produksi", "Status produksi pesanan");

await login("produksi");
await runOps(spkGlg, 0.3);
await go(spkGlg);
await act("31 QC lulus", "Simpan hasil QC", null, { result: "PASS", note: "Sesuai pesanan" });

await login("sales");
await go(so2);
await shot("32-produksi-selesai", "Status produksi pesanan");
await act("32a kirim", "Posting pengiriman & goods issue", null, { picked: await js("[...document.querySelectorAll('main a')].map(a => a.textContent.trim()).filter(t => /^SN-\\d+$/.test(t)).join('\\n')") });
await go(so2);
await act("32b faktur", "Terbitkan faktur");
await go(so2);
await shot("32-difakturkan", "top");

await login("keuangan");
await go("/fi/ar");
const inv2 = await js(`(() => { const r=[...document.querySelectorAll('main tr')].find(r=>r.textContent.includes('Toko Emas Sinar Jaya') && r.querySelector('form')); return r ? r.querySelector('.code')?.textContent : null; })()`);
await act("33 bayar sebagian", "Clearing", inv2, { method: "TRANSFER", amount: 5000000 });
await shot("33-piutang", "top");

// ================= TAHAP 7: transfer, retur, opname =================
await login("sales");
await go("/mm/transfer");
await act("34 minta transfer", "Kirim permintaan", null, { material_id: "FG-CIN-AU750-0001", qty: 1, from_loc: "WH-FG", to_loc: "WH-MKT-CB1" });
await login("gudang");
await go("/mm/transfer");
await act("35 jalankan transfer", "Jalankan transfer");
await go("/mm/transfer");
await shot("35-transfer", "top");

await login("sales");
await go("/sd/retur");
await act("36 retur", "Proses retur", null, { serial: "SN-000008", reason: "Ukuran tidak sesuai" }, { dialogShot: "36-retur-dialog" });
await go("/sd/retur");
await shot("36-retur", "top");

await login("gudang");
await go("/mm/opname");
await act("37 opname", "Simpan hasil hitung", null, { lot_code: "LT-000003", counted: "39.5" });
await shot("37-opname", "top");
await login("manager");
await go("/mm/opname");
await act("38 setujui opname", "Setujui");
await go("/mm/opname");
await shot("38-opname-disetujui", "top");

// ================= TAHAP 8: keuangan & laporan =================
await login("keuangan");
await go("/fi/jurnal");
await act("39 jurnal manual", "Posting jurnal", null, { memo: "Sewa toko Desember", acc: ["6102", "1102", "", ""], debit: ["5000000", "", "", ""], credit: ["", "5000000", "", ""] });
await shot("39-jurnal", "top");
await go("/fi/ar");
await shot("40-umur-piutang", "top");
await act("40 lunasi", "Clearing", inv2, { method: "TRANSFER" });
await go("/fi/jurnal?src=PP");
await shot("41-jurnal-pp", "top");
await go("/fi/coa");
await shot("42-neraca-saldo", "Total");
await login("manager");
await go("/fi/laporan");
await shot("43-laporan", "top");
await login("sales");
await go("/sd/laporan");
await shot("44-analisis", "top");
await login("keuangan");
await go("/integrasi");
await shot("45-integrasi", "top");

// ================= TAHAP 9: cek akhir =================
await login("admin");
await go("/");
await shot("46-dashboard", "top");
await js("window.scrollTo(0, 700)");
await shot("46-dashboard-bawah");
await go(spkGlg);
const snGelang = await js("[...document.querySelectorAll('main a')].map(a=>a.textContent).find(t=>/^SN-\\d+$/.test(t))");
await go(`/sd/telusur?sn=${snGelang}`);
await shot("47-jejak-gelang", "top");

ws.close();
proc.kill();
console.log("Selesai. Screenshot di", DIR);
