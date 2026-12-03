# Prototype Full-Stack (Capstone Authenkixx)

Dibuat oleh kerb0y. Semua datanya dummy. Nggak ada data asli UMKM,
nggak ada data customer, nggak ada password, dan nggak ada
sinkronisasi otomatis ke platform lain.

## Yang berubah di Fase 2 (2 Desember 2026)

- **Database beneran.** Penyimpanan JSON diganti database tanpa
  mengubah API contract. Lokal memakai SQLite file
  (`backend/data/inventory.db`, dibuat otomatis dari
  `backend/data/inventory.json` saat pertama jalan, 120 produk dummy
  dan 114 movement awal). Kalau env `DATABASE_URL` diset, backend
  memakai PostgreSQL (paket `pg`, untuk Railway). Kalau SQLite
  tidak tersedia, fallback ke JSON lama dengan peringatan di log.
  Riwayat chat AI juga pindah ke database (tabel `ai_history`).
  File JSON seed tetap ada di repo dan tidak dihapus.
- **Tailwind terinstal beneran.** Tailwind v4 + plugin
  `@tailwindcss/vite`, script CDN dihapus dari `index.html`.
  `npm run build` di frontend lolos dan tidak ada lagi referensi
  CDN Tailwind di file manapun.
- **Dashboard Data Science nempel di web app.** Halaman Ringkasan
  sekarang menampilkan seksi Dashboard Data Science: ringkasan
  bisnis, metrik model baseline, daftar produk stok menipis, dan
  tabel forecast 7 hari dari `data_science.forecast_model`
  (`GET /api/v1/insights`). Kalau file DS belum ada, halaman
  menampilkan catatan yang jelas, bukan crash. Integrasi ini
  diverifikasi terhadap `forecast_model.json` asli dari repo
  Data Science (model terpilih Ridge, MAE 3.9856, 120 baris
  forecast, NK-DUMMY-001: 25 unit/7 hari); verifikasi akhir tetap
  di koordinator karena repo Data Science dikerjakan paralel.
- **Jembatan CSV.** Endpoint baru `GET /api/v1/export/csv`
  (opsional `?channel=Shopee|Tokopedia|Instagram|Facebook|Carousell`)
  mengembalikan CSV stok dan harga per channel dari data induk,
  plus tombol "Export CSV" di halaman daftar produk. Ini untuk
  upload MANUAL oleh owner di Seller Centre, bukan sync otomatis.
  Owner harus verifikasi kolom di Seller Centre sebelum mass upload
  pertama. Tanpa kredensial, tanpa scraping.
- **Siap deploy Railway (belum di-deploy).** `backend/Dockerfile`,
  `backend/railway.json`, `frontend/Dockerfile`,
  `frontend/railway.json`, plus `backend/DEPLOY.md` dan
  `frontend/DEPLOY.md` berisi langkah manual persis. TIDAK ada
  deploy yang dijalankan dari sini.
- **Test.** Smoke test tetap 11/11 lolos. Test baru
  `backend/tests/db_csv_insights.js` (31 cek) menguji CRUD + stok
  di atas SQLite, export CSV, dan insights saat file DS tidak ada.

## Data baru: katalog Nike dummy (25 Oktober 2026)

Inventory lama yang cuma 6 produk generik sudah diganti dengan
katalog dummy Nike: 120 produk (Sneakers 48, Running 30,
Trail Running 18, Sandal dan Clogs 12, Basketball 6, Training 6),
total stok dummy 2.302, dengan 90 tersedia, 24 menipis, dan 6 habis.
ID produknya sekarang NK-DUMMY-001 sampai NK-DUMMY-120, dan Data
Science sekarang pakai produk yang sama, jadi nggak ada lagi
ketidakcocokan seperti di Fase 1 antara inventory dan ringkasan
Data Science. Demo statis GitHub Pages juga sudah dibuat ulang dari
data baru ini.

## Repo ini isinya apa

Ini prototype Full-Stack yang frontend dan backend-nya dipisah,
buat ngatur inventory terpusat:

- Backend: Express, rute API di bawah `/api/v1/` (produk, pergerakan
  stok, insights, export CSV, dan proxy AI).
- Frontend: Vite, Tailwind CSS (terinstal beneran sejak Fase 2),
  Axios buat networking, dan layout yang responsif.
