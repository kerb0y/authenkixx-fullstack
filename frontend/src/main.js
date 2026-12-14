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

const availabilityLabels = { tersedia: "Tersedia", menipis: "Menipis", habis: "Habis" };
function availabilityLabel(value) {
  return availabilityLabels[value] || value;
}
function availabilityBadgeClass(value) {
  const known = availabilityLabels[value] ? value : "tersedia";
  return `inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold badge-${known}`;
}

// Products already loaded from the backend; search and filters work
// on this list client-side, so typing does not refetch anything.
let loadedProducts = [];

// The grid shows one page of products at a time instead of all 120
// at once, which made scrolling endless (teammate feedback).
const PAGE_SIZE = 12;
let currentProductPage = 1;

const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Stock editor used on the product card and the detail view, so the
// owner never has to type a Product ID by hand. The input is
// prefilled with the current stock; saving sends the difference to
// the existing POST /products/:id/stock endpoint (type in/out plus
// quantity), which recomputes availability on the backend.
function stockEditorHtml(p) {
  return `
      <div class="flex gap-2 items-end">
        <label class="text-xs font-medium text-slate-500 flex-1">Stok baru
          <input data-stock-input type="number" min="0" step="1" value="${p.stock}" class="border border-slate-300 rounded-lg px-2.5 py-1.5 w-full mt-1 text-sm text-slate-900" />
        </label>
        <button data-stock-save="${escapeHtml(p.id)}" class="bg-slate-900 text-white px-3 py-1.5 rounded-lg text-sm font-medium shrink-0 whitespace-nowrap">Simpan Stok</button>
      </div>
      <div data-stock-status class="text-sm mt-2" aria-live="polite"></div>`;
}

async function handleStockSave({ product, input, statusEl, button, onSaved }) {
  const showMessage = (className, text) => {
    statusEl.className = `text-sm mt-2 ${className}`;
    statusEl.textContent = text;
  };
  const raw = input.value.trim();
  const newStock = Number(raw);
  if (raw === "" || !Number.isInteger(newStock) || newStock < 0) {
    showMessage("text-red-600", "Stok baru harus angka bulat 0 atau lebih.");
    return;
  }
  if (isStaticPages()) {
    showMessage("text-red-600", "Update stok butuh backend, jadi nonaktif di demo statis GitHub Pages.");
    return;
  }
  if (newStock === product.stock) {
    showMessage("text-slate-500", `Stok tidak berubah, masih ${product.stock}.`);
    return;
  }
  const diff = newStock - product.stock;
  const oldButtonText = button.textContent;
  button.disabled = true;
  button.textContent = "Menyimpan...";
  showMessage("text-slate-500", "Menyimpan stok baru...");
  try {
    const result = await updateStock(product.id, {
      type: diff > 0 ? "in" : "out",
      quantity: Math.abs(diff),
      note: "Penyesuaian stok dari aplikasi (data contoh)",
    });
    const updated = result.product;
    Object.assign(product, updated);
    const idx = loadedProducts.findIndex((item) => item.id === updated.id);
    if (idx >= 0) loadedProducts[idx] = product;
    input.value = updated.stock;
    if (onSaved) onSaved(updated);
    showMessage("text-green-700", `Berhasil. Stok ${updated.name} sekarang ${updated.stock} (${availabilityLabel(updated.availability)}).`);
    if (updated.stock <= 5) {
      showLowStockAlert(`Peringatan stok menipis: ${updated.name} stoknya tinggal ${updated.stock} (${updated.availability}). Pertimbangkan restock data contoh ini.`);
    }
  } catch (err) {
    const msg = err.response?.data?.message || "Gagal menyimpan update stok.";
    showMessage("text-red-600", `Gagal: ${msg}`);
  } finally {
    button.disabled = false;
    button.textContent = oldButtonText;
  }
}

