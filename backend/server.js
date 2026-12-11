/*
Prototype Express backend (decoupled from the frontend).

API base: /api/v1/
Gen AI is accessed ONLY via this backend (POST /api/v1/ai/chat proxies
to GENAI_SERVICE_URL, default http://127.0.0.1:8000/chat). The frontend
never calls the Gen AI service directly.
All data is dummy. No automatic sync, no orders/payments/shipping/
customer data. Gen AI chat history is stored in the database
(SQLite file by default, PostgreSQL when DATABASE_URL is set;
see backend/src/storage.js), never as a customer record.
*/
const express = require("express");
const cors = require("cors");
const {
  productSchema,
  productUpdateSchema,
  stockMovementSchema,
  aiChatSchema,
  validate,
  availabilityForStock,
} = require("./src/validation");
const {
  loadInventory,
  saveInventory,
  loadAiHistory,
  appendAiHistory,
  getStorageBackend,
} = require("./src/storage");
const { loadDsOutputs } = require("./src/ds_outputs");
const { planCsvImport } = require("./src/csv_import");

const app = express();
const PORT = process.env.PORT || 3001;
const GENAI_SERVICE_URL =
  process.env.GENAI_SERVICE_URL || "http://127.0.0.1:8000/chat";

app.use(cors());
app.use(express.json());
// Bulk CSV import accepts the raw CSV text (text/csv or text/plain)
// as well as JSON { csv: "..." } from the frontend file upload.
app.use(express.text({ type: ["text/csv", "text/plain"], limit: "2mb" }));

const ok = (res, data) => res.json({ status: "success", data });
const fail = (res, status, message) =>
  res.status(status).json({ status: "error", message });

// Express 4 does not forward async rejections, so every async route
// goes through this wrapper and lands in the 500 handler below.
const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

app.get("/health", (req, res) => ok(res, { service: "fullstack-backend-prototype" }));

// --- Products -------------------------------------------------------
app.get("/api/v1/products", asyncHandler(async (req, res) => {
  const { search = "", availability = "", channel = "" } = req.query;
  let products = (await loadInventory()).products;
  if (search) {
    products = products.filter((p) =>
      p.name.toLowerCase().includes(search.toLowerCase())
    );
  }
  if (availability) products = products.filter((p) => p.availability === availability);
  if (channel) products = products.filter((p) => p.channels.includes(channel));
  ok(res, products);
}));

app.get("/api/v1/products/:id", asyncHandler(async (req, res) => {
  const product = (await loadInventory()).products.find((p) => p.id === req.params.id);
  if (!product) return fail(res, 404, "Product not found");
  ok(res, product);
}));

app.post("/api/v1/products", asyncHandler(async (req, res) => {
  const result = validate(productSchema, req.body);
  if (!result.ok) return fail(res, 400, result.message);
  const data = await loadInventory();
  const taken = new Set(data.products.map((p) => p.id));
  let n = data.products.length + 1;
  let id = `DUMMY-${String(n).padStart(3, "0")}`;
  while (taken.has(id)) {
    n += 1;
    id = `DUMMY-${String(n).padStart(3, "0")}`;
  }
  const product = {
    id,
    ...result.value,
    data_label: "dummy",
  };
  data.products.push(product);
  await saveInventory(data);
  res.status(201).json({ status: "success", data: product });
}));

// --- Bulk CSV import (advisor note 5: do not type one by one) ------
// POST /api/v1/products/import with the CSV text as the raw body
// (text/csv) or as JSON { csv: "..." }. Columns match the export
// format (product_id, sku, product_name, price_idr, stock, channel,
// data_label), so an exported file can be re-imported; rows sharing
// a product_id merge into one product with several channel labels.
// Every row is validated (name, numeric price/stock, channel only
// Shopee/Tokopedia/Carousell); invalid rows are skipped and reported
// with their line number and reason instead of failing the import.
// Imported products are labelled dummy like everything else here.
// Known limitation: imported products land in this database, but
// the Gen AI RAG reads its own static dummy_products.csv, so they do
// not appear in AI chat answers yet.
app.post("/api/v1/products/import", asyncHandler(async (req, res) => {
  const csvText =
    typeof req.body === "string"
      ? req.body
      : req.body && typeof req.body.csv === "string"
        ? req.body.csv
        : "";
  if (!csvText.trim()) {
    return fail(res, 400, "Isi CSV kosong. Kirim teks CSV sebagai body atau JSON { csv: \"...\" }.");
  }
  const data = await loadInventory();
  let plan;
  try {
    plan = planCsvImport(csvText, data.products);
  } catch (err) {
    return fail(res, 400, err.message);
  }
  for (const product of plan.productsToCreate) {
    data.products.push(product);
    if (product.stock > 0) {
      data.movements.push({
        id: `MOV-${product.id}`,
        product_id: product.id,
        type: "in",
        quantity: product.stock,
        note: "Stok awal dari impor CSV (contoh)",
        created_at: new Date().toISOString(),
      });
    }
  }
  if (plan.productsToCreate.length > 0) await saveInventory(data);
  ok(res, {
    imported_count: plan.productsToCreate.length,
    imported_rows: plan.importedRows,
    skipped_count: plan.errors.length,
    imported_ids: plan.productsToCreate.map((p) => p.id),
    errors: plan.errors,
    data_label: "dummy",
  });
}));

