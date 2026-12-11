# Shared API Contract (Prototype)

Agreed across Full-Stack, Gen AI, and Data Science repos. Prototype
only, dummy data only. Version: 2026-12-11 (bulk CSV import
endpoint added, advisor note 5; no existing route or response
shape changed). Previous version: 2026-12-03 (unified: the three
copies had drifted apart, so this one file is now identical in all
three repos. Changes since Phase 2, 2026-12-02: Gen AI `POST
/sentiment` endpoint added; backend DS outputs now fall back to a
bundled snapshot in `backend/data/ds_outputs/` when the
data-science folder is absent, e.g. on Railway. No existing route
or response shape changed).

## General rules

- All responses from the Full-Stack backend use:
  - Success: `{ "status": "success", "data": ... }`
  - Error: `{ "status": "error", "message": "..." }`
- Gen AI service responses use its own ChatResponse shape below, and
  the backend wraps it in the success envelope.
- Error codes:
  - 400: invalid input (Joi validation in backend, Pydantic in Gen AI)
  - 404: product or route not found
  - 422: Gen AI message empty after preprocessing
  - 502: Gen AI service unavailable or returned an error (backend proxy)
  - 500: internal server error
- No endpoint accepts or returns: customer names, customer contacts,
  passwords, payment data, shipping data, or real UMKM data. All
  prototype values are labelled `dummy`.

## Full-Stack Backend (Express, port 3001)

Base URL: `/api/v1/`

| Method | Endpoint | Request | Response `data` |
|---|---|---|---|
| GET | `/health` | - | `{ service }` |
| GET | `/products?search=&availability=&channel=` | query params (optional) | Product list |
| GET | `/products/:id` | - | One product |
| POST | `/products` | `{ name, price, stock, availability, channels[] }` | Created product (201) |
| PUT | `/products/:id` | Any subset of product fields (min 1) | Updated product |
| DELETE | `/products/:id` | - | Deleted product |
| GET | `/movements?product_id=` | query param (optional) | Stock movement list |
| POST | `/products/:id/stock` | `{ type: "in" \| "out", quantity: int >= 1, note?: string }` | `{ product, movement }` (201) |
| GET | `/insights` | - | `{ total_products, total_stock, low_stock_count, low_stock_products[], by_availability, data_label: "dummy", data_science, data_science_note }` (Phase 1: see Insights shape below) |
| POST | `/ai/chat` | `{ message: string (1-500 chars) }` | Gen AI ChatResponse, wrapped, plus `history_id` |
| GET | `/ai/history` | - | Chat history entries `{ message, intent, route, answer, created_at }` |
| GET | `/export/csv?channel=` | query param (optional: `Shopee`, `Tokopedia`, `Carousell`) | CSV file download: stock and price per channel from the master inventory. Columns: `product_id, sku, product_name, price_idr, stock, channel, data_label`. One row per product per channel label it carries; without `?channel` all products are exported. Unknown channel returns 400. Manual Seller Centre upload only: no automatic sync, no seller credentials, no scraping. |
| POST | `/products/import` | Raw CSV text (`text/csv`) or JSON `{ csv: string }`, same columns as the export | `{ imported_count, imported_rows, skipped_count, imported_ids[], errors[{ row, reason }], data_label: "dummy" }`. See Bulk CSV import below. |

Product shape:
```json
{
  "id": "NK-DUMMY-001",
  "name": "Nike Air Force 1 '07 (Contoh)",
  "price": 1401000,
  "stock": 25,
  "availability": "tersedia",
  "channels": ["Shopee", "Carousell"],
  "data_label": "dummy"
}
```
`availability` is one of `tersedia`, `menipis`, `habis`. On stock
updates the backend recomputes it: stock 0 = `habis`, stock <= 5 =
`menipis`, otherwise `tersedia`. `channels` are labels only; there is
NO automatic synchronisation with any platform.

## Bulk CSV import (added 11 Dec 2026, advisor note 5)

`POST /api/v1/products/import` creates many products at once so the
owner does not enter them one by one. The CSV columns match the
export format exactly (`product_id, sku, product_name, price_idr,
stock, channel, data_label`), so an exported file can be
re-imported. `product_name`, `price_idr`, and `stock` are required
columns; a missing header or an empty body returns 400.

