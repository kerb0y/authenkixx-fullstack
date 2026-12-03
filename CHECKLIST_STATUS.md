# Disclaimer and Checklist Status - Phase 2 (not final)

By kerb0y. Team A26-CS200, Asah 2026 capstone, UMKM Authenkixx.

## Final target

The final version of this project is intended to match the team's
Authenkixx use-case document and to fulfil all Main Quest checklist
items for every learning path: Full-Stack (Front End and Back End),
Gen AI, and Data Science.

Use-case core that must stay true in the final version:
- Centralized inventory for multichannel sales, one master record
  (product name, price, stock quantity, availability).
- Main user is the shop owner only.
- Shopee, Tokopedia, and Carousell appear only as manual
  channel labels. There is no automatic two-way sync to those platforms.
- No orders, payments, shipping, promotions, or customer data.

## Current status: Phase 2, not final

This commit is Phase 2 (2 December 2026). It does NOT yet claim full
checklist compliance. Do not quote Phase 2 numbers or features as the
final result.

### Fulfilled in Phase 2 (verified 2 December 2026)

- Full-Stack: decoupled Express backend and Vite frontend, routes
  under /api/v1/, Joi validation, Axios networking, clear
  success/failure/loading states, Gen AI accessed only via the
  backend, API contract agreed across repos, GitHub history for all
  three repos.
- Real database: SQLite file by default (backend/data/inventory.db,
  seeded idempotently from backend/data/inventory.json: 120 dummy
  products, 114 opening movements), PostgreSQL via DATABASE_URL
  (package pg) for Railway. Gen AI history is stored in the
  database (ai_history table), not a JSON file. Smoke test 11/11
  and new DB/CSV/insights test 31/31 pass. Honest limit: the
  PostgreSQL code path has NOT been tested against a live Postgres
  server (none was available in this environment); only the SQLite
  path is verified live.
- Tailwind CSS is properly installed (Tailwind v4 with
  @tailwindcss/vite); the CDN script is removed and `npm run build`
  passes with no CDN reference anywhere.
- Full-Stack + Data Science integration: GET /api/v1/insights now
  serves Data Science business summary, baseline model metrics, AND
  the 7-day forecast model (data_science.forecast_model), with a
  graceful fallback when those files are missing. The insights page
  in the web app now shows a Data Science Dashboard section
  (business summary, baseline metrics, low-stock list, forecast
  table). Verified against the real forecast_model.json from the
  data-science repo (selected model HistGradientBoosting, MAE 3.625, 120 forecast
  rows); final integration sign-off stays with the coordinator
  because the data-science repo is worked on in parallel.
- Perbaikan 3 Des 2026 (audit kekurangan): di Railway, folder
  data-science TIDAK ADA di samping backend, jadi insights dulu
  akan menampilkan data_science: null (DEPLOY.md lama bahkan
  menulis itu sebagai hal yang diterima). Sekarang backend membawa
  salinan snapshot DS di `backend/data/ds_outputs/` (3 file JSON
  per 3 Des 2026) dan `src/ds_outputs.js` memakainya sebagai
  fallback kalau folder data-science tidak ditemukan. Diverifikasi
  dengan simulasi Railway (backend dijalankan dari folder
  terpisah tanpa repo data-science): insights tetap menampilkan
  data_science, forecast Ridge, 120 baris, 30 produk stok menipis.
  Tiga tes baru ditambahkan (total backend 34 tes, semua lolos),
  termasuk tes yang gagal kalau snapshot-nya basi. DEPLOY.md
  backend diperbarui: langkah verifikasi insights sekarang
  memeriksa data_science terisi.
- Perbaikan 3 Des 2026 (audit kekurangan): file `.dockerignore`
  ditambahkan di backend, frontend, gen-ai, dan data-science
  (sebelumnya tidak ada; build context Docker ikut mengirim
  node_modules, .venv, dan file tes).
- Perbaikan 3 Des 2026 (audit kekurangan): `API_CONTRACT.md` di
  ketiga repo sudah beda isinya (salinan Full-Stack paling baru,
  Gen AI masih Phase 1). Disatukan ke satu versi yang sama persis
  di ketiga repo (tambah `POST /sentiment`, urutan fallback DS
  outputs, dan status forecast yang sudah ter-wire).