app.put("/api/v1/products/:id", asyncHandler(async (req, res) => {
  const result = validate(productUpdateSchema, req.body);
  if (!result.ok) return fail(res, 400, result.message);
  const data = await loadInventory();
  const product = data.products.find((p) => p.id === req.params.id);
  if (!product) return fail(res, 404, "Product not found");
  Object.assign(product, result.value);
  if (result.value.stock !== undefined) {
    product.availability = availabilityForStock(product.stock);
  }
  await saveInventory(data);
  ok(res, product);
}));

app.delete("/api/v1/products/:id", asyncHandler(async (req, res) => {
  const data = await loadInventory();
  const index = data.products.findIndex((p) => p.id === req.params.id);
  if (index === -1) return fail(res, 404, "Product not found");
  const [removed] = data.products.splice(index, 1);
  await saveInventory(data);
  ok(res, removed);
}));

// --- Stock movements --------------------------------------------------
app.get("/api/v1/movements", asyncHandler(async (req, res) => {
  const { product_id = "" } = req.query;
  let movements = (await loadInventory()).movements;
  if (product_id) movements = movements.filter((m) => m.product_id === product_id);
  ok(res, movements);
}));

app.post("/api/v1/products/:id/stock", asyncHandler(async (req, res) => {
  const result = validate(stockMovementSchema, req.body);
  if (!result.ok) return fail(res, 400, result.message);
  const data = await loadInventory();
  const product = data.products.find((p) => p.id === req.params.id);
  if (!product) return fail(res, 404, "Product not found");
  const { type, quantity, note } = result.value;
  const newStock = type === "in" ? product.stock + quantity : product.stock - quantity;
  if (newStock < 0) {
    return fail(res, 400, "Stock cannot go below zero for this product");
  }
  product.stock = newStock;
  product.availability = availabilityForStock(newStock);
  const movement = {
    id: `MOV-${Date.now()}`,
    product_id: product.id,
    type,
    quantity,
    note,
    created_at: new Date().toISOString(),
  };
  data.movements.push(movement);
  await saveInventory(data);
  res.status(201).json({ status: "success", data: { product, movement } });
}));

// --- CSV export (manual bulk upload bridge, NOT automatic sync) ------
// GET /api/v1/export/csv?channel=Shopee
// Returns one CSV row per product per channel from the single master
// inventory, in a shape close to the Shopee/Tokopedia bulk-upload
// templates (product_id, sku, product_name, price_idr, stock,
// channel, data_label). The owner downloads this file and uploads it
// MANUALLY in Seller Centre; nothing here talks to any marketplace,
// and no seller credential is ever used. Without ?channel every
// product is exported once per channel label it carries.
const EXPORT_CHANNELS = ["Shopee", "Tokopedia", "Carousell"];

