/*
Backend integration test: CRUD + stock movements on the real database
(SQLite file), CSV export, and insights with/without Data Science
outputs (including forecast_model). Run: npm test (from backend/).

The test uses its own throwaway SQLite file and its own throwaway
DS outputs folder under /tmp, both deleted at the end, so it never
touches the dev database (backend/data/inventory.db) or the real
data-science repo. The DS folder is built from the real sibling
business_summary.json / baseline_model.json when they exist (so the
totals 62518 / 140430805000 are checked), plus a TEMPORARY sample
forecast_model.json written by this test only, following the agreed
contract schema. Final integration against the real forecast file
written by the data-science repo is the coordinator's job.
*/
const fs = require("fs");
const path = require("path");

const PORT = 3102;
const TEST_DB = "/tmp/authenkixx-test-inventory.db";
const TEST_DS_DIR = "/tmp/authenkixx-test-ds-outputs";
const MISSING_DS_DIR = "/tmp/does-not-exist-authenkixx-test-ds";

// Fresh database for every run.
for (const f of [TEST_DB, `${TEST_DB}-journal`, `${TEST_DB}-wal`, `${TEST_DB}-shm`]) {
  try { fs.unlinkSync(f); } catch { /* not there yet */ }
}
process.env.SQLITE_PATH = TEST_DB;
delete process.env.DATABASE_URL;

// Throwaway DS outputs: real summary/baseline when available, plus a
// temporary sample forecast_model.json in the agreed contract shape.
fs.rmSync(TEST_DS_DIR, { recursive: true, force: true });
fs.mkdirSync(TEST_DS_DIR, { recursive: true });
const REAL_DS = path.join(__dirname, "..", "..", "authenkixx-data-science", "outputs");
const FALLBACK_SUMMARY = {
  data_label: "dummy",
  rows: 64800,
  total_units_sold_dummy: 62518,
  total_revenue_dummy_idr: 140430805000,
  units_by_channel_dummy: { Shopee: 23196, Tokopedia: 21562, Carousell: 17760 },
  units_by_product_dummy: {},
  low_stock_rows_dummy: 10260,
  final_stock_dummy: {},
};
const FALLBACK_BASELINE = {
  data_label: "dummy",
  accuracy: 0.8333,
  macro_f1: 0.4545,
  train_rows: 96,
  test_rows: 24,
  split: "train/test 80/20 by time (dummy)",
};
function copyOrFallback(file, fallback) {
  const src = path.join(REAL_DS, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(TEST_DS_DIR, file));
  } else {
    fs.writeFileSync(path.join(TEST_DS_DIR, file), JSON.stringify(fallback, null, 2));
  }
}
copyOrFallback("business_summary.json", FALLBACK_SUMMARY);
copyOrFallback("baseline_model.json", FALLBACK_BASELINE);
const SAMPLE_FORECAST = {
  data_label: "dummy",
  task: "7-day unit forecast per product (dummy)",
  horizon_days: 7,
  split: "train 2026-01-01..2026-06-22, test 2026-06-23..2026-06-29 (dummy)",
  models: [
    { name: "naive_last_7d_mean", mae: 2.4, rmse: 3.1, r2: 0.12, notes: "baseline dummy" },
    { name: "linear_trend", mae: 1.8, rmse: 2.5, r2: 0.31, notes: "selected dummy" },
  ],
  selected_model: "linear_trend",
  baseline_comparison: "linear_trend beats naive_last_7d_mean on MAE (1.8 vs 2.4) on dummy test split",
  forecast: [
    { product_id: "NK-DUMMY-001", product_name: "Nike Air Force 1 '07 (Contoh)", forecast_units_next_7d: 12, recent_30d_units: 40, stock_dummy: 25, low_stock_flag: false },
    { product_id: "NK-DUMMY-002", product_name: "Nike Air Max 90 (Contoh)", forecast_units_next_7d: 9, recent_30d_units: 31, stock_dummy: 18, low_stock_flag: false },
    { product_id: "NK-DUMMY-003", product_name: "Nike Air Max 270 (Contoh)", forecast_units_next_7d: 15, recent_30d_units: 52, stock_dummy: 3, low_stock_flag: true },
  ],
  limitation: "Sample forecast for contract verification only; dummy data, not a restock recommendation.",
};
fs.writeFileSync(
  path.join(TEST_DS_DIR, "forecast_model.json"),
  JSON.stringify(SAMPLE_FORECAST, null, 2)
);
process.env.DS_OUTPUTS_DIR = TEST_DS_DIR;