- Halaman-halamannya simpel tapi beneran jalan, bukan cuma mockup:
  daftar produk, detail produk (plus riwayat stok), update stok,
  panel chat AI, dan halaman ringkasan bisnis dengan dashboard
  Data Science.

Pengguna utamanya cuma pemilik toko (prototype single-user, belum
ada sistem login, itu masuk kerjaan lanjutan kalau tim memang mau).

## Backend

```bash
cd backend
npm install
npm start          # port 3001
npm run smoke      # smoke test (terverifikasi: 11/11 lolos)
npm test           # test DB + CSV + insights (terverifikasi: 31/31 lolos)
```

- Penyimpanan: SQLite file `backend/data/inventory.db` (default),
  atau PostgreSQL kalau `DATABASE_URL` diset (lihat
  `backend/.env.example`). Tabel dibuat otomatis
  (`CREATE TABLE IF NOT EXISTS`) dan seed idempotent dari
  `backend/data/inventory.json` saat tabel masih kosong, jadi
  redeploy/restart tidak menggandakan data. Untuk reset data lokal
  ke seed awal, hapus file `backend/data/inventory.db` lalu
  jalankan ulang backend.
- Validasi skema pakai Joi (`backend/src/validation.js`). Kalau
  input-nya nggak valid, dibalas HTTP 400 dengan pesan yang jelas
  dan datanya nggak ikut tersimpan.
- Sukses, gagal, dan loading: semua respons API pakai format
  `{ status: "success", data }` atau `{ status: "error", message }`,
  dan frontend menampilkan status loading, sukses, dan error di
  tiap halaman.
