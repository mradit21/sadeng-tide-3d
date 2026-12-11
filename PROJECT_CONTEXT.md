# PRGG · Sadeng Tide 3D — Konteks Proyek (handoff)

Letakkan file ini di akar repo. Tempel isinya di awal chat dengan AI/akun lain, lalu lampirkan hanya file yang akan diubah.
Jangan pernah menempel token, isi `.env`, atau kredensial.

## Tujuan
Dashboard Digital Twin web untuk pasang surut Pelabuhan Sadeng, Gunungkidul, DIY: terrain 3D, ortofoto, kontur, bangunan, jalan, permukaan air 3D yang bergerak mengikuti prediksi pasut, grafik pasut, cuaca. Proyek akademik mahasiswa Teknik Geodesi UGM.

## Stack dan lingkungan
- CesiumJS (^1.146), Vite (^8), JavaScript biasa (tanpa framework), Cesium ion untuk terrain dan ortofoto.
- Windows + VS Code, PowerShell: pakai `npm.cmd run dev|build|preview`.
- Kode: `src/main.js` (± 2000 baris, semua logika dan template panel), `src/style.css`, `index.html`.
- Data statis di `public/data/`: `rekonstruksi_pasut_sadeng.csv`, `prediksi_pasut_sadeng.csv`, `ringkasan_pasut_sadeng.json`, `sadeng_buildings_ortofoto.geojson`, `sadeng_kontur.geojson`, `sadeng_jalan_lebar.geojson`.
- Token Cesium ion: variabel `VITE_CESIUM_ION_TOKEN` (di `.env` lokal dan variabel **Build** di Cloudflare). Asset ID: terrain `6110338`, ortofoto `6110740`.

## Aturan kerja (wajib)
1. Audit dulu sebelum mengubah kode; jangan ubah arsitektur/framework.
2. Satu langkah per langkah; tunggu konfirmasi sebelum perubahan besar.
3. Jangan ubah datum/offset tanpa alasan geodetik.
4. Siklus: Inspect → Analyze → Plan → Implement → Test → Validate → Document.
5. Format jawaban teknis: masalah, penyebab, file yang dibuka, kode, langkah bertahap, alasan teknis/geospasial, cara uji. Jawaban ringkas dan efisien.
6. Pertahankan semua id elemen DOM yang sudah dipakai logika (mis. `basemapSelect`, `orthoToggle`, `tinggiNolAir`, dst.).

## Keputusan teknis penting
- Tinggi air 3D = `tideZeroEllipsoidM` (awal 25,18 m, dugaan undulasi EGM2008 di stasiun) + prediksi relatif MSL. Nilai ini bisa diubah pengguna lewat panel "Acuan tinggi air"; chart datum Sadeng masih "belum terverifikasi".
- Pasut: analisis T_TIDE (MATLAB), data PRS 2014; Formzahl 0,414, RMSE 0,119 m, MAE 0,098 m. Lonjakan PRS 28 Sep 2014 ditangani di MATLAB, bukan di web.
- Label hidrografi memakai "tertinggi/terendah prediksi 2026–2030" (bukan HHWL/LLWL).
- Bangunan Overture: 385 fitur, tinggi asumsi 5 m. Kontur DEMNAS 5 m (indeks 25 m). Jalan Overture berupa poligon berlebar asumsi per kelas.
- Status pasut (langkah 3): NORMAL < M2+S2 (≈ MHWS); PASANG TINGGI ≥ M2+S2; PASANG EKSTREM ≥ M2+S2+K1+O1 (≈ HHWL); dihitung dari `ringkasan_pasut_sadeng.json`. Bukan peringatan resmi.

## Status pengerjaan (per 11 Des 2026)
- Selesai: langkah 2–4 (akordeon, status pasut, kartu cuaca lengkap, hujan 3D, preset kamera, layout HP). main = perbaikan, deploy Cloudflare.
- Berikutnya (urut):
  1. DEM pelabuhan: DEMNAS raw + 25,18 (elipsoid konstan), tambalan DTM point cloud di darat, poligon kolam; unggah aset ion baru.
  2. Langkah 5: garis datum pasut, dibuat dari DEM baru.
  3. Vegetasi; model SKP→GLB; optimasi.

## Alur Git dan deploy
- Kerja di cabang `perbaikan`: `npm.cmd run dev` → uji → `git add . ; git commit -m "..." ; git push`.
- Tayangkan: `git switch main ; git merge perbaikan ; git push ; git switch perbaikan` (Cloudflare build otomatis).
- Titik aman: tag `baseline`. Kembali: `git reset --hard baseline`.
- Jika terrain/ortofoto 401 di situs publik: variabel build `VITE_CESIUM_ION_TOKEN` belum terisi atau belum build ulang; batasi token ke domain situs dan aset terkait.

## Prompt pembuka untuk AI lain
> Saya melanjutkan proyek ini (konteks di atas). Baca dulu, jangan ubah apa pun. Lalu audit file yang saya lampirkan dan usulkan perubahan paling kecil untuk langkah berikutnya. Ikuti aturan kerja di atas.