const app = require("../server.js");

let passed = 0;
let failed = 0;
function check(name, condition, extra = "") {
  if (condition) {
    passed += 1;
    console.log(`PASS: ${name}`);
  } else {
    failed += 1;
    process.exitCode = 1;
    console.log(`FAIL: ${name}${extra ? ` (${extra})` : ""}`);
  }
}

async function req(base, method, url, body) {
  const r = await fetch(`${base}${url}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON (CSV) */ }
  return { status: r.status, text, json, headers: r.headers };
}

async function main() {
  const server = app.listen(PORT);
  const base = `http://127.0.0.1:${PORT}`;
  try {
    // --- Seed + read (database, not JSON) ---------------------------
    let r = await req(base, "GET", "/api/v1/insights");
    check("insights: seed has 120 products", r.json.data.total_products === 120, `got ${r.json.data.total_products}`);
    check("insights: seed total stock is 2433", r.json.data.total_stock === 2433, `got ${r.json.data.total_stock}`);
    check("insights: low_stock_count is 19", r.json.data.low_stock_count === 19, `got ${r.json.data.low_stock_count}`);

    r = await req(base, "GET", "/api/v1/products/NK-DUMMY-001");
    check(
      "GET NK-DUMMY-001 returns seeded dummy (price 1401000, stock 25)",
      r.status === 200 && r.json.data.price === 1401000 && r.json.data.stock === 25,
      `status ${r.status}`
    );

    // --- CRUD on the database ---------------------------------------
    r = await req(base, "POST", "/api/v1/products", {
      name: "Nike Uji Dummy", price: 999000, stock: 3,
      availability: "menipis", channels: ["Shopee"],
    });
    check("POST creates product (201, id DUMMY-121)", r.status === 201 && r.json.data.id === "DUMMY-121", `status ${r.status}`);
    const createdId = r.json.data.id;

    r = await req(base, "PUT", `/api/v1/products/${createdId}`, { price: 899000, stock: 10 });
    check(
      "PUT updates price/stock and recomputes availability to tersedia",
      r.status === 200 && r.json.data.price === 899000 && r.json.data.stock === 10 && r.json.data.availability === "tersedia",
      `status ${r.status}`
    );

    r = await req(base, "DELETE", `/api/v1/products/${createdId}`);
    check("DELETE removes product (200)", r.status === 200 && r.json.data.id === createdId, `status ${r.status}`);
    r = await req(base, "GET", `/api/v1/products/${createdId}`);
    check("GET deleted product returns 404", r.status === 404, `status ${r.status}`);

    // --- Stock in/out on the database -------------------------------
    r = await req(base, "POST", "/api/v1/products/NK-DUMMY-001/stock", { type: "out", quantity: 2, note: "test out" });
    check("POST stock out 2: 25 -> 23", r.status === 201 && r.json.data.product.stock === 23, `status ${r.status}`);
    r = await req(base, "POST", "/api/v1/products/NK-DUMMY-001/stock", { type: "in", quantity: 10, note: "test in" });
    check("POST stock in 10: 23 -> 33", r.status === 201 && r.json.data.product.stock === 33, `status ${r.status}`);
    r = await req(base, "POST", "/api/v1/products/NK-DUMMY-001/stock", { type: "out", quantity: 999, note: "must fail" });
    check("POST stock below zero returns 400", r.status === 400, `status ${r.status}`);

    r = await req(base, "GET", "/api/v1/movements?product_id=NK-DUMMY-001");
    const moves = r.json.data;
    check(
      "GET movements for NK-DUMMY-001 includes seed + 2 test movements",
      Array.isArray(moves) && moves.length === 3 &&
        moves.some((m) => m.type === "out" && m.quantity === 2) &&
        moves.some((m) => m.type === "in" && m.quantity === 10),
      `got ${Array.isArray(moves) ? moves.length : "?" } movements`
    );

    // --- CSV export ---------------------------------------------------
    r = await req(base, "GET", "/api/v1/export/csv");
    const allLines = r.text.trim().split("\r\n");
    check("CSV all: 200 + text/csv content type", r.status === 200 && (r.headers.get("content-type") || "").includes("text/csv"), `status ${r.status}`);
    check(
      "CSV all: header is product_id,sku,product_name,price_idr,stock,channel,data_label",
      allLines[0] === "product_id,sku,product_name,price_idr,stock,channel,data_label",
      `got ${allLines[0]}`
    );
    check("CSV all: 307 lines (306 product-channel rows + header)", allLines.length === 307, `got ${allLines.length}`);
    check(
      "CSV all: every row labelled dummy, NK-DUMMY-001 row present with stock 33",
      allLines.slice(1).every((l) => l.endsWith(",dummy")) &&
        allLines.some((l) => l.startsWith("NK-DUMMY-001,NK-DUMMY-001,") && l.includes(",33,")),
      "row check failed"
    );
    check(
      "CSV all: attachment filename mentions dummy",
      (r.headers.get("content-disposition") || "").includes("dummy.csv"),
      `got ${r.headers.get("content-disposition")}`
    );

    r = await req(base, "GET", "/api/v1/export/csv?channel=Shopee");
    const shopeeLines = r.text.trim().split("\r\n");
    check("CSV Shopee: 104 lines (103 rows + header)", shopeeLines.length === 104, `got ${shopeeLines.length}`);
    check(
      "CSV Shopee: every row channel is Shopee",
      shopeeLines.slice(1).every((l) => l.split(",")[5] === "Shopee"),
      "non-Shopee row found"
    );

    // 98 seed products carry the Tokopedia label (seed channels are
    // Shopee/Tokopedia/Carousell only), so a Tokopedia export lists
    // those 98 rows plus the header.
    r = await req(base, "GET", "/api/v1/export/csv?channel=Tokopedia");
    const tokopediaLines = r.text.trim().split("\r\n");
    check(
      "CSV Tokopedia: 99 lines (98 rows + header), every row channel Tokopedia",
      r.status === 200 && tokopediaLines.length === 99 &&
        tokopediaLines[0] === "product_id,sku,product_name,price_idr,stock,channel,data_label" &&
        tokopediaLines.slice(1).every((l) => l.split(",")[5] === "Tokopedia"),
      `got ${tokopediaLines.length} lines`
    );

    r = await req(base, "GET", "/api/v1/export/csv?channel=Nope");
    check("CSV unknown channel returns 400", r.status === 400 && r.json.status === "error", `status ${r.status}`);

    // --- Insights with DS outputs incl. forecast --------------------
    r = await req(base, "GET", "/api/v1/insights");
    const d = r.json.data;
    check("insights: data_science present and labelled dummy", d.data_science !== null && d.data_science.data_label === "dummy");
    check(
      "insights: DS totals match dummy outputs (62518 / 140430805000)",
      d.data_science.business_summary.total_units_sold_dummy === 62518 &&
        d.data_science.business_summary.total_revenue_dummy_idr === 140430805000
    );
    check(
      "insights: forecast_model present, selected_model is linear_trend",
      d.data_science.forecast_model !== null &&
        d.data_science.forecast_model.selected_model === "linear_trend" &&
        d.data_science.forecast_model.horizon_days === 7
    );
    const f1 = (d.data_science.forecast_model.forecast || []).find((f) => f.product_id === "NK-DUMMY-001");
    check(
      "insights: forecast row NK-DUMMY-001 has 12 units next 7d",
      f1 !== undefined && f1.forecast_units_next_7d === 12 && f1.low_stock_flag === false,
      `got ${JSON.stringify(f1)}`
    );
    const f3 = (d.data_science.forecast_model.forecast || []).find((f) => f.product_id === "NK-DUMMY-003");
    check(
      "insights: forecast row NK-DUMMY-003 flagged low stock",
      f3 !== undefined && f3.low_stock_flag === true,
      `got ${JSON.stringify(f3)}`
    );

    // --- Insights fallback when DS files are missing -----------------
    process.env.DS_OUTPUTS_DIR = MISSING_DS_DIR;
    r = await req(base, "GET", "/api/v1/insights");
    check(
      "insights fallback: data_science null, no crash, still 120 products",
      r.status === 200 && r.json.data.data_science === null &&
        r.json.data.total_products === 120 &&
        typeof r.json.data.data_science_note === "string" &&
        r.json.data.data_science_note.includes(MISSING_DS_DIR),
      `status ${r.status}, note ${r.json.data.data_science_note}`
    );

    // --- Bundled DS snapshot: the Railway fallback -------------------
    // When neither DS_OUTPUTS_DIR nor the sibling data-science
    // folder exists (Railway builds each service from its own repo
    // alone), the loader falls back to backend/data/ds_outputs/.
    // Check that copy directly through the loader, and check it
    // still matches the real DS repo outputs when that repo is
    // present next door (re-copy the three JSON files if stale).
    const {
      loadDsOutputs,
      pickDsOutputsDir,
      BUNDLED_DS_OUTPUTS_DIR,
    } = require("../src/ds_outputs");
    const bundled = loadDsOutputs(BUNDLED_DS_OUTPUTS_DIR);
    check(
      "insights: bundled DS snapshot loads (HistGradientBoosting forecast, 120 products)",
      bundled.available === true &&
        bundled.forecast_model !== null &&
        bundled.forecast_model.selected_model === "HistGradientBoosting" &&
        Array.isArray(bundled.forecast_model.forecast) &&
        bundled.forecast_model.forecast.length === 120 &&
        bundled.business_summary.total_units_sold_dummy === 62518,
      `available ${bundled.available}, selected ${bundled.forecast_model && bundled.forecast_model.selected_model}`
    );
    check(
      "insights: pickDsOutputsDir falls back to bundled when sibling is missing",
      pickDsOutputsDir([MISSING_DS_DIR, BUNDLED_DS_OUTPUTS_DIR]) === BUNDLED_DS_OUTPUTS_DIR &&
        pickDsOutputsDir([MISSING_DS_DIR]) === null,
      ""
    );
    let bundledStale = false;
    for (const file of ["business_summary.json", "baseline_model.json", "forecast_model.json"]) {
      const real = path.join(REAL_DS, file);
      const copy = path.join(BUNDLED_DS_OUTPUTS_DIR, file);
      if (fs.existsSync(real) && fs.readFileSync(real, "utf-8") !== fs.readFileSync(copy, "utf-8")) {
        bundledStale = true;
      }
    }
    check(
      "insights: bundled DS snapshot matches data-science/outputs (re-copy if stale)",
      bundledStale === false,
      "snapshot differs from data-science/outputs; re-copy the three JSON files"
    );

    // --- AI history endpoint -----------------------------------------
    r = await req(base, "GET", "/api/v1/ai/history");
    check("GET ai/history returns an array", r.status === 200 && Array.isArray(r.json.data), `status ${r.status}`);

    // --- Data really lives in the SQLite file ------------------------
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(TEST_DB);
    const count = db.prepare("SELECT COUNT(*) AS n FROM products").get().n;
    const row = db.prepare("SELECT stock FROM products WHERE id = 'NK-DUMMY-001'").get();
    db.close();
    check("SQLite file: 120 products persisted", count === 120, `got ${count}`);
    check("SQLite file: NK-DUMMY-001 stock is 33 (matches API)", row && row.stock === 33, `got ${row && row.stock}`);

    // --- Seed idempotency: second server on same DB, still 120 -------
    const server2 = app.listen(PORT + 1);
    try {
      const r2 = await fetch(`http://127.0.0.1:${PORT + 1}/api/v1/products`);
      const products2 = (await r2.json()).data;
      check("Seed idempotent: second start on same DB still 120 products", products2.length === 120, `got ${products2.length}`);
    } finally {
      await new Promise((resolve) => server2.close(resolve));
    }

    // --- Bulk CSV import (export format, advisor note 5) ------------
    // Valid import: one product on two channel rows (the export
    // shape) merges into one product, plus one row without an ID.
    const validCsv = [
      "product_id,sku,product_name,price_idr,stock,channel,data_label",
      "IMP-TEST-001,IMP-TEST-001,Sepatu Impor Uji (Contoh),500000,10,Shopee,dummy",
      "IMP-TEST-001,IMP-TEST-001,Sepatu Impor Uji (Contoh),500000,10,Tokopedia,dummy",
      ",,Sepatu Impor Tanpa ID (Contoh),250000,2,Carousell,dummy",
    ].join("\r\n");
    r = await req(base, "POST", "/api/v1/products/import", { csv: validCsv });
    check(
      "CSV import valid: 2 products from 3 rows, 0 skipped",
      r.status === 200 && r.json.data.imported_count === 2 &&
        r.json.data.imported_rows === 3 && r.json.data.skipped_count === 0,
      `status ${r.status}, got ${JSON.stringify(r.json && r.json.data)}`
    );
    r = await req(base, "GET", "/api/v1/products/IMP-TEST-001");
    check(
      "CSV import valid: channel rows merged, labelled dummy",
      r.status === 200 &&
        JSON.stringify(r.json.data.channels) === JSON.stringify(["Shopee", "Tokopedia"]) &&
        r.json.data.availability === "tersedia" && r.json.data.data_label === "dummy",
      `got ${JSON.stringify(r.json && r.json.data)}`
    );

    // Invalid rows are skipped with reasons; the valid row in the
    // same file still imports. Covers empty name, negative price,
    // non-numeric stock, unknown channel, and an existing ID.
    const mixedCsv = [
      "product_id,sku,product_name,price_idr,stock,channel,data_label",
      "IMP-TEST-002,IMP-TEST-002,Sepatu Impor Valid (Contoh),300000,7,Shopee,dummy",
      "IMP-TEST-003,IMP-TEST-003,,300000,7,Shopee,dummy",
      "IMP-TEST-004,IMP-TEST-004,Sepatu Harga Negatif (Contoh),-5,7,Shopee,dummy",
      "IMP-TEST-005,IMP-TEST-005,Sepatu Stok Huruf (Contoh),300000,banyak,Shopee,dummy",
      "IMP-TEST-006,IMP-TEST-006,Sepatu Kanal Salah (Contoh),300000,7,Instagram,dummy",
      "NK-DUMMY-001,NK-DUMMY-001,Sepatu Duplikat (Contoh),300000,7,Shopee,dummy",
    ].join("\n");
    r = await req(base, "POST", "/api/v1/products/import", { csv: mixedCsv });
    const importErrors = (r.json.data && r.json.data.errors) || [];
    check(
      "CSV import mixed: 1 imported, 5 skipped with row reasons",
      r.status === 200 && r.json.data.imported_count === 1 &&
        r.json.data.skipped_count === 5 &&
        importErrors.length === 5 &&
        importErrors.every((e) => typeof e.row === "number" && e.reason.length > 0),
      `status ${r.status}, got ${JSON.stringify(r.json && r.json.data)}`
    );
    check(
      "CSV import channel validation: Instagram row skipped with channel reason",
      importErrors.some((e) => e.row === 6 && e.reason.includes("channel tidak dikenal")),
      `errors ${JSON.stringify(importErrors)}`
    );
    r = await req(base, "GET", "/api/v1/products/IMP-TEST-006");
    check("CSV import: skipped product was not created (404)", r.status === 404, `status ${r.status}`);

    // Raw text/csv body works too, and a missing required header
    // or an empty body is a clear 400, never a crash.
    const rawRes = await fetch(`${base}/api/v1/products/import`, {
      method: "POST",
      headers: { "Content-Type": "text/csv" },
      body: "product_id,sku,product_name,price_idr,stock,channel,data_label\nIMP-TEST-007,IMP-TEST-007,Sepatu Impor Mentah (Contoh),150000,1,Shopee,dummy",
    });
    const rawJson = await rawRes.json();
    check(
      "CSV import raw text/csv body: 1 imported",
      rawRes.status === 200 && rawJson.data.imported_count === 1,
      `status ${rawRes.status}`
    );
    r = await req(base, "POST", "/api/v1/products/import", { csv: "foo,bar\n1,2" });
    check("CSV import missing required header returns 400", r.status === 400, `status ${r.status}`);
    r = await req(base, "POST", "/api/v1/products/import", { csv: "   " });
    check("CSV import empty body returns 400", r.status === 400, `status ${r.status}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(TEST_DS_DIR, { recursive: true, force: true });
    for (const f of [TEST_DB, `${TEST_DB}-journal`, `${TEST_DB}-wal`, `${TEST_DB}-shm`]) {
      try { fs.unlinkSync(f); } catch { /* already gone */ }
    }
  }
  console.log(`\n${passed} passed, ${failed} failed.`);
}

main();
