import "./style.css";
import {
  askAi,
  exportCsvUrl,
  getInsights,
  getProduct,
  importProductsCsv,
  isStaticPages,
  listMovements,
  listProducts,
  updateStock,
} from "./api.js";

const app = document.getElementById("app");
let currentPage = "list";

// On GitHub Pages there is no backend, so show an honest static-demo
// banner instead of letting users discover broken buttons one by one.
if (isStaticPages()) {
  const banner = document.createElement("div");
  banner.className = "max-w-5xl mx-auto px-4 pt-4";
  banner.innerHTML = `<p class="bg-amber-100 border border-amber-300 rounded px-3 py-2 text-sm">Versi GitHub Pages ini demo statis (baca saja, data contoh). Daftar produk dan ringkasan tampil dari data contoh. Update stok dan chat AI butuh backend, jadi sementara nonaktif sampai backend di-deploy.</p>`;
  document.body.insertBefore(banner, app);
}

function setStatus(el, state, text) {
  el.innerHTML = `<p class="text-sm ${state === "error" ? "text-red-600" : "text-slate-500"}">${text}</p>`;
}

// Product names can now come from an uploaded CSV, so anything
// user-supplied is escaped before it reaches innerHTML.
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

// In-web pop-up alert for low stock (advisor note 7, adapted: this
// app is web-based, so the alert is a dismissible toast in the page
// instead of a phone status-bar notification).
let lowStockToastTimer = null;
function showLowStockAlert(message) {
  document.getElementById("low-stock-toast")?.remove();
  if (lowStockToastTimer) clearTimeout(lowStockToastTimer);
  const toast = document.createElement("div");
  toast.id = "low-stock-toast";
  toast.setAttribute("role", "alert");
  toast.className = "fixed bottom-4 right-4 z-50 max-w-sm bg-amber-100 border border-amber-400 text-amber-900 rounded-lg shadow-lg px-4 py-3 flex items-start gap-3";
  toast.innerHTML = `<p class="text-sm flex-1">${escapeHtml(message)}</p>
    <button id="low-stock-toast-close" class="text-sm font-semibold shrink-0" aria-label="Tutup peringatan stok menipis">Tutup</button>`;
  document.body.appendChild(toast);
  const dismiss = () => {
    toast.remove();
    if (lowStockToastTimer) clearTimeout(lowStockToastTimer);
    lowStockToastTimer = null;
  };
  document.getElementById("low-stock-toast-close").addEventListener("click", dismiss);
  lowStockToastTimer = setTimeout(dismiss, 10000);
}

function productCard(p) {
  return `
    <article class="card">
      <h3 class="font-semibold">${escapeHtml(p.name)}</h3>
      <p class="text-sm text-slate-500">${escapeHtml(p.id)} - data contoh</p>
      <p class="mt-2">Harga contoh: Rp ${p.price.toLocaleString("id-ID")}</p>
      <p>Stok: <strong>${p.stock}</strong></p>
      <span class="inline-block mt-2 px-2 py-1 rounded text-xs badge-${escapeHtml(p.availability)}">${escapeHtml(p.availability)}</span>
      <p class="text-sm mt-2">Kanal (label, bukan sinkronisasi): ${escapeHtml(p.channels.join(", "))}</p>
      <button data-detail="${escapeHtml(p.id)}" class="mt-3 bg-slate-900 text-white px-3 py-1 rounded text-sm">Lihat Detail</button>
    </article>`;
}

