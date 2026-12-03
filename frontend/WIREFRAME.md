# Wireframe Aplikasi Authenkixx (Catatan Desain)

Ditulis 3 Desember 2026 sebagai catatan desain dari aplikasi yang
sudah dibangun, bukan sebagai mockup sebelum pengembangan. Aplikasi
ini dibangun tanpa file mockup terpisah, jadi dokumen ini mendokumentasikan
keputusan desain yang sudah diterapkan di kode, supaya checklist
"mockup dibuat sebelum pengembangan" tercatat dengan jujur: wireframe
tertulis belakangan, dan tanggal di atas adalah tanggal aslinya.

Semua data adalah contoh (dummy). Pengguna utama: pemilik toko saja.

## Halaman 1: Daftar Produk

```
+----------------------------------------------------------+
| Authenkixx | Daftar Produk | Stok | Chat AI | Insights   |
+----------------------------------------------------------+
| Panduan singkat (kotak di atas daftar, lihat bawah)       |
+----------------------------------------------------------+
| Export CSV: [Semua channel v] [Export CSV]                |
| File CSV untuk upload manual di Seller Centre.            |
+----------------------------------------------------------+
| [Kartu produk] [Kartu produk] [Kartu produk]              |
| Nama - ID - Harga contoh - Stok - badge ketersediaan      |
| Kanal (label) - [Lihat Detail]                            |
+----------------------------------------------------------+
| Status: "120 produk contoh dimuat." / pesan gagal          |
+----------------------------------------------------------+
```

## Halaman 2: Detail dan Ubah Stok

```
+----------------------------------------------------------+
| Nama produk | Harga contoh | Stok saat ini               |
| Kanal (label) | Riwayat pergerakan stok (tabel)         |
| [Input jumlah] [Tambah/Kurangi stok] [Simpan]             |
| Status: berhasil / gagal / memuat                         |
+----------------------------------------------------------+
```

## Halaman 3: Chat AI (lewat Backend)

```
+----------------------------------------------------------+
| Chat AI (lewat Backend)                                   |
| "Chat ini memanggil backend, bukan layanan Gen AI          |
|  langsung. Jawaban memakai data contoh."                  |
| [Input pertanyaan.........] [Kirim]                       |
| Jawaban + baris status: Intent | Rute | Generative AI      |
| Status: berhasil / gagal                                  |
+----------------------------------------------------------+
```

## Halaman 4: Insights (Ringkasan Bisnis)

```
+----------------------------------------------------------+
| Ringkasan Bisnis (Data Contoh)                            |
| Ringkasan DS: total unit, revenue, produk stok menipis    |
| Dashboard Data Science: Forecast 7 Hari (tabel)           |
| Produk | Forecast 7 hari | Unit 30 hari | Stok | Menipis?   |
| Batasan: forecast hanya demo data dummy.                   |
+----------------------------------------------------------+
```

## Keputusan desain

- Navigasi atas dengan 4 halaman, satu tugas per halaman, supaya
  pemilik toko tidak perlu belajar banyak.
- Kartu produk di halaman daftar: nama, harga, stok, dan badge
  ketersediaan terlihat tanpa membuka detail.
- Setiap aksi menampilkan status yang jelas (memuat, berhasil,
  gagal) lewat satu baris status di tiap halaman.
- Warna netral (slate) dengan satu warna gelap untuk tombol utama,
  supaya fokus ke angka stok dan harga.
- Responsif: meta viewport dan grid produk yang mengecil di layar
  ponsel; di GitHub Pages muncul banner demo statis karena backend
  belum di-deploy.
- Chat AI selalu lewat backend, tidak pernah memanggil layanan
  Gen AI langsung dari frontend.
