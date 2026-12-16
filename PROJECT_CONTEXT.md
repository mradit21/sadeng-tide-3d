# PRGG · Sadeng Tide 3D — Konteks Proyek (handoff)

Letakkan file ini di akar repo. Tempel isinya di awal chat dengan AI/akun lain, lalu lampirkan hanya file yang akan diubah.
Jangan pernah menempel token, isi `.env`, atau kredensial.

## Tujuan
Dashboard Digital Twin web untuk pasang surut Pelabuhan Sadeng, Gunungkidul, DIY: terrain 3D, ortofoto, kontur, bangunan, jalan, titik objek survei + galeri foto, permukaan air 3D yang bergerak mengikuti prediksi pasut, grafik pasut, analisis Admiralty, kontur komponen pasut, dan cuaca. Proyek akademik mahasiswa Teknik Geodesi UGM.

## Stack dan lingkungan
- CesiumJS (^1.146), Vite (^8), JavaScript biasa (tanpa framework), Cesium ion untuk terrain dan ortofoto.
- Windows + VS Code, PowerShell: pakai `npm.cmd run dev|build|preview`.
- Kode: `src/main.js` (semua logika dan template UI 2 panel + HUD + modal survei + lightbox foto), `src/style.css`, `index.html`.
- Data statis di `public/data/`:
  - `rekonstruksi_pasut_sadeng.csv`
  - `prediksi_pasut_sadeng.csv`
  - `ringkasan_pasut_sadeng.json`
  - `sadeng_bangunan_overture.geojson` (2559 bangunan: 7 terukur biru muda, 2552 asumsi)
  - `sadeng_kontur.geojson` (300 indeks 25 m, 1209 minor 5 m)
  - `sadeng_jalan_lebar.geojson` (51 poligon jalan)
  - `sadeng_objek_survei.geojson` (12 titik objek survei lapangan, tanggal 2026-12-12)
- Dokumentasi foto survei di `public/foto/` (dipisahkan `;` di properti `foto`, mis. `B01_1.jpg;B01_2.jpg`).
- Token Cesium ion: variabel `VITE_CESIUM_ION_TOKEN` (di `.env` lokal dan variabel **Build** di Cloudflare).
- Asset ID Cesium ion: terrain DEMNAS `6110338`, terrain DEMNAS Breakline `6261240`, ortofoto `6110740`.

## Aturan kerja (wajib)
1. Audit dulu sebelum mengubah kode; jangan ubah arsitektur/framework.
2. Satu langkah per langkah; tunggu konfirmasi sebelum perubahan besar.
3. Jangan ubah datum/offset tanpa alasan geodetik.
4. Siklus: Inspect → Analyze → Plan → Implement → Test → Validate → Document.
5. Format jawaban teknis: masalah, penyebab, file yang dibuka, kode, langkah bertahap, alasan teknis/geospasial, cara uji. Jawaban ringkas dan efisien.
6. Pertahankan semua id elemen DOM yang sudah dipakai logika (mis. `basemapRadio`, `terrainRadio`, `orthoToggle`, `tinggiNolAir`, `surveyToggle`, `sadeng-survey-modal`, `sadeng-photo-lightbox`, dst.).

