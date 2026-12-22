PLAN.md — SadengTide 3D (Kontrak Eksekusi untuk Cline)

Aturan Utama: Kerjakan TEPAT SATU langkah per instruksi. Baca file target dulu, jangan mengubah bagian di luar Anchor yang ditentukan, jangan menambah library baru, dan jangan tinggalkan console.log.

1. Sumber Kebenaran Data (Menggantikan Semua Nilai Lama)

A. Inventarisasi Kapal di Dermaga

Waktu & Sumber: Pengamatan langsung tim di lapangan, 12 Desember 2026

Kapal nelayan di air: 153

Kapal nelayan di darat: 48

Kapal polisi: 8

Kapal GT: 3

Kapal Basarnas: 1

Total: 213 kapal

B. Referensi Tinggi Vertikal (Acuan Air 3D)

Abaikan nilai lama 25.18 / 0.524. Gunakan angka final berikut:

Tinggi BM ke top palem pasut: 1,6504 m

Beda tinggi BM ke MSL stasiun: 3,2094 m (MSL 1,441 m; sensor PRS di bawah rambu ukur 3 m)

Tinggi BM pada INAGeoid: 3,312 m → selisih $z=0$ INAGeoid ke MSL: 0,1026 m

Tinggi ortometrik BM (EGM2008): 3,798 m → selisih INAGeoid ke EGM2008: 0,486 m

Posisi MSL di atas 0 DEM (EGM2008): 0,1026 + 0,486 = +0,5886 m

Tinggi elipsoid BM (WGS 84): 28,988 m

Undulasi EGM2008 di titik TKG: 25,19 m (catatan: bukan 15,19; $28{,}988 - 3{,}798 = 25{,}19\text{ m}$)

Acuan nol prediksi di CesiumJS (WGS 84): 25,19 + 0,5886 = 25,7786 m

C. Uji Akurasi Palem A vs Prediksi Model (Tabel IV.7)

Periode: 12 Desember 2026, 12:00–15:00 WIB (7 titik, interval 30 menit).

Tren: Keduanya surut (Palem A: 1,305 → 0,600 m; Prediksi: 0,435 → -0,188 m).

Waktu

Elevasi Air PalemA (m)

Δh TKG-PalemA (m)

Elev Air Prediksi Model (m)

Δh TKG-PalemSTA (m)

Selisih (m)

12:00

1,305

2,601

0,435

2,774

-0,173

12:30

1,153

2,753

0,340

2,869

-0,116

13:00

1,000

2,906

0,229

2,980

-0,074

13:30

0,857

3,049

0,111

3,098

-0,049

14:00

0,761

3,145

-0,004

3,205

-0,060

14:30

0,650

3,256

-0,107

3,102

0,154

15:00

0,600

3,306

-0,188

3,021

0,285

∑Selisih (sesuai laporan/Excel): -0,036 m (tampilkan persis -0,036 m untuk konsistensi dengan Tabel IV.7; perbedaan 0,003 m berasal dari pembulatan 3 desimal).

2. Aturan UI & Arsitektur (Wajib)

index.html: Tailwind CDN + token CSS lokal (--surface, --accent, body.light-mode).

dashboard.html: CSS murni di src/style.css (dilarang memasukkan class Tailwind).