- Akses Gen AI: backend yang jadi perantara buat chat AI
  (`POST /api/v1/ai/chat` -> `GENAI_SERVICE_URL`, default-nya
  http://127.0.0.1:8000/chat). Frontend NGGAK PERNAH manggil service
  Gen AI langsung. Kalau Gen AI lagi down, backend membalas HTTP 502
  dengan pesan yang jelas, bukan malah crash.
- Riwayat Gen AI: setiap chat yang lewat proxy disimpan di tabel
  `ai_history` di database (cuma pesan, intent, rute jawaban, dan
  waktu, tanpa data customer).
- Business insights: `GET /api/v1/insights` menghitung total dan
  stok menipis dari inventory dummy, DAN ikut menampilkan output
  Data Science di bagian `data_science` (business summary,
  baseline model, dan forecast model; lihat `API_CONTRACT.md`).
  Kalau file-nya nggak ketemu, endpoint tetap jalan dan cuma
  menampilkan insights dari inventory, dengan
  `data_science: null` plus catatan yang jelas, jadi nggak sampai
  crash.
- Export CSV: `GET /api/v1/export/csv?channel=Shopee` mengembalikan
  file CSV (`product_id, sku, product_name, price_idr, stock,
  channel, data_label`) untuk upload manual di Seller Centre.
  Tanpa `?channel`, semua produk diekspor satu baris per channel
  label yang dimilikinya (339 baris + header). Channel yang tidak
  dikenal dibalas HTTP 400. Catatan: tidak ada produk seed yang
  berlabel Tokopedia (label seed hanya Instagram, Facebook,
  Carousell, Shopee), jadi export Tokopedia saat ini hanya header
  sampai owner memberi label Tokopedia ke produk.

Hasil test (dijalankan 2 Desember 2026, angka asli):
- Smoke test `npm run smoke`: 11/11 lolos (health, daftar produk,
  detail produk, produk nggak dikenal 404, produk nggak valid 400,
  stok di bawah nol 400, total insights, bagian data_science di
  insights (dummy), total DS di insights cocok dengan output dummy,
  fallback kalau folder DS hilang (tanpa crash), dan chat AI 200
  atau 502 yang jelas).
- Test baru `npm test`: 31/31 lolos (seed 120 produk/stok 2302 di
  SQLite, CRUD, stok in/out, movements, CSV semua channel 340
  baris, CSV Shopee 86 baris, CSV channel tidak dikenal 400,
  insights + forecast dari file contoh, fallback insights saat
  folder DS hilang, riwayat AI, isi file SQLite dicek langsung,
  dan seed idempotent saat server kedua jalan di DB yang sama).

## Frontend

```bash
cd frontend
npm install
npm run dev       # server dev Vite di port 5173, /api diproxy ke port 3001
npm run build     # build produksi (terverifikasi lolos)
```

- Semua networking pakai Axios (`frontend/src/api.js`).
- Kalau backend-nya nggak lewat proxy Vite, atur `VITE_API_URL`
  (atau alias `VITE_API_BASE_URL`) di `.env`, kalau nggak, `/api`
  otomatis diproxy ke http://localhost:3001.
- Responsif: kartu produk numpuk di HP, 2 kolom di tablet, dan
  3 kolom di desktop (lihat `frontend/src/style.css`).
- Halaman ringkasan: menampilkan total Data Science, unit per
  kanal, ringkasan stok menipis, metrik model baseline, dan tabel
  forecast 7 hari per produk, semuanya dilabeli dummy. Kalau
  output Data Science belum ada, tampil catatan yang jelas.
- Keputusan desain (bukan sekadar template umum): header gelap
  dengan label "(Data Contoh)" yang kelihatan di tiap halaman, badge
  ketersediaan (tersedia / menipis / habis), kanal ditampilkan
  jelas-jelas sebagai label (bukan sinkronisasi), dan footer yang
  menyatakan batasan prototype dan data dummy di tiap halaman.

## Deploy (Railway, disiapkan saja, belum di-deploy)

Lihat `backend/DEPLOY.md` dan `frontend/DEPLOY.md` untuk langkah
manual persis: buat project Railway, tambah service PostgreSQL,
set env var (`DATABASE_URL` dari Postgres, `GENAI_SERVICE_URL`
ke service gen-ai, `VITE_API_URL` ke backend), deploy dari GitHub.
Tidak ada deploy yang dijalankan dari repo ini; klaim "sudah
di-deploy" TIDAK berlaku sampai langkah itu dijalankan manual dan
diverifikasi dengan curl ke domain Railway.

## Catatan deploy lama (free tier, buat versi final)

- GitHub Pages (gratis, domain github.io): frontend statis di
  https://kerb0y.github.io/authenkixx-fullstack/
  Caranya pakai branch `gh-pages` yang berisi hasil build frontend,
  karena akun integrasi GitHub yang dipakai Muse tidak diizinkan
  GitHub untuk push file workflow (`.github/workflows/`), jadi
  deploy otomatis lewat Actions tidak bisa dipasang dari sini.
  GitHub mengaktifkan Pages otomatis begitu branch `gh-pages`
  di-push (dikonfirmasi 2026-10-25 tanpa mengubah setting Pages
  apa pun), jadi tidak perlu langkah manual di Settings. Build-nya
  pakai base `/authenkixx-fullstack/` supaya asetnya nggak 404.
  Penting dan jujur: GitHub Pages cuma hosting statis, jadi yang
  tampil di sana itu demo baca saja. Daftar produk, detail produk,
  dan ringkasan tampil dari data contoh yang dibundel di
  `frontend/public/demo-data.json` (katalog dummy yang sama dengan
  inventory backend). Update stok dan chat AI butuh backend, jadi di
  Pages itu nonaktif sampai backend di-deploy.
- Backend (rencana): Railway (file deploy sudah disiapkan, belum
  dijalankan).
- Database (produksi, rencana): PostgreSQL Railway (kode sudah
  mendukung lewat `DATABASE_URL`; jalur Postgres belum diuji live
  karena tidak ada server Postgres di lingkungan ini, hanya jalur
  SQLite yang terverifikasi).
- Backend, Gen AI, dan Data Science belum di-deploy, jadi checklist
  "bisa diakses online" baru terpenuhi sebagian lewat frontend
  statis ini.

## Kontrak API

Lihat `API_CONTRACT.md` di folder ini (kontrak yang sama juga ada
di repo gen-ai dan data-science). Endpoint, format request/response,
dan kode error sudah disepakati ketiga repo sebelum integrasi.

## Disclaimer

Lihat CHECKLIST_STATUS.md di repo ini. Fase 2 bukan versi final.
Target akhirnya adalah menyesuaikan dokumen use case Authenkixx dan
memenuhi semua checklist Main Quest buat Full-Stack, Gen AI, dan
Data Science. Fase 2 belum mengklaim sudah memenuhi semuanya.