async function renderList() {
  app.innerHTML = `<h2 class="text-xl font-bold mb-4">Daftar Produk (Data Contoh)</h2>
    <div class="card mb-4 text-sm">
      <p class="font-semibold mb-1">Panduan singkat</p>
      <ol class="list-decimal ml-5 space-y-1 text-slate-600">
        <li>Lihat stok dan harga contoh tiap produk di kartu produk, lalu klik Lihat Detail untuk riwayat pergerakan stok.</li>
        <li>Ubah stok dari halaman detail produk, lalu simpan dan periksa baris statusnya (berhasil atau gagal).</li>
        <li>Import CSV untuk menambah banyak produk contoh sekaligus, atau Export CSV untuk di-upload manual oleh owner di Seller Centre; pilih channel dulu kalau hanya butuh satu channel.</li>
        <li>Tanya soal produk, stok, atau harga di halaman Chat AI; jawaban memakai data contoh dan status Generative AI-nya tampil di bawah jawaban.</li>
        <li>Lihat ringkasan bisnis dan forecast 7 hari di halaman Insights.</li>
      </ol>
    </div>
    <div class="card mb-4 flex flex-wrap gap-2 items-center">
      <span class="text-sm font-semibold">Export CSV (upload manual):</span>
      <select id="export-channel" class="border rounded px-2 py-1 text-sm">
        <option value="">Semua channel</option>
        <option>Shopee</option><option>Tokopedia</option><option>Carousell</option>
      </select>
      <button id="export-csv" class="bg-slate-900 text-white px-3 py-1 rounded text-sm">Export CSV</button>
      <span class="text-xs text-slate-500">File CSV stok dan harga dari data induk, untuk di-upload manual oleh owner di Seller Centre (bukan sinkronisasi otomatis). Periksa kolom di Seller Centre sebelum mass upload pertama.</span>
    </div>
    <div class="card mb-4 flex flex-wrap gap-2 items-center">
      <span class="text-sm font-semibold">Import CSV (produk massal):</span>
      <input id="import-file" type="file" accept=".csv,text/csv" class="text-sm" />
      <button id="import-csv" class="bg-slate-900 text-white px-3 py-1 rounded text-sm">Import CSV</button>
      <span class="text-xs text-slate-500">Format kolom sama dengan export: product_id, sku, product_name, price_idr, stock, channel, data_label. Baris tidak valid dilewati dan alasannya ditampilkan; produk hasil import tetap berlabel contoh.</span>
      <div id="import-result" class="w-full"></div>
    </div>
    <div id="status"></div><div id="grid" class="product-grid mt-4"></div>`;
  document.getElementById("export-csv").addEventListener("click", () => {
    if (isStaticPages()) {
      setStatus(document.getElementById("status"), "error", "Export CSV butuh backend, jadi nonaktif di demo statis GitHub Pages.");
      return;
    }
    const channel = document.getElementById("export-channel").value;
    window.open(exportCsvUrl(channel), "_blank");
  });
  document.getElementById("import-csv").addEventListener("click", async () => {
    const resultBox = document.getElementById("import-result");
    if (isStaticPages()) {
      resultBox.innerHTML = `<p class="text-sm text-red-600">Import CSV butuh backend, jadi nonaktif di demo statis GitHub Pages.</p>`;
      return;
    }
    const file = document.getElementById("import-file").files[0];
    if (!file) {
      resultBox.innerHTML = `<p class="text-sm text-red-600">Pilih file CSV dulu, lalu klik Import CSV.</p>`;
      return;
    }
    resultBox.innerHTML = `<p class="text-sm text-slate-500">Mengimpor ${escapeHtml(file.name)}...</p>`;
    try {
      const result = await importProductsCsv(await file.text());
      const firstErrors = (result.errors || []).slice(0, 5)
        .map((e) => `<li>Baris ${e.row}: ${escapeHtml(e.reason)}</li>`)
        .join("");
      resultBox.innerHTML = `
        <p class="text-sm">Import selesai: ${result.imported_count} produk contoh ditambahkan, ${result.skipped_count} baris dilewati.</p>
        ${firstErrors ? `<ul class="text-sm text-red-600 list-disc ml-5 mt-1">${firstErrors}</ul>` : ""}`;
      await loadProducts();
    } catch (err) {
      const msg = err.response?.data?.message || "Import CSV gagal. Periksa format file lalu coba lagi.";
      resultBox.innerHTML = `<p class="text-sm text-red-600">Gagal: ${escapeHtml(msg)}</p>`;
    }
  });
  await loadProducts();
}