function productCard(p) {
  return `
    <article class="card product-card" data-product-card="${escapeHtml(p.id)}">
      <h3 class="text-base font-semibold leading-snug text-slate-900">${escapeHtml(p.name)}</h3>
      <p class="text-xs text-slate-400 mt-1">SKU: ${escapeHtml(p.sku || p.id)} · data contoh</p>
      <div class="mt-4 flex items-end justify-between gap-3">
        <p>
          <span class="block text-xs font-medium text-slate-500">Harga contoh</span>
          <span class="block text-lg font-bold leading-tight text-slate-900">Rp ${p.price.toLocaleString("id-ID")}</span>
        </p>
        <p class="text-right">
          <span class="block text-xs font-medium text-slate-500">Stok</span>
          <strong data-stock-value class="block text-lg font-bold leading-tight text-slate-900">${p.stock}</strong>
        </p>
      </div>
      <div class="mt-3 flex items-center gap-2 flex-wrap">
        <span data-availability-badge class="${availabilityBadgeClass(p.availability)}">${escapeHtml(availabilityLabel(p.availability))}</span>
        <span class="text-xs text-slate-500">Kanal (label, bukan sinkronisasi): ${escapeHtml(p.channels.join(", "))}</span>
      </div>
      <div class="mt-auto pt-4">
        <div class="border-t border-slate-100 pt-3">
          ${stockEditorHtml(p)}
          <button data-detail="${escapeHtml(p.id)}" class="mt-3 w-full bg-slate-100 text-slate-900 px-3 py-1.5 rounded-lg text-sm font-medium hover:bg-slate-200">Lihat Detail</button>
        </div>
      </div>
    </article>`;
}

// Page numbers for the pagination controls, compacted with an
// ellipsis when there are many pages so the controls still fit a
// phone screen (120 products at 12 per page is 10 pages).
function pageWindow(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const wanted = [1, total, current - 1, current, current + 1]
    .filter((page, index, all) => page >= 1 && page <= total && all.indexOf(page) === index)
    .sort((a, b) => a - b);
  const windowPages = [];
  wanted.forEach((page, index) => {
    if (index > 0 && page - wanted[index - 1] > 1) windowPages.push("…");
    windowPages.push(page);
  });
  return windowPages;
}

function renderPagination(totalPages) {
  const container = document.getElementById("pagination");
  if (!container) return;
  if (totalPages <= 1) {
    container.innerHTML = "";
    return;
  }
  const pageButton = (page) => `
    <button type="button" data-page-nav="${page}" ${page === currentProductPage ? 'aria-current="page"' : ""}
      class="pagination-btn ${page === currentProductPage ? "is-active" : ""}"
      aria-label="Ke halaman ${page}">${page}</button>`;
  container.innerHTML = `
    <nav aria-label="Halaman daftar produk" class="flex flex-wrap items-center justify-center gap-1.5 mt-6">
      <button type="button" data-page-nav="prev" class="pagination-btn pagination-step" ${currentProductPage === 1 ? "disabled" : ""}>Sebelumnya</button>
      ${pageWindow(currentProductPage, totalPages)
        .map((page) => (page === "…" ? `<span class="px-1 text-slate-400" aria-hidden="true">…</span>` : pageButton(page)))
        .join("")}
      <button type="button" data-page-nav="next" class="pagination-btn pagination-step" ${currentProductPage === totalPages ? "disabled" : ""}>Berikutnya</button>
    </nav>
    <p class="text-center text-xs text-slate-500 mt-2">Halaman ${currentProductPage} dari ${totalPages}</p>`;
}

