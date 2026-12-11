# Prototype Full-Stack (Capstone Authenkixx)

Dibuat oleh kerb0y. Semua datanya dummy, tidak ada data asli UMKM,
tidak ada data customer, tidak ada password, dan tidak ada
sinkronisasi otomatis ke platform lain. Prototype single-user untuk
pemilik toko, belum ada login.

## Live (3 Desember 2026)

- Web app: https://authenkixx-fullstack.vercel.app
- Backend API: https://authenkixx-backend-bfde1.containers.snapdeploy.app
- Layanan Gen AI: https://authenkixx-gen-ai-bfde1.containers.snapdeploy.app
- Database: Neon Postgres (gratis, tanpa kartu).

Catatan free tier: container SnapDeploy tidur setelah sekitar
15 menit tidak dipakai dan butuh 60-90 detik untuk bangun. Kalau
halaman lambat atau chat pertama gagal, buka dulu `/health`
gen-ai dan `/api/v1/products` backend, tunggu sampai menjawab,
baru coba lagi.

## Ini apa

Aplikasi web buat mengelola inventory terpusat untuk penjualan
multichannel. Pemilik toko melihat stok dan harga di satu tempat,
mengubah stok, mengimpor banyak produk sekaligus lewat CSV,
mengekspor CSV untuk di-upload manual di Seller Centre, bertanya
ke chat AI soal stok dan harga, dan melihat ringkasan bisnis.
Kalau ada produk yang stoknya menipis, aplikasi menampilkan
peringatan pop-up di dalam web yang bisa ditutup. Kanal yang
dipakai: Shopee, Tokopedia, dan Carousell, hanya sebagai label,
bukan sinkronisasi otomatis.

Halaman: daftar produk, detail produk (plus riwayat stok), update
stok, chat AI, dan ringkasan bisnis dengan dashboard Data Science.

## Data (dummy)

Katalog Nike dummy, 120 produk (Sneakers 48, Running 30,
Trail Running 18, Sandal dan Clogs 12, Basketball 6, Training 6),
ID NK-DUMMY-001 sampai NK-DUMMY-120. Total stok dummy 2.433:
101 tersedia, 16 menipis, 3 habis. Katalog yang sama dipakai repo
Data Science dan Gen AI, jadi tidak ada ketidakcocokan antar repo.

## Backend

```bash
cd backend
npm install
npm start          # port 3001
npm run smoke      # smoke test, 11/11 lolos
npm test           # test DB + CSV + insights, 42/42 lolos
```

- Express, rute API di bawah `/api/v1/` (produk, pergerakan stok,
  insights, export CSV, proxy AI). Lihat `API_CONTRACT.md`.
- Penyimpanan: SQLite file `backend/data/inventory.db` (default)
  atau PostgreSQL kalau `DATABASE_URL` diset. Tabel dibuat otomatis
  dan seed idempotent dari `backend/data/inventory.json`, jadi
  restart tidak menggandakan data. Untuk reset data lokal, hapus
  file `inventory.db` lalu jalankan ulang backend. Riwayat chat AI
  tersimpan di tabel `ai_history`.
- Validasi skema pakai Joi. Input tidak valid dibalas HTTP 400
  dengan pesan yang jelas dan datanya tidak tersimpan.
- Semua respons API memakai `{ status: "success", data }` atau
  `{ status: "error", message }`, dan frontend menampilkan status
  loading, sukses, dan error di tiap halaman.