async function loadProducts() {
  const status = document.getElementById("status");
  setStatus(status, "loading", "Memuat produk...");
  try {
    const products = await listProducts();
    setStatus(status, "success", `${products.length} produk contoh dimuat.`);
    document.getElementById("grid").innerHTML = products.map(productCard).join("");
    document.querySelectorAll("[data-detail]").forEach((btn) => {
      btn.addEventListener("click", () => renderDetail(btn.dataset.detail));
    });
    const lowStock = products.filter((p) => p.stock <= 5);
    if (lowStock.length > 0) {
      showLowStockAlert(`Peringatan stok menipis: ${lowStock.length} produk contoh stoknya menipis atau habis (stok 5 atau kurang). Periksa daftar produk atau halaman Insights.`);
    }
  } catch {
    // The old message said "pastikan backend berjalan di port 3001",
    // which is only true when running locally. On the live site the
    // backend is a free-tier container that sleeps when idle, so the
    // honest fix is: check the connection, wait a moment if it is
    // waking up, then retry.
    setStatus(status, "error", "Gagal memuat produk. Backend tidak bisa dihubungi. Kalau jalan lokal, pastikan backend berjalan; kalau di situs live, backend mungkin sedang tidur, tunggu sebentar lalu coba lagi.");
    const retry = document.createElement("button");
    retry.textContent = "Coba lagi";
    retry.className = "mt-2 bg-slate-900 text-white px-3 py-1 rounded text-sm";
    retry.addEventListener("click", () => renderList());
    status.appendChild(retry);
  }
}

async function renderDetail(id) {
  app.innerHTML = `<button id="back" class="text-sm underline mb-4">Kembali ke daftar</button>
    <div id="status"></div><div id="detail"></div>`;
  document.getElementById("back").addEventListener("click", () => renderList());
  const status = document.getElementById("status");
  setStatus(status, "loading", "Memuat detail...");
  try {
    const p = await getProduct(id);
    const movements = await listMovements(id);
    setStatus(status, "success", "Detail produk berhasil dimuat.");
    document.getElementById("detail").innerHTML = `
      <div class="card">
        <h2 class="text-xl font-bold">${p.name}</h2>
        <p>ID: ${p.id} | Harga contoh: Rp ${p.price.toLocaleString("id-ID")} | Stok: ${p.stock} | ${p.availability}</p>
        <p class="mt-2">Kanal (label): ${p.channels.join(", ")}</p>
        <h3 class="font-semibold mt-4">Riwayat stok (contoh)</h3>
        <ul class="text-sm mt-2">${movements.map((m) => `<li>${m.created_at} - ${m.type} ${m.quantity} (${m.note || "-"})</li>`).join("") || "<li>Belum ada riwayat.</li>"}</ul>
      </div>`;
  } catch {
    setStatus(status, "error", "Gagal memuat detail produk.");
  }
}

async function renderStock() {
  app.innerHTML = `<h2 class="text-xl font-bold mb-4">Update Stok</h2>
    <form id="stock-form" class="card flex flex-col gap-3 max-w-md">
      <label>Product ID <input name="id" required class="border rounded px-2 py-1 w-full" placeholder="DUMMY-001" /></label>
      <label>Jenis <select name="type" class="border rounded px-2 py-1 w-full"><option value="in">Masuk</option><option value="out">Keluar</option></select></label>
      <label>Jumlah <input name="quantity" type="number" min="1" required class="border rounded px-2 py-1 w-full" /></label>
      <label>Catatan <input name="note" class="border rounded px-2 py-1 w-full" placeholder="opsional" /></label>
      <button class="bg-slate-900 text-white px-3 py-2 rounded">Simpan</button>
    </form><div id="status" class="mt-4"></div>`;
  const status = document.getElementById("status");
  document.getElementById("stock-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    setStatus(status, "loading", "Menyimpan...");
    try {
      const result = await updateStock(form.get("id"), {
        type: form.get("type"),
        quantity: Number(form.get("quantity")),
        note: form.get("note"),
      });
      setStatus(status, "success", `Berhasil. Stok baru ${result.product.name}: ${result.product.stock} (${result.product.availability}).`);
      if (result.product.stock <= 5) {
        showLowStockAlert(`Peringatan stok menipis: ${result.product.name} stoknya tinggal ${result.product.stock} (${result.product.availability}). Pertimbangkan restock data contoh ini.`);
      }
    } catch (err) {
      const msg = err.response?.data?.message || "Gagal menyimpan update stok.";
      setStatus(status, "error", `Gagal: ${msg}${isStaticPages() ? " Di GitHub Pages, fitur ini nonaktif karena backend belum di-deploy." : ""}`);
    }
  });
}