Grafik SVG: Responsif (viewBox lega, padding kiri sumbu Y ≥ 52px), grid tipis, label sumbu X/Y jelas, titik data + warna kontras untuk Dark dan Light Mode (#38bdf8 Palem A, #f97316 / #34d399 Prediksi).

Keamanan Kode: Jangan hapus/ubah ID DOM yang sudah ada (tinggiNolAir, basemapRadio, terrainRadio, orthoToggle, surveyToggle, dll.) dan jangan me-refactor logika CesiumJS.

3. Daftar Langkah Atomik (1 File per Langkah)

[ ] Langkah 1 — Update Data Kapal & Referensi Tinggi di Landing Page

File: index.html

Anchor: #kapal, strip metrik hero, dan #tentang

Tugas:

Ganti placeholder pada #kapal menjadi rincian 5 jenis kapal (total 213 kapal), waktu 12 Desember 2026, sumber Pengamatan langsung tim.

Ganti angka referensi tinggi lama (25,18 / 0,524) menjadi 25,7786 m (WGS 84) dan +0,5886 m di atas 0 DEM (EGM2008) lengkap dengan ringkasan konversinya.

Cek selesai: Tidak ada tag placeholder [...] tersisa di #kapal; angka 25,7786 dan +0,5886 konsisten.

[ ] Langkah 2 — Tambah Seksi Uji Akurasi (Grafik SVG + Tabel IV.7) di Landing Page

File: index.html

Anchor: Navbar (<nav>), #tim (sisipkan seksi #akurasi tepat di atas #tim)

Tugas:

Tambahkan tautan Akurasi di navbar desktop & mobile; sesuaikan penomoran eyebrow (#akurasi = 04, #tim = 05).

Render grafik SVG perbandingan Elevasi Air Palem A vs Prediksi Model (12:00–15:00 WIB) dan toggle Tabel IV.7 beserta baris ∑Selisih = -0,036 m.

Tambahkan ringkasan tren surut dan catatan perbedaan datum secara singkat.

Cek selesai: Toggle Grafik/Tabel berfungsi, label sumbu SVG tidak terpotong, rapi di Dark & Light Mode.

[ ] Langkah 3 — Buat Modul Pop-up Uji Akurasi untuk Dashboard

File: src/ujiAkurasiModal.js (file baru)

Anchor: Modul ES mandiri (export function initUjiAkurasiModal())

Tugas:

Simpan array data Tabel IV.7 (12:00–15:00 WIB, ∑Selisih = -0,036 m).

Buat fungsi pembuka/penutup modal (klik tombol, klik backdrop, tombol Esc), toggle Grafik SVG ↔ Tabel IV.7, tanpa library eksternal.

Cek selesai: Tidak ada console.log, tidak bergantung pada Tailwind, aman dipanggil bila elemen belum ada.

[ ] Langkah 4 — Tambah Kerangka Modal & Perbarui Teks Acuan di Dashboard

File: dashboard.html

Anchor: Area tinggiNolAir (Acuan Tinggi Air) dan akhir <body>

Tugas:

Ganti nilai default input tinggiNolAir menjadi 25.7786 dan perbarui keterangannya menjadi MSL +0,5886 m di atas 0 DEM (EGM2008) / 25,7786 m elipsoid WGS 84 beserta rincian ringkas konversinya (INAGeoid → EGM2008 → WGS 84).

Tambahkan tombol pembuka modal (id="btnBukaUjiAkurasi") dan kerangka HTML modal (id="ujiAkurasiModal").

Pastikan badge "Data Arsip 2014" terlihat jelas di kontrol data 2014 bila belum ada.

Cek selesai: Semua ID DOM lama tetap utuh; tidak ada class Tailwind.

[ ] Langkah 5 — Styling Modal & Keterangan Referensi Tinggi

File: src/style.css

Anchor: Akhir file (tambahkan blok baru berlabel /* Uji Akurasi Modal & Referensi Tinggi */)

Tugas:

Tambahkan CSS untuk modal overlay, panel konten, toggle Grafik/Tabel, tabel responsif, serta kotak keterangan referensi tinggi.

Pastikan mendukung tema gelap dan terang yang dipakai dashboard.

Cek selesai: Tidak mengubah selector CSS lama; npm.cmd run build tidak gagal syntax CSS.

[ ] Langkah 6 — Hubungkan Konstanta Tinggi & Modul Modal di Dashboard

File: src/main.js

Anchor: Import teratas, konstanta tideZeroEllipsoidM / bagian 9b, dan bagian 14 (inisialisasi modal)

Tugas:

Ganti nilai awal tideZeroEllipsoidM dari 25.18 menjadi 25.7786.

Import dan panggil initUjiAkurasiModal() di bagian akhir inisialisasi UI.

Cek selesai: Perubahan di src/main.js seminimal mungkin; npm.cmd run build hijau tanpa error.

4. Checklist Akhir & Deploy

[ ] Jalankan npm.cmd run build (0 error).

[ ] Cek lokal via npm.cmd run preview: landing page (/), dashboard (/dashboard.html), modal Uji Akurasi, dan Dark/Light Mode.

[ ] Commit perubahan di cabang perbaikan, merge ke main, lalu git push origin main.