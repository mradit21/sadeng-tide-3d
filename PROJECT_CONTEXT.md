# PRGG · SadengTide 3D — Konteks Proyek (Handoff AI)

Letakkan file ini di akar repo. Tempel isinya di awal chat dengan AI/akun lain, lalu lampirkan hanya file yang akan diubah.
**Jangan pernah menempel token, isi `.env`, atau kredensial.**

## Prompt Pembuka untuk AI Lain
> Saya melanjutkan proyek SadengTide 3D sesuai konteks di bawah. Baca dulu, jangan ubah apa pun sebelum audit. Lalu audit file yang saya lampirkan, kerjakan SATU tahap per jawaban, kirim hanya bagian yang berubah, jangan ubah fitur/tampilan yang sudah disetujui, dan jangan mengarang data. Ikuti aturan kerja di dokumen ini.

---

## Ringkasan Proyek & Identitas Akademik
- **Nama Sistem:** SadengTide 3D — Digital Twin Pasang Surut Pelabuhan Perikanan Pantai (PPP) Sadeng, Kecamatan Girisubo, Kabupaten Gunungkidul, DIY (`8,190194° LS, 110,797983° BT`).
- **Mata Kuliah:** Proyek Rekayasa Geodesi Geomatika I (PRGG I) — Departemen Teknik Geodesi, Universitas Gadjah Mada.
- **Tim:** Kelompok 31
  - Muhammad Raditya (`23/512779/TK/56354`)
  - Primastuti Diah Kusuma (`23/515459/TK/56671`)
  - Nurul Farah Amira (`23/516777/TK/56812`)
  - Isabel Venaranda Yuriesya (`23/522747/TK/57741`)
  - Revando Dimas Hendry (`23/522947/TK/57777`)
- **Dosen Pembimbing:** Ir. Abdul Basith, S.T., M.Si., Ph.D.
- **Dosen Penguji:** Dr. Bambang Kun Cahyono (Penguji 1), Dr. I Made Andi Arsana (Penguji 2).

---

## Arsitektur: Multi-Page (Landing Page + Dashboard 3D)
Aplikasi dipisah menjadi 2 halaman HTML lewat `vite.config.js` (`build.rollupOptions.input`):
1. **`index.html` (Landing Page Minimalis — Cerita & Bukti Survei):**
   - Tidak memuat CesiumJS sehingga terbuka cepat.
   - Menggunakan Tailwind CSS CDN + CSS/JS internal (tidak membutuhkan `src/landing.js` / `src/landing.css`).
   - Tema Dark/Light sinkron dengan dashboard menggunakan kunci `localStorage`: `sadeng-theme`.
   - Urutan seksi: Hero video drone full-bleed + strip metrik live → `01` Arsitektur Digital Twin & skala 9 datum → `02` 6 Tab Pengukuran Lapangan → `03` Grafik 7 Bangunan Terukur & Kapal di Dermaga → `04` Uji Akurasi Palem vs Prediksi → `05` Tim & Pembimbing (foto bersama) → CTA Dashboard 3D.
2. **`dashboard.html` (Dashboard 3D — Eksplorasi Data Spasial):**
   - Memuat `src/main.js` dan `src/style.css` (tampilan 2 panel kaca + HUD atas/bawah + modal survei + lightbox foto).
   - Memiliki navigasi kembali `← Beranda` ke `index.html`.

---

## Stack, Lingkungan, dan Aset
- **Stack:** CesiumJS (`^1.146`), Vite (`^8`), Vanilla JavaScript (tanpa framework), HTML/CSS, Tailwind CDN (khusus `index.html`).
- **Lingkungan:** Windows + VS Code, PowerShell (selalu pakai `npm.cmd run dev|build|preview`).
- **Deploy:** Cloudflare Pages / Workers (static assets; batas ukuran file maksimal **25 MiB per file**).
- **Token Cesium ion:** `VITE_CESIUM_ION_TOKEN` di `.env` lokal dan variabel **Build** di Cloudflare (jangan pernah commit `.env`).
- **Asset ID Cesium ion:**
  - Terrain DEMNAS: `6110338`
  - Terrain DEMNAS Breakline: `6261240`
  - Orthophoto Sadeng: `6110740`