async function renderChat() {
  app.innerHTML = `<h2 class="text-xl font-bold mb-4">Chat AI (lewat Backend)</h2>
    <p class="text-sm text-slate-500 mb-4">Chat ini memanggil backend, bukan layanan Gen AI secara langsung. Jawaban memakai data contoh.</p>
    <form id="chat-form" class="card flex gap-2">
      <input name="message" required class="border rounded px-2 py-1 flex-1" placeholder="Tanya soal produk contoh, stok contoh, atau harga contoh..." />
      <button class="bg-slate-900 text-white px-3 py-1 rounded">Kirim</button>
    </form><div id="chat-status" class="mt-4"></div><div id="chat-answer" class="card mt-4 hidden"></div>`;
  const status = document.getElementById("chat-status");
  const answerBox = document.getElementById("chat-answer");
  document.getElementById("chat-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const message = new FormData(e.target).get("message");
    setStatus(status, "loading", "Menghubungi layanan AI lewat backend...");
    answerBox.classList.add("hidden");
    try {
      const result = await askAi(message);
      setStatus(status, "success", `Berhasil. Intent: ${result.intent ?? "-"} | Rute: ${result.route} | Generative AI: ${result.generative_ai}`);
      answerBox.textContent = result.answer;
      answerBox.classList.remove("hidden");
    } catch (err) {
      const msg = err.response?.data?.message || "Layanan AI tidak tersedia.";
      setStatus(status, "error", `Gagal: ${msg}${isStaticPages() ? " Di GitHub Pages, fitur ini nonaktif karena backend belum di-deploy." : ""}`);
    }
  });
}