## Keputusan teknis penting
- Tinggi air 3D = `tideZeroEllipsoidM` (awal 25,18 m, dugaan undulasi EGM2008 di stasiun) + prediksi relatif MSL. Nilai ini bisa diubah pengguna lewat panel "Acuan tinggi air"; chart datum Sadeng masih "belum terverifikasi".
- Pasut historis: analisis T_TIDE (MATLAB), data PRS 2014; Formzahl 0,4139 (campuran condong ganda), RMSE 0,119 m, MAE 0,098 m, Bias 0,000 m.
- Analisis Admiralty 29 piantan (696 jam) dihitung langsung di web (client-side) dari CSV PRS 2014; menghasilkan konstanta harmonik 8 utama (M2, S2, N2, K1, O1, P1, M4, MS4) serta memperbarui nilai isoline datum pasut secara dinamis.
- Kontur komponen pasut (HAT, HHWL, MHWL, MHWS, MSL, MLWS, MLWL, LLWL, CD) diekstraksi real-time di atas DEMNAS memakai *Marching Squares*.
- Label hidrografi memakai "tertinggi/terendah prediksi 2026–2030" (bukan HHWL/LLWL).
- Bangunan 3D (`sadeng_bangunan_overture.geojson`): bangunan terukur lapangan diberi warna biru muda (`#93c5fd`), asumsi abu-abu terang (`#e2e8f0`). Extrusion memakai `tanahTerendah - 2` s/d `tanahTertinggi + tinggiBangunan` agar tidak melayang di lereng.
- Status pasut: NORMAL < M2+S2 (≈ MHWS); PASANG TINGGI ≥ M2+S2; PASANG EKSTREM ≥ M2+S2+K1+O1 (≈ HHWL); dihitung dari `ringkasan_pasut_sadeng.json`. Bukan peringatan resmi.
- **Objek Survei & Pinpoint (`loadSurveyObjects` & `buatPinpointMinimalis`)**:
  - 12 titik dari `sadeng_objek_survei.geojson` (`B01`–`B07`, `BWTR`, `M01`–`M03`, `PSR`).
  - **Atribut `overture_id` disembunyikan** dari tabel atribut modal info objek survei.
  - **Lightbox Galeri Foto Layar Penuh** (`#sadeng-photo-lightbox`): saat foto di modal diklik, muncul overlay gelap dengan judul di kiri atas, tombol tutup `✕` di kanan atas, foto besar di tengah, panah navigasi kiri/kanan (`‹`/`›`), indikator `1 / n`, dan deretan thumbnail di kiri bawah. Mendukung keyboard `←`, `→`, dan `Esc`.
  - **Posisi geotag / billboard**:
    - Ukuran kompak: font `9.5px`, `boxH: 18`, `padX: 7`, tangkai dinamis (`14px` / `18px` / `26px`).
    - Objek laut (`mercusuar`, `breakwater`) memakai `CallbackProperty` mengikuti `Math.max(elevTanah, tinggiAirTampilM) + 0.6` agar selalu di atas muka air saat slider pasut digeser.
    - Objek bangunan memakai `CallbackProperty` mengikuti `Math.max(elevTanah, tinggiAirTampilM) + tinggiBangunanM + extraStagger + 4.0` dengan `OFFSET_STAGGER_M` untuk mencegah label bertumpuk (`B01`: 2.0, `B02`: 7.0, `B03`: 11.5, `B04`: 3.5, `B05`: 3.0, `B06`: 4.5, `B07`: 5.0, `PSR`: 1.5).
    - Memakai `disableDepthTestDistance: Number.POSITIVE_INFINITY` dan `eyeOffset: new Cartesian3(0, 0, -5)` agar label tidak pernah terpotong permukaan air, terrain, maupun atap/tembok bangunan 3D.

## Status pengerjaan (per 17 Des 2026)
- **Selesai:**
  - UI 2 panel (kiri/kanan) + HUD atas (FPS/ms/status) + HUD bawah (arah, pitch, tinggi, muka air) + toggle mobile.
  - Basemap OSM/ESRI, Orthophoto Sadeng (opacity slider), pilihan terrain DEMNAS & DEMNAS Breakline.
  - Kontur topografi 25 m / 5 m, kontur komponen pasut (Marching Squares real-time).
  - Bangunan 3D Overture + terukur biru muda (anti-melayang), jalan poligon Overture.
  - Grafik pasut historis 2014, Analisis Admiralty 29 piantan otomatis, ringkasan T_TIDE 2014.
  - Timeline & prediksi pasut 2026–2030, status pasut, meteorologi Open-Meteo & hujan 3D, preset kamera.
  - Layer `Objek Survei & Pinpoint` (12 titik terbaru): modal info tanpa `overture_id`, Lightbox zoom foto layar penuh, stagger tinggi label anti-tumpuk, posisi dinamis di atas air (breakwater & mercusuar) dan di atas atap bangunan 3D.
- **Berikutnya (opsional / penyempurnaan):**
  1. Fine-tuning manual angka `OFFSET_STAGGER_M` atau `eyeOffset` jika masih ada sudut kamera tertentu yang membuat label saling bersinggungan.
  2. DEM pelabuhan baru (jika ada pembaruan point cloud / bathymetry) & unggah aset ion baru.
  3. Vegetasi; model SKP→GLB; optimasi.

## Alur Git dan deploy
- Kerja di cabang `perbaikan`: `npm.cmd run dev` → uji → `git add . ; git commit -m "..." ; git push`.
- Tayangkan: `git switch main ; git merge perbaikan ; git push ; git switch perbaikan` (Cloudflare build otomatis).
- Titik aman: tag `baseline`. Kembali: `git reset --hard baseline`.
- Jika terrain/ortofoto 401 di situs publik: variabel build `VITE_CESIUM_ION_TOKEN` belum terisi atau belum build ulang; batasi token ke domain situs dan aset terkait.

## Prompt pembuka untuk AI lain
> Saya melanjutkan proyek ini (konteks di atas). Baca dulu, jangan ubah apa pun. Lalu audit file yang saya lampirkan dan usulkan perubahan paling kecil untuk langkah berikutnya. Ikuti aturan kerja di atas.