- **Data statis (`public/data/`):**
  - `rekonstruksi_pasut_sadeng.csv` (data PRS IOC `sade` 2014, 8.760 data/jam)
  - `prediksi_pasut_sadeng.csv` (prediksi 2026–2030)
  - `ringkasan_pasut_sadeng.json` (*single source of truth* untuk Formzahl, RMSE/MAE, dan konstanta harmonik)
  - `sadeng_bangunan_overture.geojson` (2.559 bangunan: 7 terukur biru muda `#93c5fd`, 2.552 asumsi `#e2e8f0`)
  - `sadeng_kontur.geojson` (300 indeks 25 m, 1.209 minor 5 m)
  - `sadeng_jalan_lebar.geojson` (51 poligon jalan)
  - `sadeng_objek_survei.geojson` (12 titik objek survei tanggal 2026-12-12: `B01`–`B07`, `BWTR`, `M01`–`M03`, `PSR`)
  - *(Opsional/akan diisi)* `uji_palem.csv` (format: `waktu_wib,bacaan_palem_m,prediksi_m`)
  - *(Opsional/akan diisi)* `kapal.csv` (format: `tanggal,waktu_wib,jenis_kapal,jumlah,sumber`)
- **Media (`public/foto/` & `public/video/`):**
  - Video hero: `public/video/drone_bg.mp4` (fallback gambar `public/foto/drone.jpeg`).
  - Foto tim & survei landing: `foto_bersama_1.jpeg`, `foto_bersama_2.jpeg`, `pengecekan_BM.JPG`, `pengukuran_wp.jpeg`, `pengukuran_palem_1.jpeg`, `pengukuran_palem_2.JPG`, `pengecekan_stasiun_pasut_1.JPG`, `dokumentasi_sensor_BMKG.JPG`, `pengukuran_GPS_1.JPG`, `pengukuran_GPS_2.JPG`, `pengukuran_disto_1.JPG`, `sketsa_pengukuran_bangunan.jpg`, `perhitungan_kapal.jpg`, `drone.jpeg`.
  - Foto pinpoint dashboard: dipisahkan `;` di properti `foto` GeoJSON (mis. `B01_1.jpg;B01_2.jpg`).

---

## Aturan Kerja (Wajib)
1. Audit dulu sebelum mengubah kode; jangan ubah arsitektur atau mengganti stack/framework.
2. Kerjakan satu langkah per jawaban; tunggu konfirmasi sebelum perubahan besar.
3. Jangan mengubah datum/offset vertikal tanpa alasan geodetik yang jelas.
4. Jangan mengarang data lapangan (angka palem, kapal, hasil waterpass, dll.).
5. Siklus kerja: `Inspect → Analyze → Plan → Implement → Test → Validate → Document`.
6. Pertahankan semua `id` elemen DOM yang dipakai `src/main.js` (`basemapRadio`, `terrainRadio`, `orthoToggle`, `tinggiNolAir`, `surveyToggle`, `sadeng-survey-modal`, `sadeng-photo-lightbox`, dll.).
7. Pertahankan gaya visual yang sudah disetujui: dark glassmorphism + aksen cyan/ungu pada dashboard, minimalis hairline pada landing page.

---

## Keputusan Teknis & Geodetik Penting
- **Elevasi Muka Air 3D:** `tideZeroEllipsoidM` (awal `25,18 m`, dugaan undulasi EGM2008 di stasiun) + prediksi relatif MSL. MSL lokal `+0,524 m` di atas `0` DEM (EGM2008) berdasarkan ikatan TKG `0DSG` (`3,312 m` INAGeoid). Nilai acuan dapat diatur lewat panel "Acuan tinggi air"; status chart datum masih **sementara/belum terverifikasi** karena sipat datar belum memenuhi toleransi.
- **Pasut Historis (Data Arsip 2014):** Analisis harmonik T_TIDE (MATLAB) terhadap 8.760 data/jam PRS IOC (`sade`) 1 Jan–31 Des 2014. Gunakan `ringkasan_pasut_sadeng.json` sebagai rujukan utama (catatan: Formzahl ≈ `0,4139`, tipe campuran condong harian ganda; RMSE `0,119 m`, MAE `0,098 m`, Bias `0,000 m`).
- **Admiralty 29 Piantan (696 jam):** Dihitung client-side dari CSV PRS 2014 (8 konstanta: `M2, S2, N2, K1, O1, P1, M4, MS4`) dan memperbarui isoline datum pasut secara dinamis.
- **Kontur Komponen Pasut:** 9 datum (`HAT, HHWL, MHWL, MHWS, MSL, MLWS, MLWL, LLWL, CD`) dirender di atas DEMNAS (dipotong sesuai cakupan ortofoto).
- **Label Hidrografi:** Memakai "tertinggi/terendah prediksi 2026–2030" (bukan HHWL/LLWL mentah).
- **Status Pasut:** `NORMAL` < `M2+S2` (≈ MHWS); `PASANG TINGGI` ≥ `M2+S2`; `PASANG EKSTREM` ≥ `M2+S2+K1+O1` (≈ HHWL). **Bukan peringatan dini resmi**, dan sensor real-time belum terintegrasi.
- **Bangunan 3D:** 7 bangunan hasil ukur lapangan (Gedung Syahbandar `8,351 m`, Polisi Air `5,746 m`, SAR lama `4,759 m`, Sekretariat `3,6 m`, TPI `3,079 m`, Cold storage `3 m`, SAR baru `2,79 m`) berwarna `#93c5fd`; ekstrusi memakai `tanahTerendah - 2` s/d `tanahTertinggi + tinggiBangunan` agar tidak melayang di lereng.
- **Objek Survei & Pinpoint (`loadSurveyObjects` & `buatPinpointMinimalis`):**
  - Atribut `overture_id` disembunyikan dari tabel modal info.
  - Lightbox layar penuh (`#sadeng-photo-lightbox`) mendukung panah `‹`/`›`, thumbnail, dan keyboard `←`, `→`, `Esc`.
  - Billboard kompak (`font 9.5px`, `boxH: 18`, `padX: 7`, `disableDepthTestDistance: Infinity`, `eyeOffset (0, 0, -5)`).
  - Objek laut (`mercusuar`, `breakwater`) memakai `CallbackProperty` `Math.max(elevTanah, tinggiAirTampilM) + 0.6`.
  - Objek bangunan memakai `Math.max(elevTanah, tinggiAirTampilM) + tinggiBangunanM + extraStagger + 4.0` dengan `OFFSET_STAGGER_M` (`B01: 2.0`, `B02: 7.0`, `B03: 11.5`, `B04: 3.5`, `B05: 3.0`, `B06: 4.5`, `B07: 5.0`, `PSR: 1.5`).
