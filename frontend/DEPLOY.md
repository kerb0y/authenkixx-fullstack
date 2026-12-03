# Deploy Frontend ke Railway (manual, belum di-deploy)

> Semua langkah di bawah ini MANUAL dan BELUM dijalankan. File
> Dockerfile dan railway.json di folder ini hanya menyiapkan
> deploy-nya; tidak ada deploy otomatis dari repo ini.

## Prasyarat

- Repo ini sudah di-push ke GitHub (branch utama).
- Akun Railway (login dengan GitHub).
- Backend sudah di-deploy di Railway (lihat `backend/DEPLOY.md`)
  dan kamu sudah tahu domain publiknya.

## Langkah

1. Di Railway, buka project yang sama dengan backend, lalu
   **New > GitHub Repo**, pilih repo yang sama, dan atur
   **Root Directory** ke `frontend`. (Railway memakai
   `frontend/Dockerfile` dan `frontend/railway.json`.)
2. Set variable di service frontend (**Variables**):
   - `VITE_API_URL` — URL backend di Railway ditambah `/api/v1`,
     misal `https://<backend-service>.up.railway.app/api/v1`.
     Lebih rapi: pakai **Reference Variable** dari service backend
     (`${{backend.RAILWAY_PUBLIC_DOMAIN}}`) sehingga URL ikut
     berubah otomatis; bentuk akhirnya tetap
     `https://<domain>/api/v1`.
   - `PORT` — biarkan Railway yang mengisi.
3. Deploy: Railway men-deploy otomatis dari push ke branch utama.
   Build menjalankan `npm run build` (Vite + Tailwind), lalu
   `node serve-dist.cjs` menyajikan hasil build.
4. Verifikasi: buka domain frontend Railway. Halaman daftar produk
   harus menampilkan 120 produk contoh dari backend (bukan dari
   demo-data.json lokal), dan tombol **Export CSV** harus
   mengunduh file CSV. Kalau yang tampil banner demo statis,
   berarti domain masih github.io, bukan Railway.

## Catatan

- Demo GitHub Pages tetap ada sebagai demo statis baca saja;
  deploy Railway ini yang menjadi web app penuh (stok dan chat AI
  jalan karena backend ikut ter-deploy).
- Semua angka tetap data contoh (dummy) sampai owner memutuskan
  memakai data asli.
