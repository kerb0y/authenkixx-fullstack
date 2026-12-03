# Salinan Data Science outputs (snapshot, bukan data live)

File di folder ini adalah SALINAN dari
`authenkixx-data-science/outputs/` per 3 Desember 2026:

- `business_summary.json`
- `baseline_model.json`
- `forecast_model.json` (model terpilih Ridge, 120 baris forecast
  7 hari, 30 produk stok menipis)

Alasannya: di Railway tiap service dibangun dari repo-nya sendiri,
jadi folder `data-science/outputs` yang dipakai backend secara
default di lokal TIDAK ADA di sana. Tanpa salinan ini, endpoint
`GET /api/v1/insights` di Railway hanya menampilkan data inventory
dengan `data_science: null`. Dengan salinan ini, backend memakai
salinan ini sebagai fallback kalau folder data-science tidak
ditemukan (lihat `src/ds_outputs.js`).

Semua angka di sini dummy (label `dummy` di tiap file). Jangan
masukkan data asli sebelum owner memutuskan.

## Cara memperbarui salinan ini

Kalau tim Data Science menjalankan ulang pipeline dan angka
berubah, salin lagi tiga file itu dari `authenkixx-data-science/outputs/`
ke folder ini, lalu commit. Backend TIDAK membaca ulang repo
data-science saat runtime; yang disajikan adalah salinan yang
di-commit di sini.