async function renderInsights() {
  app.innerHTML = `<h2 class="text-xl font-bold mb-4">Ringkasan Bisnis (Data Contoh)</h2><div id="status"></div><div id="insights"></div>`;
  const status = document.getElementById("status");
  setStatus(status, "loading", "Memuat ringkasan...");
  try {
    const d = await getInsights();
    setStatus(status, "success", "Ringkasan berhasil dimuat.");
    // Phase 1: Data Science section, served by GET /api/v1/insights
    // from the Data Science dummy outputs. Every figure is labelled
    // dummy; when the outputs are missing the backend returns
    // data_science: null and a note, shown below instead of crashing.
    // Forecast section (Data Science): 7-day unit forecast per product.
    // Shown only when the backend serves data_science.forecast_model;
    // otherwise a clear note is shown and nothing crashes.
    let forecastHtml = `<p class="text-sm mt-2">Forecast belum tersedia (forecast_model.json belum ada di output Data Science).</p>`;
    if (d.data_science && d.data_science.forecast_model) {
      const f = d.data_science.forecast_model;
      const modelRows = (f.models || [])
        .map((mo) => `<tr class="border-t"><td class="px-2 py-1">${mo.name}</td><td class="px-2 py-1">${mo.mae ?? "-"}</td><td class="px-2 py-1">${mo.rmse ?? "-"}</td><td class="px-2 py-1">${mo.r2 ?? "-"}</td><td class="px-2 py-1 text-xs">${mo.notes || ""}</td></tr>`)
        .join("");
      const forecastRows = (f.forecast || [])
        .map((row) => `<tr class="border-t"><td class="px-2 py-1">${row.product_id}</td><td class="px-2 py-1">${row.product_name || "-"}</td><td class="px-2 py-1">${row.forecast_units_next_7d ?? "-"}</td><td class="px-2 py-1">${row.recent_30d_units ?? "-"}</td><td class="px-2 py-1">${row.stock_dummy ?? "-"}</td><td class="px-2 py-1">${row.low_stock_flag ? "Ya" : "Tidak"}</td></tr>`)
        .join("");
      forecastHtml = `
        <h3 class="font-semibold mt-4">Dashboard Data Science: Forecast 7 Hari (Data Dummy)</h3>
        <p class="text-sm">Model terpilih: ${f.selected_model || "-"} | Horizon: ${f.horizon_days ?? 7} hari | Split: ${f.split || "-"}</p>
        <p class="text-sm">Perbandingan baseline: ${f.baseline_comparison || "-"}</p>
        <h4 class="font-semibold mt-3">Perbandingan model (dummy)</h4>
        <table class="text-sm mt-1 w-full"><thead><tr class="text-left"><th class="px-2 py-1">Model</th><th class="px-2 py-1">MAE</th><th class="px-2 py-1">RMSE</th><th class="px-2 py-1">R2</th><th class="px-2 py-1">Catatan</th></tr></thead><tbody>${modelRows || `<tr><td class="px-2 py-1" colspan="5">Belum ada model.</td></tr>`}</tbody></table>
        <h4 class="font-semibold mt-3">Forecast unit 7 hari ke depan per produk (dummy)</h4>
        <table class="text-sm mt-1 w-full"><thead><tr class="text-left"><th class="px-2 py-1">Product ID</th><th class="px-2 py-1">Produk</th><th class="px-2 py-1">Forecast 7 hari</th><th class="px-2 py-1">Unit 30 hari terakhir</th><th class="px-2 py-1">Stok dummy</th><th class="px-2 py-1">Stok menipis</th></tr></thead><tbody>${forecastRows || `<tr><td class="px-2 py-1" colspan="6">Belum ada forecast.</td></tr>`}</tbody></table>
        <p class="text-sm text-slate-500 mt-2">${f.limitation || "Forecast ini hanya demo pada data dummy, bukan rekomendasi restock."}</p>`;
    }
    let dsHtml = `<h3 class="font-semibold mt-4">Dashboard Data Science</h3><p class="text-sm mt-2">${d.data_science_note || "Bagian Data Science tidak tersedia."}</p>`;
    if (d.data_science) {
      const s = d.data_science.business_summary;
      const m = d.data_science.baseline_model;
      const byChannel = Object.entries(s.units_by_channel_dummy || {})
        .map(([channel, units]) => `<li>${channel}: ${units} unit dummy</li>`)
        .join("");
      const finalStock = Object.entries(s.final_stock_dummy || {})
        .map(([id, stock]) => `<li>${id}: stok akhir dummy ${stock}</li>`)
        .join("");
      dsHtml = `
        <h3 class="font-semibold mt-4">Analisis Data Science (Data Dummy)</h3>
        <p>Total unit dummy terjual: ${s.total_units_sold_dummy}</p>
        <p>Total revenue dummy: Rp ${(s.total_revenue_dummy_idr || 0).toLocaleString("id-ID")}</p>
        <p>Baris stok menipis dummy (stock_end &lt;= 5): ${s.low_stock_rows_dummy} dari ${s.rows} baris</p>
        <h4 class="font-semibold mt-3">Unit dummy per kanal</h4>
        <ul class="text-sm mt-1">${byChannel}</ul>
        <h4 class="font-semibold mt-3">Stok akhir dummy</h4>
        <ul class="text-sm mt-1">${finalStock}</ul>
        <h3 class="font-semibold mt-4">Model baseline low-stock (Data Dummy)</h3>
        <p>Accuracy test dummy: ${m.accuracy} | Macro F1 test dummy: ${m.macro_f1}</p>
        <p class="text-sm">Split: ${m.split} | Train ${m.train_rows} baris, test ${m.test_rows} baris.</p>
        <p class="text-sm text-slate-500">${m.limitation || "Angka ini hanya demo pipeline pada data dummy, bukan forecast untuk ditindaklanjuti."}</p>
        ${forecastHtml}`;
    }
    document.getElementById("insights").innerHTML = `
      <div class="card">
        <p>Total produk contoh: ${d.total_products}</p>
        <p>Total stok contoh: ${d.total_stock}</p>
        <p>Produk stok menipis/habis: ${d.low_stock_count}</p>
        <ul class="text-sm mt-2">${d.low_stock_products.map((p) => `<li>${p.name} - stok ${p.stock}</li>`).join("")}</ul>
        ${dsHtml}
      </div>`;
  } catch {
    setStatus(status, "error", "Gagal memuat ringkasan.");
  }
}

const pages = { list: renderList, stock: renderStock, chat: renderChat, insights: renderInsights };

document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    currentPage = btn.dataset.page;
    pages[currentPage]();
  });
});

renderList();