- Every row is validated: name 3-120 characters, `price_idr` a
  positive whole number (Indonesian thousand separators such as
  `1.401.000` are accepted), `stock` a whole number >= 0, and
  `channel`, when present, one of `Shopee`, `Tokopedia`,
  `Carousell`. Invalid rows are skipped, never partially written,
  and reported in `errors` with their CSV line number and reason;
  valid rows in the same file still import.
- Rows sharing a `product_id` (the export shape: one row per
  product per channel) merge into one product carrying all those
  channel labels, as long as name, price, and stock agree; a
  conflicting duplicate row is skipped. A `product_id` that
  already exists in the database is skipped. Rows without an ID
  get a generated `DUMMY-###` ID.
- `availability` is computed from stock (0 = `habis`, <= 5 =
  `menipis`, otherwise `tersedia`), an opening stock movement is
  recorded when stock > 0, and every imported product is labelled
  `dummy` whatever `data_label` the file claims.
- Response `data`: `{ imported_count, imported_rows,
  skipped_count, imported_ids, errors, data_label: "dummy" }`,
  where `imported_count` is products created and `imported_rows`
  is CSV rows accepted (they differ when channel rows merge).
- Known limitation: imported products land in the backend
  database, but the Gen AI RAG reads its own static
  `dummy_products.csv`, so imported products do not appear in AI
  chat answers yet. Importing never talks to any marketplace and
  never uses seller credentials.

## Insights shape (Phase 1, forecast added in Phase 2)

`GET /api/v1/insights` now includes a Data Science section, read
from files (not a live Data Science API):

- Source files: `data-science/outputs/business_summary.json`,
  `data-science/outputs/baseline_model.json`, and
  `data-science/outputs/forecast_model.json` (Phase 2).
- Directory, in order (see `backend/src/ds_outputs.js`):
  1. `DS_OUTPUTS_DIR` when set, or a directory passed explicitly.
     Explicit wins: a missing directory means `data_science: null`.
  2. Otherwise the sibling folder `../../data-science/outputs`
     relative to `fullstack/backend` (local development, where the
     three repos sit next to each other).
  3. Otherwise the bundled snapshot in
     `backend/data/ds_outputs/` (a copy of the DS outputs committed
     in the backend repo; this is the path Railway uses, because
     each Railway service is built from its own repo alone and the
     sibling folder does not exist there). Re-copy the three JSON
     files there after the DS pipeline is re-run.
- When the files are present:
  ```json
  {
    "data_science": {
      "business_summary": { "data_label": "dummy", "rows": 64800, "total_units_sold_dummy": 62518, "total_revenue_dummy_idr": 140430805000, "units_by_channel_dummy": {}, "units_by_product_dummy": {}, "low_stock_rows_dummy": 10260, "final_stock_dummy": {} },
      "baseline_model": { "data_label": "dummy", "accuracy": 0.8333, "macro_f1": 0.4545, "train_rows": 96, "test_rows": 24 },
      "forecast_model": { "data_label": "dummy", "task": "7-day unit forecast per product (dummy)", "horizon_days": 7, "split": "...", "models": [{ "name": "...", "mae": 0, "rmse": 0, "r2": 0, "notes": "..." }], "selected_model": "...", "baseline_comparison": "...", "forecast": [{ "product_id": "NK-DUMMY-001", "product_name": "...", "forecast_units_next_7d": 0, "recent_30d_units": 0, "stock_dummy": 0, "low_stock_flag": false }], "limitation": "..." },
      "source_dir": "<DS outputs directory actually used>",
      "data_label": "dummy"
    },
    "data_science_note": "Data Science outputs loaded from <source_dir>, including forecast_model; all figures are dummy data."
  }
  ```
- `forecast_model` is optional: when `forecast_model.json` is
  missing or unreadable, `data_science.forecast_model` is `null`
  and the endpoint still serves the business summary and baseline
  model, with a note saying no forecast is shown. The frontend
  Data Science Dashboard shows the same note instead of crashing.
- When the required files are missing in every tried directory,
  the endpoint NEVER crashes. It returns the inventory-only
  insights with `"data_science": null` plus a clear
  `data_science_note` naming the directory that was tried.
- The frontend business summary page displays the Data Science
  totals, units by channel, low-stock summary, and baseline model
  metrics from this section, all labelled dummy. When
  `data_science` is null it shows the note instead.