// Search (name and SKU), channel filter, and availability filter
// compose: a product must match all three to stay visible. The
// result is paginated 12 at a time; changing the search or any
// filter goes back to page 1.
function applyProductFilters({ resetPage = false, scrollToGrid = false } = {}) {
  const grid = document.getElementById("grid");
  if (!grid) return;
  if (resetPage) currentProductPage = 1;
  const query = (document.getElementById("filter-search")?.value || "").trim().toLowerCase();
  const channel = document.getElementById("filter-channel")?.value || "";
  const availability = document.getElementById("filter-availability")?.value || "";
  const filtered = loadedProducts.filter((p) => {
    const haystack = [p.name, p.id, p.sku].filter(Boolean).join(" ").toLowerCase();
    return (
      (!query || haystack.includes(query)) &&
      (!channel || (p.channels || []).includes(channel)) &&
      (!availability || p.availability === availability)
    );
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  currentProductPage = Math.min(Math.max(1, currentProductPage), totalPages);
  const startIndex = (currentProductPage - 1) * PAGE_SIZE;
  const visible = filtered.slice(startIndex, startIndex + PAGE_SIZE);
  const countEl = document.getElementById("filter-count");
  if (countEl) {
    if (filtered.length === 0) {
      countEl.textContent = `Menampilkan 0 dari ${loadedProducts.length} produk contoh.`;
    } else if (filtered.length === loadedProducts.length) {
      countEl.textContent = `Menampilkan ${startIndex + 1}-${startIndex + visible.length} dari ${filtered.length} produk contoh.`;
    } else {
      countEl.textContent = `Menampilkan ${startIndex + 1}-${startIndex + visible.length} dari ${filtered.length} produk contoh yang cocok dengan filter (total ${loadedProducts.length} produk).`;
    }
  }
  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="card" style="grid-column: 1 / -1">
        <p class="font-semibold">Tidak ada produk contoh yang cocok.</p>
        <p class="text-sm text-slate-500 mt-1">Coba ubah kata kunci pencarian, atau pilih Semua kanal dan Semua status.</p>
      </div>`;
    renderPagination(1);
    return;
  }
  grid.innerHTML = visible.map(productCard).join("");
  renderPagination(totalPages);
  if (scrollToGrid) {
    grid.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  }
  document.querySelectorAll("[data-detail]").forEach((btn) => {
    btn.addEventListener("click", () => renderDetail(btn.dataset.detail));
  });
  document.querySelectorAll("[data-stock-save]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const card = btn.closest("[data-product-card]");
      const product = loadedProducts.find((p) => String(p.id) === btn.dataset.stockSave);
      if (!card || !product) return;
      handleStockSave({
        product,
        input: card.querySelector("[data-stock-input]"),
        statusEl: card.querySelector("[data-stock-status]"),
        button: btn,
        onSaved: (updated) => {
          card.querySelector("[data-stock-value]").textContent = updated.stock;
          const badge = card.querySelector("[data-availability-badge]");
          badge.textContent = availabilityLabel(updated.availability);
          badge.className = availabilityBadgeClass(updated.availability);
        },
      });
    });
  });
}

async function renderList() {
  currentProductPage = 1;
  app.innerHTML = `<h2 class="text-xl font-bold mb-4">Daftar Produk (Data Contoh)</h2>
    <div class="card mb-4 text-sm guide-card">
      <button type="button" id="guide-toggle" class="guide-toggle" aria-expanded="false" aria-controls="guide-body">
        <span class="font-semibold text-slate-900">Panduan singkat</span>
        <span class="flex items-center gap-2">
          <span class="text-xs text-slate-400">5 langkah, klik untuk membuka</span>
          <svg class="guide-chevron" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </span>
      </button>
      <div id="guide-body" class="guide-body">
        <div class="guide-body-inner">
          <ol class="list-decimal ml-5 space-y-2 leading-relaxed text-slate-600 pt-3">
            <li>Cari produk lewat kotak pencarian atau filter kanal dan status stok, lalu klik Lihat Detail untuk riwayat pergerakan stok.</li>
            <li>Ubah stok langsung di kartu produk atau halaman detail: isi stok baru, klik Simpan Stok, lalu periksa pesan berhasil atau gagalnya.</li>
            <li>Import CSV untuk menambah banyak produk contoh sekaligus, atau Export CSV untuk di-upload manual oleh owner di Seller Centre; pilih channel dulu kalau hanya butuh satu channel.</li>
            <li>Tanya soal produk, stok, atau harga di halaman Chat AI; jawaban memakai data contoh dan status Generative AI-nya tampil di bawah jawaban.</li>
            <li>Lihat ringkasan bisnis dan forecast 7 hari di halaman Insights.</li>
          </ol>
        </div>
      </div>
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
    <div class="card mb-4">
      <div class="flex flex-wrap gap-3 items-end">
        <label class="text-sm flex-1" style="min-width: 12rem">Cari produk
          <input id="filter-search" type="search" placeholder="Nama produk atau SKU, contoh: Air Force atau NK-DUMMY-001" class="border rounded px-2 py-1 w-full mt-1" />
        </label>
        <label class="text-sm">Kanal
          <select id="filter-channel" class="border rounded px-2 py-1 w-full mt-1">
            <option value="">Semua kanal</option>
            <option>Shopee</option><option>Tokopedia</option><option>Carousell</option>
          </select>
        </label>
        <label class="text-sm">Status stok
          <select id="filter-availability" class="border rounded px-2 py-1 w-full mt-1">
            <option value="">Semua status</option>
            <option value="tersedia">Tersedia</option>
            <option value="menipis">Menipis</option>
            <option value="habis">Habis</option>
          </select>
        </label>
        <button id="filter-reset" class="bg-slate-200 text-slate-900 px-3 py-1 rounded text-sm">Reset filter</button>
      </div>
      <p id="filter-count" class="text-sm text-slate-500 mt-2" aria-live="polite"></p>
    </div>
    <div id="status"></div><div id="grid" class="product-grid mt-4"></div><div id="pagination"></div>`;
  const guideToggle = document.getElementById("guide-toggle");
  guideToggle.addEventListener("click", () => {
    const body = document.getElementById("guide-body");
    const isOpen = body.classList.toggle("is-open");
    guideToggle.setAttribute("aria-expanded", String(isOpen));
    guideToggle.classList.toggle("is-open", isOpen);
  });
  const refilterFromFirstPage = () => applyProductFilters({ resetPage: true });
  document.getElementById("filter-search").addEventListener("input", refilterFromFirstPage);
  document.getElementById("filter-channel").addEventListener("change", refilterFromFirstPage);
  document.getElementById("filter-availability").addEventListener("change", refilterFromFirstPage);
  document.getElementById("filter-reset").addEventListener("click", () => {
    document.getElementById("filter-search").value = "";
    document.getElementById("filter-channel").value = "";
    document.getElementById("filter-availability").value = "";
    applyProductFilters({ resetPage: true });
  });
  document.getElementById("pagination").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-page-nav]");
    if (!btn || btn.disabled) return;
    const target = btn.dataset.pageNav;
    if (target === "prev") currentProductPage -= 1;
    else if (target === "next") currentProductPage += 1;
    else currentProductPage = Number(target);
    applyProductFilters({ scrollToGrid: true });
  });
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
    loadedProducts = products;
    setStatus(status, "success", `${products.length} produk contoh dimuat.`);
    applyProductFilters({ resetPage: true });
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
    const movementListHtml = (items) =>
      items.map((m) => `<li>${escapeHtml(m.created_at)} - ${escapeHtml(m.type)} ${m.quantity} (${escapeHtml(m.note || "-")})</li>`).join("") || "<li>Belum ada riwayat.</li>";
    document.getElementById("detail").innerHTML = `
      <div class="card product-card" data-product-card="${escapeHtml(p.id)}">
        <h2 class="text-xl font-bold leading-snug text-slate-900">${escapeHtml(p.name)}</h2>
        <p class="text-xs text-slate-400 mt-1">SKU: ${escapeHtml(p.sku || p.id)} · data contoh</p>
        <div class="mt-4 flex items-end gap-8">
          <p>
            <span class="block text-xs font-medium text-slate-500">Harga contoh</span>
            <span class="block text-lg font-bold leading-tight text-slate-900">Rp ${p.price.toLocaleString("id-ID")}</span>
          </p>
          <p>
            <span class="block text-xs font-medium text-slate-500">Stok</span>
            <strong data-stock-value class="block text-lg font-bold leading-tight text-slate-900">${p.stock}</strong>
          </p>
        </div>
        <div class="mt-3 flex items-center gap-2 flex-wrap">
          <span data-availability-badge class="${availabilityBadgeClass(p.availability)}">${escapeHtml(availabilityLabel(p.availability))}</span>
          <span class="text-xs text-slate-500">Kanal (label, bukan sinkronisasi): ${escapeHtml(p.channels.join(", "))}</span>
        </div>
        <div class="max-w-md mt-4 border-t border-slate-100 pt-3">${stockEditorHtml(p)}</div>
        <h3 class="font-semibold mt-6">Riwayat stok (contoh)</h3>
        <ul id="movement-list" class="text-sm mt-2 space-y-1 leading-relaxed text-slate-600">${movementListHtml(movements)}</ul>
      </div>`;
    const card = document.querySelector("[data-product-card]");
    card.querySelector("[data-stock-save]").addEventListener("click", (e) => {
      handleStockSave({
        product: p,
        input: card.querySelector("[data-stock-input]"),
        statusEl: card.querySelector("[data-stock-status]"),
        button: e.currentTarget,
        onSaved: async (updated) => {
          card.querySelector("[data-stock-value]").textContent = updated.stock;
          const badge = card.querySelector("[data-availability-badge]");
          badge.textContent = availabilityLabel(updated.availability);
          badge.className = availabilityBadgeClass(updated.availability);
          try {
            document.getElementById("movement-list").innerHTML = movementListHtml(await listMovements(updated.id));
          } catch {
            // The save itself already succeeded; a stale movement
            // list is refreshed on the next visit to this page.
          }
        },
      });
    });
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

// Ringkasan visuals, plain CSS bars only (no chart library). Every
// number comes from the insights payload and stays labelled contoh.
const channelBarColors = { Shopee: "#ee4d2d", Tokopedia: "#03ac0e", Carousell: "#e11d48" };

function horizontalBars(entries, colorFor, labelWidthClass = "w-24") {
  const max = Math.max(...entries.map(([, value]) => value), 1);
  return entries
    .map(([label, value]) => `
      <div class="flex items-center gap-3">
        <span class="${labelWidthClass} shrink-0 text-sm text-slate-600 truncate">${escapeHtml(label)}</span>
        <div class="flex-1 h-5 bg-slate-100 rounded-full overflow-hidden">
          <div class="bar-fill h-full rounded-full" style="width: ${Math.max(2, (value / max) * 100).toFixed(1)}%; background: ${colorFor(label)}"></div>
        </div>
        <span class="w-16 shrink-0 text-right text-sm font-semibold text-slate-900">${value.toLocaleString("id-ID")}</span>
      </div>`)
    .join("");
}

function availabilityVisual(byAvailability) {
  const segments = [
    { key: "tersedia", label: "Tersedia", color: "#22c55e" },
    { key: "menipis", label: "Menipis", color: "#f59e0b" },
    { key: "habis", label: "Habis", color: "#ef4444" },
  ].map((segment) => ({ ...segment, count: byAvailability?.[segment.key] ?? 0 }));
  const total = segments.reduce((sum, segment) => sum + segment.count, 0) || 1;
  const bar = segments
    .filter((segment) => segment.count > 0)
    .map((segment) => `<div class="bar-fill h-full" title="${segment.label}: ${segment.count} produk contoh" style="width: ${((segment.count / total) * 100).toFixed(1)}%; background: ${segment.color}"></div>`)
    .join("");
  const legend = segments
    .map((segment) => `
      <li class="flex items-center gap-2 text-sm">
        <span class="w-3 h-3 rounded-full shrink-0" style="background: ${segment.color}"></span>
        <span class="text-slate-600">${segment.label}</span>
        <span class="ml-auto font-semibold text-slate-900">${segment.count} produk</span>
        <span class="w-14 text-right text-slate-500">${((segment.count / total) * 100).toFixed(1).replace(".", ",")}%</span>
      </li>`)
    .join("");
  return `
    <div class="flex h-6 rounded-full overflow-hidden bg-slate-100" role="img" aria-label="Proporsi ketersediaan stok contoh: ${segments.map((s) => `${s.label} ${s.count}`).join(", ")}">${bar}</div>
    <ul class="mt-4 space-y-2">${legend}</ul>`;
}

function lowStockRows(products) {
  return [...products]
    .sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name))
    .map((p) => {
      const color = p.stock === 0 ? "#ef4444" : p.stock <= 2 ? "#f97316" : "#f59e0b";
      const chipClass = p.stock === 0 ? "badge-habis" : "badge-menipis";
      const chipText = p.stock === 0 ? "Habis · 0" : `Menipis · ${p.stock}`;
      return `
        <li class="flex items-center gap-3 py-1.5">
          <span class="flex-1 min-w-0 truncate text-sm text-slate-700">${escapeHtml(p.name)}</span>
          <span class="hidden sm:block w-20 h-2 bg-slate-100 rounded-full overflow-hidden shrink-0" aria-hidden="true">
            <span class="bar-fill block h-full rounded-full" style="width: ${Math.min(100, (p.stock / 5) * 100)}%; background: ${color}"></span>
          </span>
          <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold shrink-0 ${chipClass}">${chipText}</span>
        </li>`;
    })
    .join("");
}

async function renderInsights() {
  app.innerHTML = `<h2 class="text-xl font-bold mb-4">Ringkasan Bisnis (Data Contoh)</h2><div id="status"></div><div id="insights"></div>`;
  const status = document.getElementById("status");
  setStatus(status, "loading", "Memuat ringkasan...");
  try {
    const d = await getInsights();
    setStatus(status, "success", "Ringkasan berhasil dimuat.");
    // Plain-language summary cards first, so a first-time UMKM user
    // sees the headline numbers without reading the technical model
    // tables below. Everything is still labelled contoh.
    const businessSummary = d.data_science?.business_summary;
    const unitsByChannel = businessSummary?.units_by_channel_dummy || {};
    const topChannel = Object.entries(unitsByChannel).sort((a, b) => b[1] - a[1])[0];
    const formatNumber = (value) =>
      typeof value === "number" ? value.toLocaleString("id-ID") : "Belum tersedia";
    const summaryCards = [
      { label: "Total produk contoh", value: formatNumber(d.total_products), note: "Produk di katalog contoh" },
      { label: "Total stok contoh", value: formatNumber(d.total_stock), note: "Semua unit yang tercatat" },
      { label: "Produk stok menipis", value: formatNumber(d.low_stock_count), note: "Stok 5 atau kurang, cek untuk restock" },
      { label: "Unit penjualan contoh", value: formatNumber(businessSummary?.total_units_sold_dummy), note: "Total unit terjual di data contoh" },
      {
        label: "Kanal dengan unit terbanyak",
        value: topChannel ? topChannel[0] : "Belum tersedia",
        note: topChannel ? `${formatNumber(topChannel[1])} unit contoh terjual lewat kanal ini` : "Data kanal contoh belum tersedia",
      },
    ]
      .map((card) => `
        <div class="card">
          <p class="text-sm text-slate-500">${escapeHtml(card.label)}</p>
          <p class="text-2xl font-bold mt-1">${escapeHtml(card.value)}</p>
          <p class="text-sm text-slate-500 mt-1">${escapeHtml(card.note)}</p>
        </div>`)
      .join("");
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
    const channelEntries = Object.entries(unitsByChannel).sort((a, b) => b[1] - a[1]);
    const categoryEntries = Object.entries(businessSummary?.units_by_category_dummy || {}).sort((a, b) => b[1] - a[1]);
    const channelChartHtml = channelEntries.length
      ? `<div class="mt-4 space-y-3">${horizontalBars(channelEntries, (label) => channelBarColors[label] || "#334155")}</div>`
      : `<p class="text-sm text-slate-500 mt-2">Data kanal contoh belum tersedia.</p>`;
    const categoryChartHtml = categoryEntries.length
      ? `<div class="mt-4 grid sm:grid-cols-2 gap-x-8 gap-y-3">${horizontalBars(categoryEntries, () => "#2563eb", "w-32")}</div>`
      : `<p class="text-sm text-slate-500 mt-2">Data kategori contoh belum tersedia.</p>`;
    document.getElementById("insights").innerHTML = `
      <div class="grid grid-cols-2 lg:grid-cols-5 gap-3">${summaryCards}</div>
      <div class="grid lg:grid-cols-2 gap-4 mt-4">
        <div class="card">
          <h3 class="font-semibold">Unit penjualan contoh per kanal</h3>
          <p class="text-sm text-slate-500 mt-1">Kanal dengan batang terpanjang menyumbang unit contoh terbanyak.</p>
          ${channelChartHtml}
        </div>
        <div class="card">
          <h3 class="font-semibold">Ketersediaan stok contoh</h3>
          <p class="text-sm text-slate-500 mt-1">Proporsi produk contoh menurut status stoknya saat ini.</p>
          <div class="mt-4">${availabilityVisual(d.by_availability)}</div>
        </div>
        <div class="card lg:col-span-2">
          <h3 class="font-semibold">Unit penjualan contoh per kategori</h3>
          <p class="text-sm text-slate-500 mt-1">Kategori sepatu dengan unit contoh terjual terbanyak ada di urutan pertama.</p>
          ${categoryChartHtml}
        </div>
      </div>
      <div class="card mt-4">
        <h3 class="font-semibold">Produk yang stoknya menipis atau habis (contoh)</h3>
        <p class="text-sm text-slate-500 mt-1">Produk berikut stoknya 5 atau kurang, diurutkan dari yang paling sedikit, jadi paling perlu dicek untuk restock.</p>
        ${d.low_stock_products.length
          ? `<ul class="mt-2 grid sm:grid-cols-2 gap-x-8">${lowStockRows(d.low_stock_products)}</ul>`
          : `<p class="text-sm mt-2">Tidak ada produk stok menipis.</p>`}
      </div>
      <div class="card mt-4">
        <h3 class="text-lg font-bold">Bagian teknis Data Science (data contoh)</h3>
        <p class="text-sm text-slate-500 mt-1">Bagian ini untuk memeriksa cara model bekerja. Angka seperti MAE dan RMSE menunjukkan rata-rata kesalahan perkiraan model; makin kecil makin baik, dan semua angkanya dihitung dari data contoh.</p>
        ${dsHtml}
      </div>`;
  } catch {
    setStatus(status, "error", "Gagal memuat ringkasan.");
  }
}

const pages = { list: renderList, stock: renderStock, chat: renderChat, insights: renderInsights };

// Header navigation: the white pill indicator slides to whichever
// menu item is active, so the highlight can never stay behind on
// "Produk" while another page is on screen.
const mainNav = document.getElementById("main-nav");
const navButtons = [...document.querySelectorAll(".nav-btn")];
const navIndicator = mainNav?.querySelector(".nav-indicator");

function moveNavIndicator() {
  const activeBtn = navButtons.find((btn) => btn.dataset.page === currentPage);
  if (!mainNav || !navIndicator || !activeBtn) return;
  navIndicator.style.width = `${activeBtn.offsetWidth}px`;
  navIndicator.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
}

function setActiveNav(page) {
  currentPage = page;
  navButtons.forEach((btn) => {
    const isActive = btn.dataset.page === page;
    btn.classList.toggle("is-active", isActive);
    if (isActive) {
      btn.setAttribute("aria-current", "page");
    } else {
      btn.removeAttribute("aria-current");
    }
  });
  moveNavIndicator();
}

navButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    setActiveNav(btn.dataset.page);
    pages[currentPage]();
  });
});

// Place the indicator on the initial page without animating it in
// from the corner, then keep it aligned when the header reflows
// (narrow screens, font loading, window resize).
if (mainNav) {
  mainNav.classList.add("no-transition");
  setActiveNav(currentPage);
  requestAnimationFrame(() => {
    moveNavIndicator();
    requestAnimationFrame(() => mainNav.classList.remove("no-transition"));
  });
  window.addEventListener("load", moveNavIndicator);
  document.fonts?.ready.then(moveNavIndicator);
  if ("ResizeObserver" in window) {
    new ResizeObserver(moveNavIndicator).observe(mainNav);
  } else {
    window.addEventListener("resize", moveNavIndicator);
  }
}

renderList();