- Chat AI: backend menjadi perantara (`POST /api/v1/ai/chat` ke
  `GENAI_SERVICE_URL`, default http://127.0.0.1:8000/chat).
  Frontend tidak pernah memanggil layanan Gen AI langsung. Kalau
  Gen AI sedang down, backend membalas HTTP 502 dengan pesan yang
  jelas.
- Insights: `GET /api/v1/insights` menghitung total dan stok
  menipis dari inventory, plus bagian `data_science` (business
  summary, baseline model, forecast model) dari output repo Data
  Science. Kalau file-nya tidak ketemu, endpoint tetap jalan dengan
  `data_science: null` dan catatan yang jelas. Salinan output DS
  juga dibundel di `backend/data/ds_outputs/` supaya backend tetap
  menampilkan dashboard saat di-deploy sendiri tanpa repo DS.
- Export CSV: `GET /api/v1/export/csv` (opsional
  `?channel=Shopee|Tokopedia|Carousell`) mengembalikan CSV stok dan
  harga per channel untuk upload manual di Seller Centre. Tanpa
  `?channel`, semua produk diekspor satu baris per label channel
  yang dimilikinya (306 baris + header; Shopee 103, Tokopedia 98,
  Carousell 105). Channel yang tidak dikenal dibalas HTTP 400.
- Import CSV: `POST /api/v1/products/import` menerima teks CSV
  (body mentah `text/csv` atau JSON `{ csv }`) dengan kolom yang
  sama persis dengan export, jadi file hasil export bisa diimpor
  ulang; baris channel untuk produk yang sama digabung jadi satu
  produk. Tiap baris divalidasi (nama, harga dan stok angka, channel
  hanya Shopee, Tokopedia, atau Carousell); baris tidak valid
  dilewati dan alasannya dikembalikan, baris valid tetap masuk.
  Produk hasil import tetap berlabel contoh.

## Frontend

```bash
cd frontend
npm install
npm run dev       # server dev Vite di port 5173, /api diproxy ke port 3001
npm run build     # build produksi, lolos
```

- Vite, Tailwind CSS v4 (terinstal, bukan CDN), Axios untuk semua
  networking (`frontend/src/api.js`).
- Atur `VITE_API_BASE_URL` (atau `VITE_API_URL`) ke alamat backend
  sebelum build untuk deploy; kalau tidak diset, `/api` diproxy ke
  http://localhost:3001.
- Responsif: kartu produk menumpuk di HP, 2 kolom di tablet,
  3 kolom di desktop. Kanal ditampilkan sebagai label, header
  bertuliskan "(Data Contoh)", dan footer menyatakan batasan
  prototype di tiap halaman.
- Kalau produk gagal dimuat, aplikasi menampilkan pesan yang
  menjelaskan backend tidak bisa dihubungi dan tombol "Coba lagi".
  Di situs live, penyebab paling umum adalah backend yang sedang
  tidur (lihat catatan free tier di atas).
- Halaman daftar produk punya tombol Import CSV (pilih file, lalu
  import; hasilnya menampilkan jumlah produk yang masuk, baris yang
  dilewati, dan alasan pertama) dan peringatan pop-up stok menipis
  yang bisa ditutup, muncul saat daftar produk dimuat dan setelah
  update stok membuat produk jadi menipis.

## Demo statis GitHub Pages

https://kerb0y.github.io/authenkixx-fullstack/ hanya demo baca saja
(data contoh dari `frontend/public/demo-data.json`, katalog yang
sama dengan inventory backend). Update stok dan chat AI nonaktif
di sana karena butuh backend.

## Batasan (jujur)

- Data masih contoh; data asli toko harus dimasukkan dan model
  dilatih ulang sebelum dipakai harian.
- Belum ada login: siapa pun yang punya link bisa membuka dan
  mengubah data.
- Tidak ada sinkronisasi otomatis ke Shopee, Tokopedia, atau
  Carousell; update kanal dilakukan manual lewat CSV.
- Kontainer gratis bisa tidur dan chat pertama setelah idle bisa
  memakan waktu sekitar 46 detik.
- Produk hasil import CSV masuk ke database backend, tetapi RAG
  Gen AI membaca file statis `dummy_products.csv` miliknya sendiri,
  jadi produk hasil import belum muncul di jawaban chat AI.

Lihat `CHECKLIST_STATUS.md` untuk status tiap item checklist tech
stack dan `API_CONTRACT.md` untuk kontrak API yang disepakati
ketiga repo.
