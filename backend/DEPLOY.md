# Deploy Backend ke Railway (manual, belum di-deploy)

> Semua langkah di bawah ini MANUAL dan BELUM dijalankan. File
> Dockerfile dan railway.json di folder ini hanya menyiapkan
> deploy-nya; tidak ada deploy otomatis dari repo ini.

## Prasyarat

- Repo ini sudah di-push ke GitHub (branch utama).
- Akun Railway (login dengan GitHub).
- Service gen-ai sudah di-deploy terpisah di Railway (repo
  authenkixx-gen-ai), atau GENAI_SERVICE_URL dibiarkan default
  lokal dan chat AI akan membalas 502 sampai service itu ada.

## Langkah

1. Di Railway, buat Project baru: **New Project > Deploy from GitHub
   repo**, pilih repo ini.
2. Tambah service backend: di project, **New > GitHub Repo**,
   pilih repo yang sama, lalu atur **Root Directory** ke `backend`.
   (Railway memakai `backend/Dockerfile` dan `backend/railway.json`.)
3. Tambah database: **New > Database > PostgreSQL**. Railway
   membuat service Postgres dan variable `DATABASE_URL`.
4. Hubungkan database ke backend: di service backend, **Variables >
   Add Reference**, pilih variable `DATABASE_URL` dari service
   Postgres. Backend memakai Postgres kalau `DATABASE_URL` diset;
   kalau tidak, ia memakai SQLite lokal (file, hilang saat
   redeploy), jadi langkah ini wajib untuk data yang menetap.
5. Set variable lain di service backend (**Variables**):
   - `PORT` — biarkan Railway yang mengisi (jangan hardcode 3001).
   - `GENAI_SERVICE_URL` — URL service gen-ai di Railway, misal
     `https://<gen-ai-service>.up.railway.app/chat`. Ambil dari
     service gen-ai: **Settings > Networking > Public domain**,
     lalu tambah `/chat`. Lebih rapi: pakai **Reference Variable**
     dari service gen-ai (`${{gen-ai.RAILWAY_PUBLIC_DOMAIN}}`)
     sehingga URL ikut berubah otomatis; bentuk akhirnya tetap
     `https://<domain>/chat`.
   - `DS_OUTPUTS_DIR` — kosongkan. Backend memakai salinan Data
     Science yang sudah di-commit di `backend/data/ds_outputs/`
     (snapshot dari `data-science/outputs/` per 3 Des 2026), jadi
     endpoint insights di Railway tetap menampilkan ringkasan DS
     dan forecast. Kalau tim Data Science menjalankan ulang
     pipeline dan angka berubah, salin lagi tiga file JSON itu ke
     folder tersebut lalu commit (lihat README di folder itu).
     Isi variable ini hanya kalau kamu mau menunjuk ke folder DS
     lain yang memang ada di service ini.
   - Jangan isi `SQLITE_PATH` kalau `DATABASE_URL` sudah diset.
6. Deploy: Railway men-deploy otomatis dari push ke branch utama.
   Cek **Deployments > Logs**: harus ada baris
   `[storage] Backend: PostgreSQL (DATABASE_URL).` dan
   `Prototype backend listening on http://localhost:<PORT>`.
7. Verifikasi dari luar (ganti domain dengan domain Railway kamu):
   - `curl https://<backend-domain>/health` harus 200.
   - `curl https://<backend-domain>/api/v1/products` harus
     mengembalikan 120 produk dummy (seed otomatis dari
     `backend/data/inventory.json` saat tabel masih kosong).
   - `curl https://<backend-domain>/api/v1/insights` harus
     mengembalikan `total_products: 120` dan `total_stock: 2433`,
     plus `data_science` yang terisi (bukan null) dengan
     `forecast_model.selected_model` bernilai `HistGradientBoosting`.

## Catatan

- Seed bersifat idempotent: hanya berjalan saat tabel products
  masih kosong, jadi redeploy tidak menggandakan data dummy.
- Semua data di sini dummy (label `dummy`). Jangan masukkan data
  asli UMKM sebelum owner memutuskan.
- Jangan pernah menulis secret/API key ke file atau ke repo;
  semua secret hanya lewat Variables Railway.