- **Metodologi Uji Akurasi Palem vs Prediksi (Revisi 4):**
  - Pengamatan lapangan: 12 Desember 2026, 12.00–15.00 WIB (muka air turun `0,705 m`).
  - Karena nol palem ≠ MSL, kedua seri dikurangi rata-ratanya terlebih dahulu: `O' = O − mean(O)`, `P' = P − mean(P)`, residu `e = O' − P'`.
  - Metrik: `RMSE = sqrt(Σe²/n)`, `MAE = Σ|e|/n`, korelasi Pearson `r` antara `O'` dan `P'`.
  - Wajib mencantumkan catatan bahwa pengurangan rata-rata menghilangkan bias dan uji singkat hanya mengevaluasi kesesuaian tren jangka pendek.
  - Di `index.html`, loader CSV saat ini **sengaja dimatikan** (`const AKTIFKAN_CSV_PALEM = false;`) agar menunggu data CSV final dari tim.

---

## Status Revisi Dosen & Pekerjaan Tersisa
| No | Item Revisi / Fitur | Status Saat Ini | Tindak Lanjut |
|---|---|---|---|
| 0 | Dashboard 3D inti (8 skenario uji fungsional) | **Selesai (8/8 lulus)** | Pertahankan stabilitas |
| 1 | Foto bersama tim & dosen | **Selesai** di `index.html` (`#tim`) | Pastikan file foto ada di `public/foto/` |
| 2 | Foto pengukuran & penjelasan 6 metode | **Selesai** di `index.html` (`#metode`) | Lengkapi 2 placeholder kecil (sensor BMKG & jenis drone) |
| 3 | Keterangan "Data Arsip 2014" | **Selesai di landing**, cek badge di dashboard | Pastikan badge "Data Arsip 2014" tampil di tombol/grafik `src/main.js` bila belum |
| 4 | Uji akurasi palem vs prediksi | **UI & rumus siap** di `index.html` (`#akurasi`, `AKTIFKAN_CSV_PALEM = false`) | Masukkan `public/data/uji_palem.csv` final, ubah flag ke `true`, opsional tambah tombol pintas `#akurasi` di dashboard |
| 5 | Data jumlah kapal di dermaga | **Kerangka & foto siap** di `index.html` (`#kapal`) | Isi data jumlah/jenis/waktu/sumber (atau muat dari `public/data/kapal.csv`) & opsional kartu di panel kanan dashboard |

---

## Alur Git, Backup, dan Deploy
- **Cabang & Tag:**
  - `perbaikan`: cabang pengembangan utama.
  - `main`: cabang produksi (push → build & deploy otomatis di Cloudflare).
  - `v1-dashboard-only`: tag backup versi dashboard 3D murni (tanpa landing page) tepat sebelum landing page digabungkan ke `main`.
  - `baseline`: tag titik aman awal.
- **Catatan Deploy:** Jika terrain/ortofoto muncul `401` di situs publik, cek variabel Build `VITE_CESIUM_ION_TOKEN` di Cloudflare dan lakukan redeploy.