- Manual CSV bridge: GET /api/v1/export/csv (optional ?channel)
  returns stock and price per channel from the master inventory,
  with an Export CSV button on the product list page. Documented as
  MANUAL Seller Centre upload, not automatic sync; no seller
  credentials, no scraping.
- Railway deployment prepared (not deployed): backend/Dockerfile,
  backend/railway.json, frontend/Dockerfile, frontend/railway.json,
  backend/DEPLOY.md, frontend/DEPLOY.md. The frontend static server
  (serve-dist.cjs) was verified locally (200 for /, CSS, and JS).
  The Dockerfiles themselves could NOT be validated with a docker
  build (no Docker in this environment); the first real Railway
  deploy is still untested.

### Fulfilled in Phase 1

- Full-Stack + Data Science integration: GET /api/v1/insights now
  serves Data Science business summary and baseline model metrics,
  with a graceful fallback when those files are missing.
- Gen AI: problem explained in README, preprocessing before the
  model, 4-intent classifier, comparison of 3 models/configurations
  with the same metrics and a selection reason in README, structured
  prompts, out-of-context refusal tested (24/24 refused, 12/12
  in-scope not refused in Phase 1), invalid-input and service-failure
  handling, Swagger/OpenAPI docs.
- Data Science: data wrangling, business questions, findings and
  recommendations, data dictionary, labelled dummy dataset,
  train/test split with no leakage for the baseline model, interactive
  Streamlit dashboard with filters and file upload, outputs provided
  in a form other teams can consume.

### Partial in Phase 1 (unchanged in Phase 2 unless noted above)

- The Gen AI intent model is trained on dummy intent examples, not
  yet on data supplied by the Data Science team in the checklist sense.
- The generative AI code path exists but is disabled without an API
  key, so no proprietary generative call has been demonstrated yet.

### Not yet built

- Full public deployment to a free tier. Frontend only is deployed
  as a static read-only demo on GitHub Pages
  (https://kerb0y.github.io/authenkixx-fullstack/); backend,
  Gen AI service, and production database are not deployed yet, so
  stock updates and AI chat do not work on Pages. Railway files are
  prepared but no deploy has been run.
- Real embedding model plus vector database RAG (ChromaDB, FAISS,
  Pinecone, or Weaviate). Phase 1 uses TF-IDF retrieval only.
- Login or multi-user authentication. Phase 2 is owner-only and
  single-user by design.
- Optional side quests, if the team chooses them: sentiment
  classification model, and Telegram/WhatsApp integration.
- Replacement of dummy data with owner-decided data, and retraining
  plus re-comparison of models on that larger data.

## Main Quest yang masih terbuka (dinilai 3 Des 2026 dari Checklist Tech Stack)

- Deploy publik: belum. Railway disiapkan (Dockerfile, railway.json, DEPLOY.md per service), belum di-deploy. Lihat Paket Deploy Railway 3 Des.
- Mockup sebelum pengembangan: tidak ada mockup sebelum pengembangan. Sebagai gantinya, `frontend/WIREFRAME.md` ditulis 3 Des 2026 sebagai catatan desain dari aplikasi yang sudah dibangun (4 halaman + keputusan desain), dengan tanggal asli dan tanpa klaim dibuat sebelum pengembangan. Dibangun Musa, karena Ade memutuskan paket tugas tim tidak dipakai dan semua dikerjakan Musa.
- Panduan pengguna di aplikasi: terpenuhi 3 Des 2026. Bagian Panduan singkat (5 langkah: lihat stok, ubah stok, export CSV, chat AI, insights) ditambahkan di halaman daftar produk (`frontend/src/main.js`); build frontend lolos.
- Sisanya terpenuhi dan terverifikasi 2-3 Des 2026: decoupled FE/BE, Vite, Express `/api/v1`, Tailwind v4 (tanpa CDN), Axios, SQLite/Postgres, Gen AI hanya lewat backend, hasil DS tampil di fitur insights, riwayat AI di database, validasi Joi, pesan gagal jelas, responsif (viewport), riwayat Git/GitHub.

## Data warning

All figures are dummy, labelled dummy. Since the Nike dummy
update, inventory and Data Science use the SAME product set:
120 Nike dummy products (NK-DUMMY-001 to NK-DUMMY-120) and
86,400 dummy sales rows (2026-01-01 to 2026-06-29). The old
Phase 1 mismatch (6-product inventory vs 600-row September 2026
summary) no longer applies to the current outputs; do not mix
old and new figures in one summary.