function csvEscape(value) {
  const text = String(value ?? "");
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

app.get("/api/v1/export/csv", asyncHandler(async (req, res) => {
  const channel = (req.query.channel || "").trim();
  if (channel && !EXPORT_CHANNELS.includes(channel)) {
    return fail(
      res,
      400,
      `Unknown channel "${channel}". Use one of: ${EXPORT_CHANNELS.join(", ")}.`
    );
  }
  const { products } = await loadInventory();
  const rows = [["product_id", "sku", "product_name", "price_idr", "stock", "channel", "data_label"]];
  for (const p of products) {
    let channels = p.channels || [];
    if (channel) {
      if (!channels.includes(channel)) continue;
      channels = [channel];
    }
    if (channels.length === 0) channels = [""];
    for (const ch of channels) {
      rows.push([p.id, p.id, p.name, p.price, p.stock, ch, p.data_label || "dummy"]);
    }
  }
  const csv = rows.map((r) => r.map(csvEscape).join(",")).join("\r\n") + "\r\n";
  const suffix = channel || "semua-channel";
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="authenkixx-stock-${suffix}-dummy.csv"`
  );
  res.send(csv);
}));

// --- Business insights: dummy inventory + Data Science outputs -------
// Phase 1: the Data Science section is read from
// data-science/outputs/business_summary.json and baseline_model.json
// via DS_OUTPUTS_DIR (default ../../data-science/outputs from
// fullstack/backend). Since the forecast step it also reads
// forecast_model.json when present (data_science.forecast_model);
// when that file is missing, forecast_model is null and the endpoint
// still returns the rest. When neither DS_OUTPUTS_DIR nor the
// sibling folder exists (Railway, where each service is built from
// its own repo alone), the loader falls back to the bundled snapshot
// in backend/data/ds_outputs/ (see src/ds_outputs.js). If the
// required files are missing everywhere, the endpoint still returns
// the inventory-only insights with data_science: null and a clear
// note, and never crashes.
app.get("/api/v1/insights", asyncHandler(async (req, res) => {
  const { products } = await loadInventory();
  const lowStock = products.filter((p) => p.stock <= 5);
  const ds = loadDsOutputs();
  ok(res, {
    total_products: products.length,
    total_stock: products.reduce((sum, p) => sum + p.stock, 0),
    low_stock_count: lowStock.length,
    low_stock_products: lowStock.map((p) => ({ id: p.id, name: p.name, stock: p.stock })),
    by_availability: {
      tersedia: products.filter((p) => p.availability === "tersedia").length,
      menipis: products.filter((p) => p.availability === "menipis").length,
      habis: products.filter((p) => p.availability === "habis").length,
    },
    data_label: "dummy",
    note: ds.available
      ? "Inventory totals computed from prototype dummy inventory; data_science section read from Data Science dummy outputs."
      : "Inventory totals computed from prototype dummy inventory only; Data Science outputs were not found (see data_science_note).",
    data_science: ds.available
      ? {
          business_summary: ds.business_summary,
          baseline_model: ds.baseline_model,
          forecast_model: ds.forecast_model,
          source_dir: ds.source_dir,
          data_label: "dummy",
        }
      : null,
    data_science_note: ds.available
      ? ds.forecast_available
        ? `Data Science outputs loaded from ${ds.source_dir}, including forecast_model; all figures are dummy data.`
        : `Data Science outputs loaded from ${ds.source_dir}; forecast_model.json was not found, so no forecast is shown. All figures are dummy data.`
      : `Data Science outputs not found in ${ds.source_dir}; showing inventory-only insights.`,
  });
}));

// --- Gen AI proxy (backend only, never frontend-direct) ---------------
app.post("/api/v1/ai/chat", asyncHandler(async (req, res) => {
  const result = validate(aiChatSchema, req.body);
  if (!result.ok) return fail(res, 400, result.message);
  let genAi;
  try {
    // 60s, not 20s: the first generative call from a cold Gen AI
    // server can take over 20s (the Gen AI service itself allows
    // 45s for the Groq call), and aborting at 20s made the first
    // demo question fail even though Groq would have answered
    // (observed 3 Dec 2026: cold-start chat failed, warm retry
    // succeeded). The frontend also waits 60s.
    const response = await fetch(GENAI_SERVICE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: result.value.message }),
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok) {
      return fail(res, 502, "Gen AI service returned an error. Please try again later.");
    }
    genAi = await response.json();
  } catch {
    return fail(
      res,
      502,
      "Gen AI service is unavailable. Start the gen-ai service on port 8000 and try again."
    );
  }
  const entry = await appendAiHistory({
    message: result.value.message,
    intent: genAi.intent ?? null,
    route: genAi.route ?? null,
    answer: genAi.answer ?? "",
    created_at: new Date().toISOString(),
  });
  ok(res, { ...genAi, history_id: entry.created_at });
}));

app.get("/api/v1/ai/history", asyncHandler(async (req, res) => ok(res, await loadAiHistory())));

// --- Fallbacks ---------------------------------------------------------
app.use("/api/v1", (req, res) => fail(res, 404, "API route not found"));
app.use((err, req, res, next) => {
  console.error(err);
  fail(res, 500, "Internal server error");
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Prototype backend listening on http://localhost:${PORT}`);
    console.log(`Gen AI service URL: ${GENAI_SERVICE_URL}`);
    console.log(`Storage backend: ${getStorageBackend()}`);
  });
}

module.exports = app;