## Gen AI Service (FastAPI, port 8000)

Base URL: `http://127.0.0.1:8000` (backend only; frontend never calls
this directly). Interactive docs: `/docs` (Swagger/OpenAPI).

| Method | Endpoint | Request | Response |
|---|---|---|---|
| GET | `/health` | - | `{ status, service, generative_ai_configured, note }` |
| POST | `/chat` | `{ message: string }` | ChatResponse |
| POST | `/classify` | `{ message: string }` | ChatResponse (generative step skipped) |
| POST | `/sentiment` | `{ text: string }` | SentimentResponse (added 3 Dec 2026, side quest S4) |

ChatResponse:
```json
{
  "intent": "tanya_produk",
  "intent_confidence": 0.51,
  "route": "rag",
  "answer": "...",
  "retrieved_docs": ["..."],
  "rag_best_score": 0.44,
  "generative_ai": "disabled_no_api_key"
}
```
- `intent`: one of `tanya_produk`, `pemesanan`, `keluhan`,
  `cek_stok_harga`, or `null` when refused.
- `route`: `rag`, `manual_order`, `owner`, or
  `refused_out_of_context`.
- `generative_ai`: `used`, `disabled_no_api_key`,
  `failed_fell_back_to_rag`, `not_used_rag_answer`,
  `not_used_routed_to_owner`, `not_used_manual_order`, or
  `not_used_refused`.
- `refusal_layer` (Phase 1, null for answered questions):
  `keyword`, `product_reference`, `domain_coverage`, or
  `low_evidence_fallback`. See the Gen AI README for thresholds and
  the remaining limitation: this is a prototype guardrail, NOT a
  production out-of-distribution detector.
- `pemesanan` (order questions) and `keluhan` (complaints) are
  routing only: the prototype does NOT create orders, payments,
  shipments, or returns.

SentimentResponse:
```json
{
  "sentiment": "positif",
  "confidence": 0.9,
  "note": "Trained on SmSA (11,000 real reviews, positif/negatif/netral)."
}
```
- `sentiment`: one of `positif`, `negatif`, `netral`.
- Model: TF-IDF + LogisticRegression (C=1.0, class_weight
  balanced), trained on the real SmSA dataset from IndoNLU
  (11,000 human-labelled Indonesian reviews; valid set 1,260;
  accuracy 0.8667, macro F1 0.83). Empty text after preprocessing
  returns 422. See the Gen AI README and `data/smsa/README.md`
  for the source, licence, and the honest limitation: SmSA is
  general-domain reviews, not shoe reviews.

## Data Science Outputs (consumed as files, not live API in prototype)

- `data-science/outputs/business_summary.json`: totals, units by
  channel/product, low-stock counts, findings, recommendations
  (all labelled dummy).
- `data-science/outputs/baseline_model.json`: baseline model metrics
  and split description.
- `data-science/outputs/forecast_model.json` (Phase 2): 7-day unit
  forecast per product, multi-model comparison (MAE/RMSE/R2),
  selected model, and limitation note (all labelled dummy). Schema:
  `{ data_label, task, horizon_days, split, models[{name, mae, rmse,
  r2, notes}], selected_model, baseline_comparison,
  forecast[{product_id, product_name, forecast_units_next_7d,
  recent_30d_units, stock_dummy, low_stock_flag}], limitation }`.
  Field names are fixed by this contract; do not rename them.
- `data-science/data/nike_dummy/nike_sales_dummy.csv` and
  `data-science/data/nike_dummy/nike_products_dummy.csv`: see
  `data-science/data/nike_dummy/nike_data_dictionary.md` for
  columns. The old 600-row `dummy_inventory_sales.csv` stays in
  `data-science/data/` as an archive only and is no longer the
  dashboard source.
- Integration (done): the backend `/api/v1/insights` endpoint
  serves these outputs in its `data_science` section (see Insights
  shape above), with a bundled snapshot fallback in
  `backend/data/ds_outputs/` for Railway; the Streamlit dashboard
  remains the interactive view.

## Out of scope (all repos)

Automatic two-way sync to Shopee, Tokopedia, or Carousell;
orders, payments, shipping, promotions, customer data, price
recommendations, stock forecasting as a production feature, and any
real UMKM data until the owner decides to use it. There is no
external approver to wait for; data choices are the owner's decision.
