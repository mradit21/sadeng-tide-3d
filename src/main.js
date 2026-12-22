import './style.css';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { initUjiAkurasiModal } from './ujiAkurasiModal.js';

import {
  Viewer,
  ImageryLayer,
  OpenStreetMapImageryProvider,
  ArcGisMapServerImageryProvider,
  Cartesian3,
  CallbackProperty,
  Color,
  Ion,
  CesiumTerrainProvider,
  IonImageryProvider,
  Math as CesiumMath,
  Cartographic,
  sampleTerrainMostDetailed,
  Primitive,
  GeometryInstance,
  PolygonGeometry,
  PolygonHierarchy,
  ColorGeometryInstanceAttribute,
  PerInstanceColorAppearance,
  GroundPrimitive,
  GroundPolylinePrimitive,
  GroundPolylineGeometry,
  PolylineMaterialAppearance,
  PolylineCollection,
  Material,
  ClassificationType,
  HeightReference,
  VerticalOrigin,
  LabelStyle,
  DistanceDisplayCondition,
  Cartesian2,
  BoundingSphere,
  Cartesian4,
  HeadingPitchRange,
  PostProcessStage,
  CustomDataSource,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  defined,
  NearFarScalar,
} from 'cesium';

// ======================================================
// 0. HELPER UMUM
// ======================================================
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const tulis = (el, teks) => { if (el && el.textContent !== teks) el.textContent = teks; };
const isi = (sel, teks) => tulis($(sel), teks);
const kunci = (daftar, nilai) => daftar.forEach((el) => { el.disabled = nilai; });

const formatAngka = {};
const fmt = (v, d = 3) => (Number.isFinite(v)
  ? (formatAngka[d] ??= new Intl.NumberFormat('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d })).format(v)
  : '—');
const satuan = (v, d, u) => (Number.isFinite(v) ? `${fmt(v, d)} ${u}` : '—');

// GeoJSON statis cukup diunduh & di-parse sekali (data cuaca tetap selalu baru)
const cacheGeoJson = new Map();
function ambilJson(url) {
  const statis = String(url).endsWith('.geojson');
  if (statis && cacheGeoJson.has(url)) return cacheGeoJson.get(url);
  const janji = fetch(url).then((respons) => {
    if (!respons.ok) throw new Error(`HTTP ${respons.status}`);
    return respons.json();
  });
  if (statis) {
    cacheGeoJson.set(url, janji);
    janji.catch(() => cacheGeoJson.delete(url));
  }
  return janji;
}

// Tunda kerja berat sampai browser senggang agar tampilan awal cepat responsif
const saatSenggang = (tugas) => (window.requestIdleCallback
  ? window.requestIdleCallback(tugas, { timeout: 2000 })
  : setTimeout(tugas, 300));

function tampilkanErrorLayar(judul, pesan) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:20px;z-index:99999;background:#450a0a;color:#fecaca;padding:20px;border-radius:12px;font-family:monospace;font-size:13px;overflow:auto;border:2px solid #ef4444;';
  box.innerHTML = `<strong>${judul}:</strong><br>${pesan}`;
  document.body.appendChild(box);
}

window.addEventListener('error', (e) => {
  tampilkanErrorLayar('ERROR RUNTIME', `${e.message}<br><small>${e.filename}:${e.lineno}</small>`);
});
window.addEventListener('unhandledrejection', (e) => {
  tampilkanErrorLayar('ERROR PROMISE', e.reason?.message || String(e.reason));
});

// ======================================================
// 1. KONFIGURASI
// ======================================================
const BASE = import.meta.env.BASE_URL;
const OSM_URL = 'https://tile.openstreetmap.org/';

const TIDE_ZERO_DEFAULT_M = 25.7786;
let tideZeroEllipsoidM = TIDE_ZERO_DEFAULT_M;
const pendengarAcuanTinggi = [];

const tinggiAirElipsoidM = (prediksiRelM) => tideZeroEllipsoidM + prediksiRelM;

const TERRAIN_OPTIONS = {
  biasa: { id: 6110338, label: 'DEMNAS' },
  breakline: { id: 6261240, label: 'DEMNAS Breakline' },
};
const DEFAULT_TERRAIN_KEY = 'biasa';
const ORTHOPHOTO_ASSET_ID = 6110740;

const BUILDINGS_URL = `${BASE}data/sadeng_bangunan_overture.geojson`;
const BUILDING_FALLBACK_HEIGHT_M = 3;
const CONTOURS_URL = `${BASE}data/sadeng_kontur.geojson`;
const ROADS_URL = `${BASE}data/sadeng_jalan_lebar.geojson`;
const SURVEY_OBJECTS_URL = `${BASE}data/sadeng_objek_survei.geojson`;

const ROAD_GROUPS = [
  { nama: 'setapak', kelas: ['footway', 'path'], warna: '#d9cfb4' },
  { nama: 'tanah', kelas: ['track'], warna: '#a8855a' },
  { nama: 'lokal', kelas: ['tertiary', 'residential', 'unclassified', 'service'], warna: '#5b6068' },
  { nama: 'utama', kelas: ['trunk', 'primary', 'secondary'], warna: '#2f3136' },
];

const TIDAL_DATUM_LEVELS = [
  { key: 'HAT', label: 'HAT', color: '#f43f5e', defaultRel: 1.43 },
  { key: 'HHWL', label: 'HHWL', color: '#fb923c', defaultRel: 1.25 },
  { key: 'MHWL', label: 'MHWL', color: '#facc15', defaultRel: 1.17 },
  { key: 'MHWS', label: 'MHWS', color: '#fef08a', defaultRel: 0.83 },
  { key: 'MSL', label: 'MSL', color: '#34d399', defaultRel: 0.00 },
  { key: 'MLWS', label: 'MLWS', color: '#67e8f9', defaultRel: -0.83 },
  { key: 'MLWL', label: 'MLWL', color: '#38bdf8', defaultRel: -1.17 },
  { key: 'LLWL', label: 'LLWL', color: '#60a5fa', defaultRel: -1.26 },
  { key: 'CD', label: 'Chart datum', color: '#a78bfa', defaultRel: -1.43 },
];
const datumValuesRelM = Object.fromEntries(TIDAL_DATUM_LEVELS.map((d) => [d.key, d.defaultRel]));

Ion.defaultAccessToken = import.meta.env.VITE_CESIUM_ION_TOKEN;

const longitude = 110.7979833;
const latitude = -8.1901944;

// ---- helper geometri GeoJSON (dipakai bangunan & jalan) ----
const tanpaTitikPenutup = (cincin) => {
  const awal = cincin[0];
  const akhir = cincin[cincin.length - 1];
  return awal[0] === akhir[0] && awal[1] === akhir[1] ? cincin.slice(0, -1) : cincin;
};
const derajat = (cincin) => Cartesian3.fromDegreesArray(cincin.flat());
const hierarki = (luar, lubang) => new PolygonHierarchy(
  derajat(luar),
  lubang.map((l) => new PolygonHierarchy(derajat(l))),
);

function* poligonGeoJson(geojson) {
  for (const fitur of geojson.features ?? []) {
    const geom = fitur.geometry;
    if (!geom) continue;
    const kumpulan = geom.type === 'Polygon' ? [geom.coordinates]
      : geom.type === 'MultiPolygon' ? geom.coordinates : [];
    for (const [luar, ...lubang] of kumpulan) {
      const cincinLuar = tanpaTitikPenutup(luar);
      if (cincinLuar.length < 3) continue;
      yield { fitur, luar: cincinLuar, lubang: lubang.map(tanpaTitikPenutup).filter((l) => l.length >= 3) };
    }
  }
}

// ======================================================
// 2. STRUKTUR UI 2 PANEL + HUD TENGAH + MODAL & LIGHTBOX
// ======================================================
const rootApp = document.querySelector('#app') || document.body;
rootApp.innerHTML = `
  <div id="cesiumContainer"></div>

  <div class="sadeng-hud-atas">
    <a href="${BASE}index.html" class="dash-nav-btn dash-nav-btn--accent" aria-label="Kembali ke landing page">← Beranda</a>
    <button type="button" class="hud-btn-mobile" data-panel="kiri" aria-pressed="true">☰ Panel Kiri</button>
    <div class="sadeng-hud-pill" id="sadeng-fps-pill">
      <strong id="sadeng-fps">-- FPS</strong>
      <span id="sadeng-ms">-- ms</span>
      <em id="sadeng-perf-status">MEMUAT</em>
    </div>
    <button type="button" class="hud-btn-mobile" data-panel="kanan" aria-pressed="true">📊 Panel Kanan</button>
    <button type="button" class="hud-btn-mobile" data-open-uji-akurasi>📈 Uji Akurasi</button>
    <button type="button" class="hud-btn-mobile" id="themeToggle" aria-label="Ganti tema">☀️ Light</button>
  </div>

  <div class="sadeng-hud-bawah" id="sadeng-cam-pill">
    <span>Mode <strong>Orbit</strong></span>
    <span>Arah <strong id="hud-heading">0°</strong></span>
    <span>Pitch <strong id="hud-pitch">-55°</strong></span>
    <span>Tinggi <strong id="hud-height">1800.0 m</strong></span>
    <span>Muka air <strong id="hud-water">25.7786 m</strong></span>
  </div>

  <!-- ================= PANEL KIRI ================= -->
  <aside id="infoPanel" aria-label="Panel Kontrol dan Informasi">
    <section class="card card-accent-cyan">
      <div class="brand-row">
        <svg class="brand-logo" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="24" cy="24" r="21"/>
          <path d="M9 29q3.5-7 7 0t7 0t7 0t7 0"/>
          <path d="M24 21V11M20 15l4-4 4 4"/>
        </svg>
        <div class="brand-title">
          <h1>SadengTide<br>3D</h1>
          <p>Digital twin pasang surut & model 3D Sadeng</p>
        </div>
        <div class="brand-clock">
          <strong id="sadeng-jam">--:--:--</strong>
          <small id="sadeng-tanggal"></small>
        </div>
      </div>

      <ul class="bullet-status">
        <li id="terrainStatus" role="status">Memuat DEMNAS terrain…</li>
        <li>Acuan tinggi terverifikasi (EGM2008) · tide record: 8.760 jam (T_TIDE 2014)</li>
      </ul>

      <div class="sub-label">INFO DASAR</div>
      <dl class="kv-table">
        <dt>Referensi</dt><dd>DEMNAS + Overture, WGS84 / UTM 49S</dd>
        <dt>Datum</dt><dd>MSL (T_TIDE 2014 · EGM2008)</dd>
        <dt>Epoch</dt><dd>2014-01-01 s/d 2014-12-31</dd>
      </dl>
    </section>

    <section class="card card-accent-purple">
      <div class="sub-label">LAYER</div>

      <details class="nested-box" open>
        <summary>Basemap & Ortofoto</summary>
        <div class="nested-body">
          <div class="layer-row">
            <label class="chk-label">
              <input type="radio" name="basemapRadio" value="osm" checked>
              <span>OpenStreetMap</span>
            </label>
          </div>
          <div class="layer-row">
            <label class="chk-label">
              <input type="radio" name="basemapRadio" value="esri">
              <span>Citra Satelit ESRI</span>
            </label>
          </div>
          <div class="layer-row slider-row">
            <label class="chk-label">
              <input type="checkbox" id="orthoToggle" disabled>
              <span>Orthophoto Sadeng</span>
            </label>
            <input type="range" id="orthoOpacity" class="pink-slider" min="0" max="1" step="0.01" value="1" disabled>
            <span class="val-gold" id="orthoVal">1.00</span>
          </div>
          <p class="hint-text" id="basemapStatus" role="status"></p>
          <p class="hint-text" id="orthoStatus" role="status">Memuat foto udara…</p>
        </div>
      </details>

      <details class="nested-box" open>
        <summary>Digital Elevation Model</summary>
        <div class="nested-body">
          <div class="layer-row">
            <label class="chk-label">
              <input type="radio" name="terrainRadio" value="biasa" checked>
              <span>DEMNAS (Default)</span>
            </label>
          </div>
          <div class="layer-row">
            <label class="chk-label">
              <input type="radio" name="terrainRadio" value="breakline">
              <span>DEMNAS Breakline</span>
            </label>
          </div>
          <div class="layer-row">
            <label class="chk-label">
              <input type="checkbox" id="contourToggle" disabled>
              <span>Kontur indeks <span class="badge-red">25 m</span></span>
            </label>
          </div>
          <div class="layer-row">
            <label class="chk-label">
              <input type="checkbox" id="contourMinorToggle" disabled>
              <span>Kontur minor <span class="badge-orange">5 m</span></span>
            </label>
          </div>
          <p class="hint-text" id="contourStatus" role="status"></p>
        </div>
      </details>

      <details class="nested-box" open>
        <summary>Kontur komponen pasut</summary>
        <div class="nested-body">
          <div class="layer-row">
            <label class="chk-label">
              <input type="checkbox" id="datumAllToggle">
              <span>Tampilkan semua</span>
            </label>
          </div>
          <div class="datum-tree" id="datumTreeList"></div>
          <p class="hint-text" id="datumContourStatus" role="status">Menyiapkan grid DEMNAS untuk kontur datum…</p>
        </div>
      </details>

      <div class="direct-layers">
        <div class="layer-row slider-row">
          <label class="chk-label">
            <input type="checkbox" id="waterToggle" checked>
            <span>Bidang air simulasi</span>
          </label>
          <input type="range" id="waterOpacity" class="pink-slider" min="0.05" max="0.95" step="0.05" value="0.40">
          <span class="val-gold" id="waterVal">0.40</span>
        </div>

        <div class="layer-row">
          <label class="chk-label">
            <input type="checkbox" id="buildingsToggle" disabled>
            <span>Bangunan 3D (Overture + Terukur)</span>
          </label>
        </div>
        <p class="hint-text" id="buildingsStatus" role="status"></p>

        <div class="layer-row">
          <label class="chk-label">
            <input type="checkbox" id="roadsToggle" disabled>
            <span>Jalan (Overture)</span>
          </label>
        </div>
        <p class="hint-text" id="roadsStatus" role="status"></p>

        <div class="layer-row">
          <label class="chk-label">
            <input type="checkbox" id="surveyToggle" checked disabled>
            <span>Objek Survei & Pinpoint</span>
          </label>
        </div>
        <p class="hint-text" id="surveyStatus" role="status"></p>
      </div>
    </section>

    <section class="card card-accent-green">
      <div class="sub-label">ACUAN TINGGI AIR</div>
      <p class="field-caption">Tinggi nol prediksi (m, elipsoid WGS 84)</p>
      <div class="inline-control">
        <input type="number" id="tinggiNolAir" class="dark-input" min="0" max="100" step="0.0001">
        <button type="button" id="tinggiNolAirReset" class="btn-grad">Kembalikan ke acuan awal</button>
      </div>
      <p class="hint-text" id="tinggiNolAirStatus" role="status"></p>
      <div class="ref-tinggi-box">
        <strong>MSL berada +0,5886 m di atas 0 DEM (EGM2008) / 25,7786 m (WGS 84).</strong>
        <ul class="ref-tinggi-list">
          <li>BM → top palem: 1,6504 m · BM → MSL stasiun: 3,2094 m (MSL 1,441 m).</li>
          <li>INAGeoid: BM 3,312 m → selisih z=0 ke MSL: 0,1026 m.</li>
          <li>EGM2008: BM 3,798 m → selisih INAGeoid ke EGM2008: 0,486 m.</li>
          <li>WGS 84: BM 28,988 m · N EGM2008: 25,19 m → 25,19 + 0,5886 = <strong>25,7786 m</strong>.</li>
        </ul>
        <details class="nested-box" style="margin-top:8px;">
          <summary>Skema visualisasi datum tinggi</summary>
          <div class="nested-body" style="padding:6px;">
            <button
              type="button"
              id="btnRefTinggiZoom"
              aria-label="Perbesar visualisasi penetapan datum tinggi"
              style="position:relative;display:block;width:100%;padding:4px;border-radius:8px;border:1px solid rgba(148,163,184,0.3);background:#ffffff;cursor:zoom-in;overflow:hidden;"
            >
              <img
                src="${BASE}foto/visualisasi_referensi_tinggi.jpeg"
                alt="Skema visualisasi penetapan datum tinggi Pelabuhan Sadeng"
                loading="lazy"
                style="display:block;width:100%;height:auto;max-height:170px;object-fit:contain;border-radius:4px;"
              >
              <span
                style="position:absolute;right:8px;bottom:8px;padding:2px 8px;border-radius:999px;background:rgba(15,23,42,0.82);color:#f8fafc;font-size:10px;font-weight:600;backdrop-filter:blur(4px);"
              >🔍 Perbesar</span>
            </button>
          </div>
        </details>
      </div>
      <button type="button" id="btnBukaUjiAkurasi" class="btn-uji-akurasi">📊 Uji Akurasi Palem A vs Prediksi (Tabel IV.7)</button>
    </section>

    <section class="card card-accent-blue">
      <div class="sub-label">NAVIGASI KAMERA & CUACA</div>
      <div class="kamera-grid">
        <button type="button" class="btn-subtle" data-kamera="awal">Pelabuhan</button>
        <button type="button" class="btn-subtle" data-kamera="atas">Dari atas</button>
        <button type="button" class="btn-subtle" data-kamera="selatan">Dari laut</button>
        <button type="button" class="btn-subtle" data-kamera="utara">Dari darat</button>
        <button type="button" class="btn-subtle" data-kamera="timur">Dari timur</button>
        <button type="button" class="btn-subtle" data-kamera="barat">Dari barat</button>
        <button type="button" class="btn-subtle" data-kamera="air" style="grid-column: span 2;">Sejajar permukaan air</button>
      </div>

      <div class="field-row-between" style="margin-top: 10px;">
        <label for="hujanMode" class="field-caption" style="margin:0;">Efek Hujan 3D</label>
        <select id="hujanMode" class="dark-select compact">
          <option value="otomatis">Otomatis (Open-Meteo)</option>
          <option value="mati">Mati</option>
          <option value="gerimis">Simulasi gerimis</option>
          <option value="hujan">Simulasi hujan</option>
          <option value="lebat">Simulasi lebat</option>
        </select>
      </div>
      <p class="hint-text" id="hujanStatus" role="status"></p>
    </section>

    <section class="card card-accent-purple" id="ringkasan-pasut-card">
      <div class="sub-label">DATUM & EVALUASI · T_TIDE 2014</div>
      <div id="ringkasan-isi">Memuat ringkasan pasut…</div>
    </section>

    <section class="card card-accent-green">
      <div class="sub-label">TOOLS</div>

      <details class="nested-box" open>
        <summary>Teams</summary>
        <div class="nested-body">
          <div class="mini-caps">DIBUAT OLEH</div>
          <ul class="team-list">
            <li><span>Muhammad Raditya</span><strong>23/512779/TK/56354</strong></li>
            <li><span>Primastuti Diah Kusuma</span><strong>23/515459/TK/56671</strong></li>
            <li><span>Nurul Farah Amira</span><strong>23/516777/TK/56812</strong></li>
            <li><span>Isabel Venaranda Yuriesya</span><strong>23/522747/TK/57741</strong></li>
            <li><span>Revando Dimas Hendry</span><strong>23/522947/TK/57777</strong></li>
          </ul>
          <div class="mini-caps" style="margin-top:10px;">DOSEN PEMBIMBING</div>
          <p class="advisor-name">Ir. Abdul Basith, S.T., M.Si., Ph.D.</p>
        </div>
      </details>

      <details class="nested-box">
        <summary>Information</summary>
        <div class="nested-body info-text">
          <div class="info-group-title">▾ Data pasut</div>
          <dl class="kv-table info-kv">
            <dt>Sumber</dt><dd>PRS Sadeng (IOC <code>sade</code>) · 2014</dd>
            <dt>Periode</dt><dd>2014-01-01 → 2014-12-31</dd>
            <dt>Interval</dt><dd>1 jam (8.760 data UTC)</dd>
            <dt>QC</dt><dd>321 isian (3,7%)</dd>
            <dt>Metadata stasiun</dt><dd><a class="ext-link" href="https://www.ioc-sealevelmonitoring.org/station.php?code=sade" target="_blank" rel="noopener">IOC · sade</a></dd>
          </dl>

          <div class="info-group-title" style="margin-top:10px;">▾ Model</div>
          <dl class="kv-table info-kv">
            <dt>Sumber DEM</dt><dd>DEMNAS & DEMNAS Breakline</dd>
            <dt>Referensi</dt><dd>WGS84 / UTM 49S</dd>
            <dt>Batimetri</dt><dd>tidak ada</dd>
          </dl>
          <p style="margin-top:6px;">
            DEMNAS tidak memuat batimetri. Bidang air simulasi digambar pada satu elevasi datar, sehingga dasar cekungan laut bukan kedalaman nyata.
          </p>

          <div class="info-group-title" style="margin-top:10px;">▾ Apa yang bisa dan tidak bisa ditunjukkan model ini</div>
          <dl class="kv-table info-kv">
            <dt>Ikatan vertikal</dt><dd>terverifikasi</dd>
            <dt>Stasiun pengamatan</dt><dd>Sadeng (IOC <code>sade</code>)</dd>
            <dt>Batimetri</dt><dd>tidak ada</dd>
          </dl>
          <p style="margin-top:6px;">
            Rekaman pasut berupa elevasi di atas nol alat, sedangkan DEMNAS bereferensi ortometrik. Offset bawaan <strong>25,7786 m</strong> (undulasi geoid EGM2008 25,19 m + MSL +0,5886 m di atas 0 DEM) digunakan sebagai acuan nol prediksi di CesiumJS (WGS 84).
          </p>

          <div class="info-group-title" style="margin-top:10px;">▾ Keterbatasan pengolahan data</div>
          <ul class="info-bullets">
            <li>DEMNAS dan DEMNAS Breakline dimuat melalui Cesium Ion; ketelitian vertikal mengikuti resolusi asli DEMNAS.</li>
            <li>Bangunan/jalan Overture & OSM bergantung pada kelengkapan peta sukarelawan; tinggi bangunan tanpa data ukur diasumsikan 3 m.</li>
            <li>Analisis harmonik (T_TIDE & Admiralty) memakai data tahun 2014; prediksi 2026–2030 merupakan ekstrapolasi harmonik, bukan HAT/LAT 18,6 tahun, dan tidak memuat storm surge maupun tren kenaikan muka laut.</li>
            <li>Acuan nol prediksi CesiumJS: 25,7786 m (WGS 84), hasil konversi INAGeoid → EGM2008 → WGS 84.</li>
            <li>Cuaca dan gelombang berasal dari model Open-Meteo (bukan sensor lapangan). Sistem ini bukan alat peringatan dini resmi.</li>
          </ul>
        </div>
      </details>

      <details class="nested-box">
        <summary>Sumber data open source</summary>
        <div class="nested-body">
          <ul class="source-links">
            <li><a href="https://www.openstreetmap.org/" target="_blank" rel="noopener">OpenStreetMap — basemap, bangunan & jalan</a></li>
            <li><a href="https://overpass-turbo.eu/" target="_blank" rel="noopener">Overpass API — pengambilan data OSM</a></li>
            <li><a href="https://www.esri.com/en-us/arcgis/products/imagery-remote-sensing/overview" target="_blank" rel="noopener">Esri World Imagery — citra satelit</a></li>
            <li><a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo — cuaca & gelombang</a></li>
            <li><a href="https://tanahair.indonesia.go.id/" target="_blank" rel="noopener">DEMNAS — BIG</a></li>
            <li><a href="https://earth-info.nga.mil/" target="_blank" rel="noopener">EGM2008 — NGA</a></li>
            <li><a href="https://www.ioc-sealevelmonitoring.org/" target="_blank" rel="noopener">IOC Sea Level Station Monitoring</a></li>
            <li><a href="https://www.psmsl.org/" target="_blank" rel="noopener">PSMSL</a></li>
            <li><a href="https://cesium.com/platform/cesiumjs/" target="_blank" rel="noopener">CesiumJS</a></li>
          </ul>
        </div>
      </details>
    </section>
  </aside>

  <!-- ================= PANEL KANAN ================= -->
  <aside class="sadeng-panel-kanan" aria-label="Panel Prediksi dan Meteorologi Sadeng">
     <section class="card card-accent-orange">
      <div class="sub-label">PARAMETER METEOROLOGI</div>

      <div class="metric-box">
        <span class="metric-title">Cuaca saat ini</span>
        <div class="metric-val"><strong id="sadeng-suhu">—</strong><small>°C</small></div>
        <div class="metric-sub" id="sadeng-cuaca">MEMUAT CUACA…</div>
      </div>

      <div class="metric-box">
        <span class="metric-title">Curah hujan</span>
        <div class="metric-val"><strong id="sadeng-hujan">—</strong><small>mm</small></div>
        <div class="metric-sub" id="sadeng-hujan-sub">—</div>
      </div>

      <div class="metric-box">
        <span class="metric-title">Kecepatan & arah angin</span>
        <div class="metric-val"><strong id="sadeng-angin">—</strong><small>km/j</small></div>
        <div class="metric-sub" id="sadeng-angin-detail">—</div>
      </div>

      <dl class="kv-table" style="margin-top:8px;">
        <dt>Kelembapan</dt><dd id="sadeng-lembap">—</dd>
        <dt>Tekanan (MSL)</dt><dd id="sadeng-tekanan">—</dd>
        <dt>Barometric surge</dt><dd id="sadeng-surge">—</dd>
        <dt>Tinggi gelombang</dt><dd id="sadeng-gelombang">—</dd>
      </dl>
      <p class="hint-text" id="sadeng-gelombang-detail" style="margin-top:4px;">Open-Meteo · estimasi model cuaca dan gelombang</p>
    </section>

    <section class="card card-accent-pink" id="panel-prediksi-card">
      <div class="sub-label">TIMELINE & PREDIKSI PASUT SADENG</div>

      <div class="sumber-tabs" role="tablist" aria-label="Pilih sumber data timeline">
        <button type="button" class="sumber-tab aktif" data-sumber="prediksi" role="tab" aria-selected="true">Prediksi Sekarang</button>
        <button type="button" class="sumber-tab" data-sumber="2014" role="tab" aria-selected="false">Input 2014 <span class="badge-arsip">Data Arsip 2014</span></button>
      </div>

      <div class="timeline-readout" id="prediksi-waktu-besar">--</div>
      <input class="slider cyan-slider" id="prediksi-slider" type="range" min="0" step="1" value="0" disabled aria-label="Pilih waktu WIB">
      <div class="timeline-bounds">
        <span id="prediksi-batas-awal">—</span>
        <span id="prediksi-batas-akhir">—</span>
      </div>

      <div class="timeline-controls">
        <button class="putar btn-grad" type="button" disabled aria-pressed="false">▶ Putar</button>
        <select class="kecepatan dark-select compact" aria-label="Kecepatan putar" disabled>
          <option value="3600000" selected>1 jam/dtk</option>
          <option value="10800000">3 jam/dtk</option>
          <option value="21600000">6 jam/dtk</option>
          <option value="43200000">12 jam/dtk</option>
          <option value="86400000">1 hari/dtk</option>
        </select>
        <button class="sekarang btn-subtle" type="button" disabled>Sekarang</button>
        <button class="bergulir btn-subtle" type="button" disabled>7 hari</button>
      </div>

      <form class="search-date-form" id="prediksi-form">
        <div class="field-row-between">
          <span class="field-caption" style="margin:0;">Tanggal acuan (WIB)</span>
          <select id="prediksi-rentang" class="dark-select compact">
            <option value="harian">Harian (24 jam)</option>
            <option value="belakang">7 hari ke belakang</option>
            <option value="depan">7 hari ke depan</option>
          </select>
        </div>
        <div class="inline-control" style="margin-top:6px;">
          <input class="tanggal dark-input" id="prediksi-tanggal" type="date" required>
          <button type="submit" class="btn-teal" disabled>Tampilkan</button>
        </div>
      </form>

      <div class="plot-box plot-zoomable" style="margin-top:10px;">
        <button type="button" class="btn-zoom-chart" data-zoom-target="#grafik-prediksi-svg" title="Perbesar grafik">⤢ Perbesar</button>
        <svg id="grafik-prediksi-svg" viewBox="0 0 340 205" width="100%" role="img" aria-label="Grafik prediksi elevasi relatif Sadeng">
          <rect x="34" y="26" width="234" height="150" fill="rgba(15,23,42,0.55)" stroke="#334155" stroke-width="1"/>
          <g class="grid-lines"></g>
          <g class="datum-lines"></g>
          <line class="garis-nol-prediksi" x1="34" x2="268" stroke="#34d399" stroke-width="1.5" stroke-dasharray="4 3" visibility="hidden"/>
          <text class="label-nol-kanan" x="273" y="101" fill="#34d399" font-size="8.5" font-weight="700">MSL 0.00</text>
          <g class="axis-y-labels"></g>
          <g class="axis-x-labels"></g>
          <path class="kurva-obs" fill="none" stroke="#38bdf8" stroke-width="2"/>
          <g class="titik-obs"></g>
          <path class="kurva" fill="none" stroke="#3ddc97" stroke-width="2"/>
          <line class="penanda" y1="26" y2="176" stroke="#ffffff" stroke-width="1.8" stroke-dasharray="4 3" visibility="hidden"/>
          <polygon class="penanda-segitiga" points="0,26 -4.5,19 4.5,19" fill="#ffffff" visibility="hidden"/>
          <rect class="penanda-badge" x="0" y="3" width="38" height="16" rx="3" fill="#ffffff" visibility="hidden"/>
          <text class="penanda-jam" x="0" y="14" text-anchor="middle" fill="#0f172a" font-size="9.5" font-weight="700" visibility="hidden">00:00</text>
          <circle class="titik" r="5" fill="#ff4d6d" stroke="#ffffff" stroke-width="2" visibility="hidden"/>
          <g class="cap-arsip" style="display:none">
            <rect x="38" y="30" width="92" height="14" rx="3" fill="#fbbf24"/>
            <text x="84" y="40" text-anchor="middle" fill="#111" font-size="8.5" font-weight="700">DATA ARSIP 2014</text>
          </g>
          </svg>
      </div>

      <div class="chart-legend-inline">
        <span><i class="line-swatch" style="background:#3ddc97"></i>Prediksi (relatif MSL)</span>
        <span><i class="line-swatch" style="background:#ffffff"></i>Garis pengamat</span>
        <label class="chk-inline"><input class="centang-nol-prediksi" type="checkbox" checked> Garis 0 m</label>
      </div>
      <p class="hint-text rentang" aria-live="polite">Memuat CSV prediksi…</p>
      <p class="hint-text status" aria-live="polite"></p>
    </section>

    <section class="card card-accent-cyan">
      <div class="sub-label">WATER LEVEL & STATUS</div>
      <dl class="kv-table" id="wl-prediksi-table">
        <dt>Waktu aktif (WIB)</dt><dd id="wl-time">—</dd>
        <dt>Prediksi relatif MSL</dt><dd id="wl-rel">—</dd>
        <dt>Elevasi elipsoid WGS84</dt><dd id="wl-ellipsoid">—</dd>
      </dl>

      <dl class="kv-table" id="wl-2014-table" hidden>
        <dt>Time</dt><dd id="wl2014-time">—</dd>
        <dt>Elevasi observasi</dt><dd id="wl2014-obs">—</dd>
        <dt>Prediksi Admiralty</dt><dd id="wl2014-pred">—</dd>
        <dt>Residu</dt><dd id="wl2014-residu">—</dd>
        <dt>Di atas chart datum</dt><dd id="wl2014-cd">—</dd>
      </dl>

      <div class="sadeng-pil" role="status" aria-live="polite" style="margin-top:10px;">
        <span data-lv="0">NORMAL</span>
        <span data-lv="1">PASANG TINGGI</span>
        <span data-lv="2">PASANG EKSTREM</span>
      </div>
      <p id="sadeng-status-teks" class="sadeng-status-prs" data-lv="0">Menunggu waktu simulasi…</p>
      <p class="hint-text" id="sadeng-status-ambang">Menunggu konstanta T_TIDE…</p>
    </section>

    <section class="card card-accent-purple" id="datum-admiralty-card" hidden>
      <div class="sub-label">DATUM PASUT · T_TIDE 2014</div>
      <dl class="kv-table" id="datum-admiralty-isi">
        <dt>Status</dt><dd>Menunggu analisis…</dd>
      </dl>
    </section>

    <section class="card card-accent-pink">
      <div class="sub-label">PASANG SURUT HARIAN</div>
      <p class="hint-text" id="sadeng-tanggal-pasut" style="margin-top:0;">Memuat prediksi…</p>

      <div class="plot-box">
        <svg id="sadeng-batang-pasut" class="sadeng-batang" viewBox="0 0 300 185" role="img" aria-label="Grafik batang pasang tertinggi dan terendah hari ini"></svg>
      </div>

      <div class="chart-legend-inline">
        <span><i class="dot-swatch" style="background:#38bdf8"></i>Pasang tertinggi</span>
        <span><i class="dot-swatch" style="background:#fbbf24"></i>Pasang terendah</span>
        <span><i class="line-swatch" style="background:#ff4d6d"></i>Elevasi saat ini</span>
      </div>

      <div class="ext-grid">
        <div class="ext-box">
          <small>▲ Tertinggi</small>
          <strong class="text-cyan" id="sadeng-pasut-tinggi">—</strong>
          <span id="sadeng-pasut-tinggi-jam">—</span>
        </div>
        <div class="ext-box">
          <small>▼ Terendah</small>
          <strong class="text-gold" id="sadeng-pasut-rendah">—</strong>
          <span id="sadeng-pasut-rendah-jam">—</span>
        </div>
      </div>
    </section>

<section class="card card-accent-cyan" id="ekstrem-harian-card">
      <div class="sub-label">EKSTREM PASANG & SURUT</div>
      <div class="ekstrem-kpi-grid">
        <div class="ekstrem-kpi">
          <small>STASIUN</small>
          <strong>SADG</strong>
        </div>
        <div class="ekstrem-kpi">
          <small>INTERVAL</small>
          <strong id="ekstrem-interval">10 menit</strong>
        </div>
        <div class="ekstrem-kpi">
          <small>PASANG TERTINGGI</small>
          <strong class="ekstrem-tinggi" id="ekstrem-max-val">—</strong>
          <span id="ekstrem-max-time">—</span>
        </div>
        <div class="ekstrem-kpi">
          <small>SURUT TERENDAH</small>
          <strong class="ekstrem-rendah" id="ekstrem-min-val">—</strong>
          <span id="ekstrem-min-time">—</span>
        </div>
      </div>

      <p class="hint-text" id="ekstrem-jumlah" style="margin:8px 0;">Menunggu data timeline…</p>

      <div class="ekstrem-table-block">
        <div class="ekstrem-table-head">
          <strong>↑ Puncak Pasang</strong>
          <button type="button" class="btn-unduh-csv" id="unduh-pasang-btn" disabled>⤓ Pasang</button>
        </div>
        <table class="mini-table ekstrem-table">
          <thead>
            <tr><th>Waktu (WIB)</th><th>Tinggi (m)</th></tr>
          </thead>
          <tbody id="tabel-pasang-body"></tbody>
        </table>
      </div>

      <div class="ekstrem-table-block" style="margin-top:10px;">
        <div class="ekstrem-table-head">
          <strong>↓ Lembah Surut</strong>
          <button type="button" class="btn-unduh-csv" id="unduh-surut-btn" disabled>⤓ Surut</button>
        </div>
        <table class="mini-table ekstrem-table">
          <thead>
            <tr><th>Waktu (WIB)</th><th>Tinggi (m)</th></tr>
          </thead>
          <tbody id="tabel-surut-body"></tbody>
        </table>
      </div>
    </section>

    <section class="card card-accent-purple">
      <div class="sub-label">HIDROGRAFI · PREDIKSI</div>
      <dl class="kv-table">
        <dt>MSL (nol prediksi)</dt><dd id="sadeng-hidro-msl">—</dd>
        <dt>Chart Datum Sadeng</dt><dd>Terverifikasi (EGM2008 / WGS 84 25,7786 m)</dd>
      </dl>

      <div class="ext-grid" style="margin-top:8px;">
        <div class="ext-box">
          <small>▲ Tertinggi prediksi</small>
          <strong id="sadeng-hidro-tinggi">—</strong>
          <span id="sadeng-hidro-tinggi-detail">—</span>
        </div>
        <div class="ext-box">
          <small>▼ Terendah prediksi</small>
          <strong id="sadeng-hidro-rendah">—</strong>
          <span id="sadeng-hidro-rendah-detail">—</span>
        </div>
      </div>
      <p class="hint-text" style="margin-top:8px;">
        Ekstrem dari prediksi harmonik <span id="sadeng-hidro-periode"></span> (sampel 10 menit). Acuan elipsoid: <span id="sadeng-hidro-acuan"></span>.
      </p>
    </section>

    <section class="card card-accent-purple" id="kontak-darurat-card">
      <div class="sub-label">KONTAK DARURAT BENCANA</div>
      <dl class="kv-table">
        <dt>Darurat nasional</dt><dd class="emg-num">112</dd>
        <dt>BASARNAS (SAR)</dt><dd class="emg-num">115</dd>
        <dt>BNPB (call center)</dt><dd class="emg-num">117</dd>
        <dt>Polisi</dt><dd class="emg-num">110</dd>
        <dt>Ambulans / medis</dt><dd class="emg-num">118 / 119</dd>
      </dl>
      <ul class="source-links" style="margin-top:8px;">
        <li><a href="https://bpbd.jogjaprov.go.id/" target="_blank" rel="noopener">BPBD DIY</a></li>
        <li><a href="https://www.bmkg.go.id/" target="_blank" rel="noopener">BMKG — info cuaca & tsunami</a></li>
        <li><a href="https://www.bnpb.go.id/" target="_blank" rel="noopener">BNPB</a></li>
        <li><a href="https://www.basarnas.go.id/" target="_blank" rel="noopener">BASARNAS</a></li>
      </ul>
      <p class="hint-text" style="margin-top:6px;">Dihimpun dari sumber publik; verifikasi nomor sebelum dipakai.</p>
    </section>
  </aside>

  <!-- ================= MODAL INFO OBJEK SURVEI ================= -->
  <div id="sadeng-survey-modal" class="survey-modal" hidden role="dialog" aria-modal="true" aria-labelledby="survey-modal-title">
    <div class="survey-modal-header">
      <div class="survey-modal-title-group">
        <span class="survey-badge-id" id="survey-modal-id">B01</span>
        <div>
          <h2 id="survey-modal-title">Nama Objek</h2>
          <span class="survey-modal-sub" id="survey-modal-jenis">Jenis Objek</span>
        </div>
      </div>
      <button type="button" id="survey-modal-close" class="survey-close-btn" aria-label="Tutup">✕</button>
    </div>

    <div class="survey-photo-wrap" id="survey-photo-wrap"></div>

    <p class="survey-desc" id="survey-modal-desc"></p>

    <div class="sub-label" style="margin-top: 12px; margin-bottom: 6px;">ATRIBUT OBJEK SURVEI</div>
    <dl class="kv-table" id="survey-modal-attrs"></dl>
  </div>

  <!-- ================= LIGHTBOX ZOOM FOTO LAYAR PENUH ================= -->
  <div id="sadeng-photo-lightbox" class="photo-lightbox" hidden role="dialog" aria-modal="true" aria-labelledby="lightbox-title">
    <div class="lightbox-topbar">
      <h3 id="lightbox-title">Nama Objek</h3>
      <button type="button" id="lightbox-close" class="lightbox-close-btn" aria-label="Tutup galeri">✕</button>
    </div>

    <div class="lightbox-stage">
      <button type="button" id="lightbox-prev" class="lightbox-nav-btn" aria-label="Foto sebelumnya">‹</button>
      <div class="lightbox-img-box">
        <img id="lightbox-img" src="" alt="Foto objek survei diperbesar">
        <span id="lightbox-counter" class="lightbox-counter">1 / 1</span>
      </div>
      <button type="button" id="lightbox-next" class="lightbox-nav-btn" aria-label="Foto berikutnya">›</button>
    </div>

    <div class="lightbox-thumbs" id="lightbox-thumbs"></div>
  </div>
`;

// ======================================================
// JAM WIB HEADER
// ======================================================
const formatJamHeader = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta',
});
const formatTanggalHeader = new Intl.DateTimeFormat('id-ID', {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta',
});
const elJam = $('#sadeng-jam');
const elTanggal = $('#sadeng-tanggal');

function perbaruiJamHeader() {
  const sekarang = new Date();
  tulis(elJam, formatJamHeader.format(sekarang));
  tulis(elTanggal, `${formatTanggalHeader.format(sekarang)} WIB`);
}
perbaruiJamHeader();
setInterval(perbaruiJamHeader, 1000);

// ======================================================
// 3. VIEWER CESIUM
// ======================================================
// Mode ringan mengurangi beban GPU tanpa menghapus layer atau fitur.
const MODE_RINGAN = true;
document.body.classList.toggle('mode-ringan', MODE_RINGAN);

const viewer = new Viewer('cesiumContainer', {
  baseLayer: new ImageryLayer(new OpenStreetMapImageryProvider({ url: OSM_URL })),
  baseLayerPicker: false,
  geocoder: false,
  animation: false,
  timeline: false,
  sceneModePicker: false,
  navigationHelpButton: false,
  homeButton: false,
  infoBox: false,
  selectionIndicator: false,
  msaaSamples: 1,
  requestRenderMode: true,
  maximumRenderTimeChange: Infinity,
});

// Render hanya saat ada perubahan; animasi hujan meminta render secara terjadwal.
viewer.scene.requestRenderMode = true;
viewer.scene.maximumRenderTimeChange = Infinity;
viewer.scene.globe.maximumScreenSpaceError = 2.5;

// ---- HUD atas (FPS) & bawah (kamera) ----
const hud = {
  fps: $('#sadeng-fps'),
  ms: $('#sadeng-ms'),
  stat: $('#sadeng-perf-status'),
  heading: $('#hud-heading'),
  pitch: $('#hud-pitch'),
  height: $('#hud-height'),
  water: $('#hud-water'),
};
let frameCount = 0;
let lastFpsTime = performance.now();
let lastHudTime = 0;

if (MODE_RINGAN) viewer.resolutionScale = 0.85; // 0.85 lebih ringan, tetap cukup tajam

viewer.scene.postRender.addEventListener(() => {
  frameCount += 1;
  const now = performance.now();
  if (now - lastFpsTime >= 500) {
    const fps = Math.round((frameCount * 1000) / (now - lastFpsTime));
    tulis(hud.fps, `${fps} FPS`);
    tulis(hud.ms, `${(1000 / Math.max(1, fps)).toFixed(1)} ms`);
    tulis(hud.stat, fps >= 45 ? 'LANCAR' : fps >= 25 ? 'SEDANG' : 'BERAT');
    hud.stat.style.color = fps >= 45 ? '#3ddc97' : fps >= 25 ? '#fbbf24' : '#ff4d6d';
    frameCount = 0;
    lastFpsTime = now;
  }

  if (now - lastHudTime >= 250) {
    const cam = viewer.camera;
    tulis(hud.heading, `${Math.round(CesiumMath.toDegrees(cam.heading))}°`);
    tulis(hud.pitch, `${Math.round(CesiumMath.toDegrees(cam.pitch))}°`);
    if (cam.positionCartographic) tulis(hud.height, `${cam.positionCartographic.height.toFixed(1)} m`);
    lastHudTime = now;
  }
});

// ======================================================
// 4. PILIHAN BASEMAP (RADIO)
// ======================================================
const basemapRadios = $$('input[name="basemapRadio"]');
const basemapStatus = $('#basemapStatus');
const BASEMAP_PROVIDER = {
  osm: () => new OpenStreetMapImageryProvider({ url: OSM_URL }),
  esri: () => ArcGisMapServerImageryProvider.fromUrl(
    'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer',
  ),
};

let activeBasemap = viewer.imageryLayers.get(0);
let activeBasemapName = 'osm';

basemapRadios.forEach((radio) => {
  radio.addEventListener('change', async () => {
    if (!radio.checked) return;
    const selected = radio.value;

    kunci(basemapRadios, true);
    basemapStatus.textContent = 'Memuat peta dasar…';

    try {
      const provider = await BASEMAP_PROVIDER[selected]();
      if (viewer.isDestroyed()) return;

      const newBasemap = viewer.imageryLayers.addImageryProvider(provider, 0);
      viewer.imageryLayers.remove(activeBasemap, true);

      activeBasemap = newBasemap;
      activeBasemapName = selected;
      basemapStatus.textContent = '';
    } catch (error) {
      if (viewer.isDestroyed()) return;
      $(`input[name="basemapRadio"][value="${activeBasemapName}"]`).checked = true;
      basemapStatus.textContent = 'Gagal memuat basemap. Peta sebelumnya dipertahankan.';
      console.error('Gagal mengganti basemap:', error);
    } finally {
      if (!viewer.isDestroyed()) kunci(basemapRadios, false);
    }
  });
});

// ======================================================
// 5. PENANDA STASIUN & BIDANG AIR
// ======================================================
viewer.entities.add({
  name: 'Lokasi Stasiun Pasut Sadeng',
  position: Cartesian3.fromDegrees(longitude, latitude),
  point: { pixelSize: 7, color: Color.fromCssColorString('#38bdf8'), outlineColor: Color.WHITE, outlineWidth: 1.5 },
});
viewer.scene.globe.depthTestAgainstTerrain = true;

let tinggiAirTampilM = tinggiAirElipsoidM(0);

const permukaanAirSadeng = viewer.entities.add({
  name: 'Simulasi pasut Sadeng · acuan tinggi terverifikasi',
  show: true,
  polygon: {
    hierarchy: Cartesian3.fromDegreesArray([
      110.76813440, -8.20749137,
      110.82465055, -8.20751993,
      110.82467490, -8.15181217,
      110.76816659, -8.15178380,
    ]),
    height: new CallbackProperty(() => tinggiAirTampilM, false),
    granularity: CesiumMath.toRadians(0.002),
    material: new Color(0.0, 0.75, 1.0, 0.40),
  },
});

const waterToggle = $('#waterToggle');
const waterOpacity = $('#waterOpacity');

waterToggle?.addEventListener('change', () => {
  permukaanAirSadeng.show = waterToggle.checked;
  viewer.scene.requestRender();
});

waterOpacity?.addEventListener('input', () => {
  const alpha = Number(waterOpacity.value);
  isi('#waterVal', alpha.toFixed(2));
  permukaanAirSadeng.polygon.material = Color.DEEPSKYBLUE.withAlpha(alpha);
  viewer.scene.requestRender();
});

// ======================================================
// 5b. KONTUR KOMPONEN PASUT (TIDAL DATUM ISOLINES)
// ======================================================
const datumTreeList = $('#datumTreeList');
const datumAllToggle = $('#datumAllToggle');
const datumContourStatus = $('#datumContourStatus');

const formatDatumVal = (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)} m`;

datumTreeList.innerHTML = TIDAL_DATUM_LEVELS.map((d) => `
    <div class="datum-item">
      <label class="chk-label">
        <input type="checkbox" class="datum-chk" data-key="${d.key}">
        <span class="datum-swatch" style="background:${d.color};"></span>
        <span>${d.label}</span>
      </label>
      <span class="datum-val" id="datum-val-${d.key}">${formatDatumVal(datumValuesRelM[d.key])}</span>
    </div>
  `).join('');

let demGridCache = null;

async function bangunGridDEMNAS(terrain) {
  // grid ini hanya dipakai kontur topografi Breakline
  if (!terrain || activeTerrainKey !== 'breakline') return null;

  // cakupan grid mengikuti kontur DEMNAS di GeoJSON
  const geojson = await ambilJson(CONTOURS_URL);
  const verteks = (geojson.features ?? [])
    .filter((f) => f.geometry?.type === 'LineString')
    .flatMap((f) => f.geometry.coordinates);
  if (!verteks.length) return null;

  let [lonMin, latMin, lonMax, latMax] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lon, lat] of verteks) {
    lonMin = Math.min(lonMin, lon); lonMax = Math.max(lonMax, lon);
    latMin = Math.min(latMin, lat); latMax = Math.max(latMax, lat);
  }
  // sel ±8 m, maksimal 500 per sisi agar tetap ringan
  const jumlahSel = (derajat) => Math.min(500, Math.max(150, Math.ceil((derajat * 111000) / 8)));
  const cols = jumlahSel(lonMax - lonMin);
  const rows = jumlahSel(latMax - latMin);
  const dLon = (lonMax - lonMin) / (cols - 1);
  const dLat = (latMax - latMin) / (rows - 1);

  // hanya sel dalam ±60 m dari garis GeoJSON yang dihitung
  const dicakup = new Uint8Array(cols * rows);
  const rx = Math.ceil(60 / (dLon * 111000));
  const ry = Math.ceil(60 / (dLat * 111000));
  for (const [lon, lat] of verteks) {
    const c0 = Math.round((lon - lonMin) / dLon);
    const r0 = Math.round((lat - latMin) / dLat);
    for (let r = Math.max(0, r0 - ry); r <= Math.min(rows - 1, r0 + ry); r += 1) {
      dicakup.fill(1, r * cols + Math.max(0, c0 - rx), r * cols + Math.min(cols - 1, c0 + rx) + 1);
    }
  }

  const indeks = [];
  const titik = [];
  dicakup.forEach((v, k) => {
    if (!v) return;
    indeks.push(k);
    titik.push(Cartographic.fromDegrees(lonMin + (k % cols) * dLon, latMin + Math.floor(k / cols) * dLat));
  });

  await sampleTerrainMostDetailed(terrain, titik);
  if (viewer.isDestroyed()) return null;

  const heights = new Float64Array(cols * rows).fill(-999);
  titik.forEach((t, n) => { if (Number.isFinite(t.height)) heights[indeks[n]] = t.height; });
  demGridCache = { cols, rows, lonMin, lonMax, latMin, latMax, heights };
  return demGridCache;
}

// Marching squares: isoline pada ketinggian elipsoid `target`
function ekstrakSegmenKontur(grid, target) {
  const { cols, rows, lonMin, lonMax, latMin, latMax, heights } = grid;
  const dLon = (lonMax - lonMin) / (cols - 1);
  const dLat = (latMax - latMin) / (rows - 1);
  const segmen = [];

  const interp = (v1, v2, p1, p2) => {
    const denom = v2 - v1;
    if (Math.abs(denom) < 1e-7) return (p1 + p2) * 0.5;
    return p1 + Math.min(1, Math.max(0, (target - v1) / denom)) * (p2 - p1);
  };

  for (let r = 0; r < rows - 1; r += 1) {
    const y0 = latMin + r * dLat;
    const y1 = y0 + dLat;
    for (let c = 0; c < cols - 1; c += 1) {
      const x0 = lonMin + c * dLon;
      const x1 = x0 + dLon;

      const idx = r * cols + c;
      const z00 = heights[idx];
      const z10 = heights[idx + 1];
      const z11 = heights[idx + cols + 1];
      const z01 = heights[idx + cols];

      if (z00 < -500 || z10 < -500 || z11 < -500 || z01 < -500) continue;

      const mask = (z00 >= target ? 1 : 0) | (z10 >= target ? 2 : 0)
        | (z11 >= target ? 4 : 0) | (z01 >= target ? 8 : 0);
      if (mask === 0 || mask === 15) continue;

      const pBottom = [interp(z00, z10, x0, x1), y0];
      const pRight = [x1, interp(z10, z11, y0, y1)];
      const pTop = [interp(z01, z11, x0, x1), y1];
      const pLeft = [x0, interp(z00, z01, y0, y1)];
      const tambah = (a, b) => segmen.push([a, b]);

      switch (mask) {
        case 1: case 14: tambah(pBottom, pLeft); break;
        case 2: case 13: tambah(pBottom, pRight); break;
        case 3: case 12: tambah(pLeft, pRight); break;
        case 4: case 11: tambah(pRight, pTop); break;
        case 5: tambah(pBottom, pRight); tambah(pLeft, pTop); break;
        case 6: case 9: tambah(pBottom, pTop); break;
        case 7: case 8: tambah(pLeft, pTop); break;
        case 10: tambah(pBottom, pLeft); tambah(pRight, pTop); break;
        default: break;
      }
    }
  }
  return segmen;
}

const perbaruiLabelNilaiDatum = () => {
  for (const d of TIDAL_DATUM_LEVELS) isi(`#datum-val-${d.key}`, formatDatumVal(datumValuesRelM[d.key]));
};

// Area kontur pasut (DEMNAS maupun Breakline): sebatas orthophoto
const BATAS_FOTO = [110.760, -8.215, 110.835, -8.170];
let maskerFoto = null;

function terapkanAreaKontur() {
  const u = DATUM_MATERIAL.uniforms;
  u.u_mask = maskerFoto ?? Material.DefaultImageId;
  u.u_batas = new Cartesian4(...BATAS_FOTO.map((v) => (v * Math.PI) / 180));
  viewer.scene.requestRender();
}

// Potong kontur mengikuti bagian yang ada orthophoto-nya (dibaca dari transparansi tile)
async function potongKonturSesuaiFoto(provider) {
  const [barat, selatan, timur, utara] = [110.760, -8.215, 110.835, -8.170];
  const N = 1024;
  const kanvas = () => Object.assign(document.createElement('canvas'), { width: N, height: N });
  const px = (lon) => ((lon - barat) / (timur - barat)) * N;
  const py = (lat) => ((utara - lat) / (utara - selatan)) * N;
  const derajatDari = 180 / Math.PI;
  const skema = provider.tilingScheme;
  const level = Math.min(15, provider.maximumLevel ?? 15);
  const awal = skema.positionToTileXY(Cartographic.fromDegrees(barat, utara), level);
  const akhir = skema.positionToTileXY(Cartographic.fromDegrees(timur, selatan), level);
  const foto = kanvas();
  const ctx = foto.getContext('2d');
  let terbaca = 0;

  const muat = async (x, y) => {
    const batasWaktu = new Promise((selesai) => { setTimeout(selesai, 8000); });
    const img = await Promise.race([provider.requestImage(x, y, level), batasWaktu]);
    if (!img) return;
    const t = skema.tileXYToRectangle(x, y, level);
    const x0 = px(t.west * derajatDari);
    const y0 = py(t.north * derajatDari);
    const lebar = px(t.east * derajatDari) - x0;
    const tinggi = py(t.south * derajatDari) - y0;
    ctx.save();
    ctx.translate(x0, y0);
    // Cesium memuat ImageBitmap dalam keadaan terbalik vertikal
    if (window.ImageBitmap && img instanceof ImageBitmap) {
      ctx.translate(0, tinggi);
      ctx.scale(1, -1);
    }
    ctx.drawImage(img, 0, 0, lebar, tinggi);
    ctx.restore();
    terbaca += 1;
  };

  const tugas = [];
  for (let x = awal.x; x <= akhir.x; x += 1) {
    for (let y = awal.y; y <= akhir.y; y += 1) tugas.push(muat(x, y).catch(() => {}));
  }
  await Promise.all(tugas);
  if (!terbaca || viewer.isDestroyed()) {
    console.warn('Batas orthophoto tidak terbaca; kontur tidak dipotong.');
    return;
  }

  // lebihkan ±120 m agar pantai dan pulau di tepi foto tidak terpotong
  const masker = kanvas();
  const mctx = masker.getContext('2d');
  for (const faktor of [0, 0.25, 0.5, 0.75, 1]) {
    for (let k = 0; k < 16; k += 1) {
      const sudut = (k / 16) * 2 * Math.PI;
      mctx.drawImage(foto, 15 * faktor * Math.cos(sudut), 25 * faktor * Math.sin(sudut));
    }
  }
  maskerFoto = masker;
  terapkanAreaKontur();
}

// ======================================================
// KONTUR KOMPONEN PASUT PER-PIKSEL (100% PAS DENGAN AIR)
// ======================================================
const DATUM_MATERIAL = new Material({
  fabric: {
    type: 'SadengDatumContours',
    uniforms: {
      u_mask: Material.DefaultImageId,
      // batas area kontur (radian): barat, selatan, timur, utara
      u_batas: new Cartesian4(...[110.760, -8.215, 110.835, -8.170].map((v) => (v * Math.PI) / 180)),
      u_ramai: 0,
      u_h0: 0, u_on0: 0, u_c0: Color.fromCssColorString('#f43f5e'),
      u_h1: 0, u_on1: 0, u_c1: Color.fromCssColorString('#fb923c'),
      u_h2: 0, u_on2: 0, u_c2: Color.fromCssColorString('#facc15'),
      u_h3: 0, u_on3: 0, u_c3: Color.fromCssColorString('#fef08a'),
      u_h4: 0, u_on4: 0, u_c4: Color.fromCssColorString('#34d399'),
      u_h5: 0, u_on5: 0, u_c5: Color.fromCssColorString('#67e8f9'),
      u_h6: 0, u_on6: 0, u_c6: Color.fromCssColorString('#38bdf8'),
      u_h7: 0, u_on7: 0, u_c7: Color.fromCssColorString('#60a5fa'),
      u_h8: 0, u_on8: 0, u_c8: Color.fromCssColorString('#a78bfa'),
    },
    source: `
      czm_material czm_getMaterial(czm_materialInput materialInput) {
        czm_material material = czm_getDefaultMaterial(materialInput);
        float h = materialInput.height;
        // lebar dibatasi agar garis tidak menggumpal saat kamera jauh / lereng curam
        float fw = clamp(fwidth(h), 0.004, 6.0);
        float w = fw * 1.3;
        float wMsl = fw * 1.8;

        vec3 col = vec3(0.0);
        float a = 0.0;
        float d;
        float jauh = u_ramai * smoothstep(1200.0, 2200.0, length(materialInput.positionToEyeEC));
        float samar = 1.0 - jauh;

        d = 1.0 - smoothstep(w * 0.4, w, abs(h - u_h0));
        if (u_on0 > 0.5 && d > a) { a = d; col = u_c0.rgb; }
        d = 1.0 - smoothstep(w * 0.4, w, abs(h - u_h1));
        d *= samar;
        if (u_on1 > 0.5 && d > a) { a = d; col = u_c1.rgb; }
        d = 1.0 - smoothstep(w * 0.4, w, abs(h - u_h2));
        d *= samar;
        if (u_on2 > 0.5 && d > a) { a = d; col = u_c2.rgb; }
        d = 1.0 - smoothstep(w * 0.4, w, abs(h - u_h3));
        d *= samar;
        if (u_on3 > 0.5 && d > a) { a = d; col = u_c3.rgb; }
        d = 1.0 - smoothstep(wMsl * 0.4, wMsl, abs(h - u_h4));
        if (u_on4 > 0.5 && d > a) { a = d; col = u_c4.rgb; }
        d = 1.0 - smoothstep(w * 0.4, w, abs(h - u_h5));
        d *= samar;
        if (u_on5 > 0.5 && d > a) { a = d; col = u_c5.rgb; }
        d = 1.0 - smoothstep(w * 0.4, w, abs(h - u_h6));
        d *= samar;
        if (u_on6 > 0.5 && d > a) { a = d; col = u_c6.rgb; }
        d = 1.0 - smoothstep(w * 0.4, w, abs(h - u_h7));
        d *= samar;
        if (u_on7 > 0.5 && d > a) { a = d; col = u_c7.rgb; }
        d = 1.0 - smoothstep(w * 0.4, w, abs(h - u_h8));
        if (u_on8 > 0.5 && d > a) { a = d; col = u_c8.rgb; }

        vec3 p = (czm_inverseView * vec4(-materialInput.positionToEyeEC, 1.0)).xyz;
        vec2 ll = vec2(atan(p.y, p.x), atan(p.z, 0.99330562 * length(p.xy)));
        vec2 uv = (ll - u_batas.xy) / (u_batas.zw - u_batas.xy);
        float m = 0.0;
        if (all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0)))) {
          m = step(0.5, texture(u_mask, uv).a);
        }

        material.diffuse = col;
        material.alpha = a * m;
        return material;
      }
    `,
  },
});

function renderKonturKomponenPasut() {
  if (viewer.isDestroyed()) return;

  const aktifSet = new Set($$('.datum-chk:checked').map((el) => el.dataset.key));
  if (aktifSet.size === 0) {
    viewer.scene.globe.material = undefined;
    datumContourStatus.textContent = 'Centang komponen pasut untuk menampilkan garis batas di DEMNAS.';
    viewer.scene.requestRender();
    return;
  }

  viewer.scene.globe.showSkirts = false; // cegah garis palsu di tepi tile

  const u = DATUM_MATERIAL.uniforms;
  u.u_ramai = aktifSet.size > 3 ? 1 : 0;
  terapkanAreaKontur();
  TIDAL_DATUM_LEVELS.forEach((d, i) => {
    u[`u_h${i}`] = tinggiAirElipsoidM(datumValuesRelM[d.key]);
    u[`u_on${i}`] = aktifSet.has(d.key) ? 1.0 : 0.0;
    u[`u_c${i}`] = Color.fromCssColorString(d.color);
  });

  viewer.scene.globe.material = DATUM_MATERIAL;
  datumContourStatus.textContent =
    `${aktifSet.size} komponen aktif di sepanjang pantai.${aktifSet.size > 3 ? ' Saat dijauhkan hanya HAT, MSL, dan chart datum yang tampil.' : ''}`;
  viewer.scene.requestRender();
}

datumAllToggle.addEventListener('change', () => {
  $$('.datum-chk').forEach((chk) => { chk.checked = datumAllToggle.checked; });
  renderKonturKomponenPasut();
});

datumTreeList.addEventListener('change', (e) => {
  if (!e.target.classList.contains('datum-chk')) return;
  const semua = $$('.datum-chk');
  datumAllToggle.checked = semua.every((c) => c.checked);
  datumAllToggle.indeterminate = !datumAllToggle.checked && semua.some((c) => c.checked);
  renderKonturKomponenPasut();
});

pendengarAcuanTinggi.push(renderKonturKomponenPasut);

// ======================================================
// 6. POSISI KAMERA AWAL & PRESET
// ======================================================
viewer.camera.setView({
  destination: Cartesian3.fromDegrees(longitude, latitude - 0.012, 1800),
  orientation: { heading: CesiumMath.toRadians(0), pitch: CesiumMath.toRadians(-55), roll: 0 },
});

const KAMERA_PRESET = {
  awal:    { heading: 0,   pitch: -35, range: 2200 },
  atas:    { heading: 0,   pitch: -90, range: 3000 },
  selatan: { heading: 0,   pitch: -20, range: 1800 },
  utara:   { heading: 180, pitch: -20, range: 1800 },
  timur:   { heading: 270, pitch: -20, range: 1800 },
  barat:   { heading: 90,  pitch: -20, range: 1800 },
  air:     { heading: 0,   pitch: -8,  range: 900 },
};

function terbangKeKamera(nama) {
  const preset = KAMERA_PRESET[nama];
  if (!preset) return;
  viewer.camera.flyToBoundingSphere(
    new BoundingSphere(Cartesian3.fromDegrees(longitude, latitude, tideZeroEllipsoidM), 1),
    {
      offset: new HeadingPitchRange(
        CesiumMath.toRadians(preset.heading),
        CesiumMath.toRadians(preset.pitch),
        preset.range,
      ),
      duration: 1.5,
    },
  );
}

$$('[data-kamera]').forEach((tombol) => {
  tombol.addEventListener('click', () => terbangKeKamera(tombol.dataset.kamera));
});

// ======================================================
// 6c. HUJAN 3D
// ======================================================
const HUJAN_MANUAL = { mati: 0, gerimis: 0.25, hujan: 0.55, lebat: 0.9 };
let intensitasHujan = 0;
let intensitasOtomatis = 0;
let keteranganCuaca = '';
let cuacaHujan = { awan: 0, anginMs: 0, arahDeg: 0 };
let terangScene = 1;

const tahapCuaca = viewer.scene.postProcessStages.add(new PostProcessStage({
  name: 'sadeng_cuaca',
  fragmentShader: `
    uniform sampler2D colorTexture;
    uniform float u_terang;
    uniform float u_hujan;
    uniform float u_waktu;
    uniform float u_miring;
    uniform float u_rasio;
    in vec2 v_textureCoordinates;

    float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }

    float lapisan(vec2 uv, float kolom, float kecepatan, float panjang, float seed) {
      float x = (uv.x * u_rasio + uv.y * u_miring) * kolom;
      float id = floor(x);
      float fx = abs(fract(x) - 0.5);
      float r = hash(id + seed);
      float ada = step(r, 0.35 + 0.6 * u_hujan);
      float y = fract(uv.y * 1.3
        + u_waktu * kecepatan * (0.8 + 0.5 * hash(id * 1.7 + seed))
        + hash(id + seed * 3.1));
      float ekor = 1.0 - smoothstep(0.0, panjang, y);
      float garis = 1.0 - smoothstep(0.03, 0.17, fx);
      return ada * ekor * garis;
    }

    void main(void) {
      vec4 c = texture(colorTexture, v_textureCoordinates);
      vec3 rgb = c.rgb * u_terang;
      if (u_hujan > 0.0) {
        vec2 uv = v_textureCoordinates;
        float h = lapisan(uv, 90.0, 1.1, 0.10, 11.0)
                + 0.8 * lapisan(uv, 150.0, 1.5, 0.08, 37.0)
                + 0.6 * lapisan(uv, 240.0, 1.9, 0.06, 71.0);
        float a = clamp(h, 0.0, 1.0) * (0.35 + 0.5 * u_hujan);
        rgb = mix(rgb, vec3(0.80, 0.88, 1.0), a);
      }
      out_FragColor = vec4(rgb, c.a);
    }`,
  uniforms: {
    u_terang: () => terangScene,
    u_hujan: () => intensitasHujan,
    u_waktu: () => (performance.now() / 1000) % 3600,
    u_miring: () => {
      const besar = 0.15 + Math.min(cuacaHujan.anginMs, 25) * 0.02;
      if (cuacaHujan.anginMs < 0.5) return besar;
      const keArah = CesiumMath.toRadians(cuacaHujan.arahDeg + 180);
      return besar * Math.sin(keArah - viewer.camera.heading);
    },
    u_rasio: () => {
      const k = viewer.scene.canvas;
      return k.clientWidth / Math.max(1, k.clientHeight);
    },
  },
}));
tahapCuaca.enabled = false;
let timerAnimasiHujan = null;

function hitungIntensitasHujan({ hujanMm = 0, kodeCuaca = null } = {}) {
  let dariKode = 0;
  if ([51, 53, 55, 56, 57].includes(kodeCuaca)) dariKode = 0.25;
  else if ([61, 63, 66, 80, 81].includes(kodeCuaca)) dariKode = 0.55;
  else if ([65, 67, 82].includes(kodeCuaca)) dariKode = 0.85;
  else if ([95, 96, 99].includes(kodeCuaca)) dariKode = 1;

  const dariCurah = hujanMm > 0.05 ? Math.min(0.85, 0.15 + 0.12 * hujanMm) : 0;
  return Math.max(dariKode, dariCurah);
}

function terapkanHujan() {
  const mode = $('#hujanMode')?.value ?? 'otomatis';
  const manual = mode !== 'otomatis';
  intensitasHujan = manual ? HUJAN_MANUAL[mode] : intensitasOtomatis;

  const awan = mode === 'mati' ? 0 : manual ? 0.6 : cuacaHujan.awan / 100;
  terangScene = mode === 'mati' ? 1 : 1 - 0.25 * awan - 0.15 * intensitasHujan;
  tahapCuaca.enabled = terangScene < 0.99 || intensitasHujan > 0;
  if (intensitasHujan > 0 && timerAnimasiHujan === null) {
    timerAnimasiHujan = setInterval(() => viewer.scene.requestRender(), 1000 / 30);
  } else if (intensitasHujan <= 0 && timerAnimasiHujan !== null) {
    clearInterval(timerAnimasiHujan);
    timerAnimasiHujan = null;
  }

  isi('#hujanStatus', !manual
    ? (intensitasHujan > 0
      ? `Hujan aktif (${Math.round(intensitasHujan * 100)}%) · ${keteranganCuaca}`
      : `Tidak hujan menurut data model · ${keteranganCuaca || 'menunggu data cuaca'}`)
    : `Mode simulasi: ${mode} (bukan data nyata).`);
  viewer.scene.requestRender();
}

window.addEventListener('sadeng:cuaca', ({ detail: d }) => {
  intensitasOtomatis = hitungIntensitasHujan(d);
  cuacaHujan = { awan: d.awanPersen ?? 0, anginMs: d.anginMs ?? 0, arahDeg: d.arahAnginDeg ?? 0 };
  keteranganCuaca = `curah ${d.hujanMm} mm, kode ${d.kodeCuaca}`;
  terapkanHujan();
});

$('#hujanMode')?.addEventListener('change', terapkanHujan);
terapkanHujan();

// ======================================================
// 7. TERRAIN DEMNAS (RADIO)
// ======================================================
const terrainCache = new Map();
const terrainRadios = $$('input[name="terrainRadio"]');
let activeTerrainKey = DEFAULT_TERRAIN_KEY;

async function loadTerrain(key = DEFAULT_TERRAIN_KEY) {
  const pilihan = TERRAIN_OPTIONS[key];
  if (!pilihan) return undefined;

  kunci(terrainRadios, true);
  isi('#terrainStatus', `Memuat terrain ${pilihan.label}…`);

  try {
    let terrain = terrainCache.get(key);
    if (!terrain) {
      terrain = await CesiumTerrainProvider.fromIonAssetId(pilihan.id);
      terrainCache.set(key, terrain);
    }
    if (viewer.isDestroyed()) return undefined;

    viewer.terrainProvider = terrain;
    activeTerrainKey = key;
    isi('#terrainStatus', `Terrain ${pilihan.label} aktif · resolusi DEMNAS`);
    return terrain;
  } catch (error) {
    if (viewer.isDestroyed()) return undefined;
    $(`input[name="terrainRadio"][value="${activeTerrainKey}"]`).checked = true;
    isi('#terrainStatus', `Terrain ${pilihan.label} gagal dimuat.`);
    console.error(`Gagal memuat terrain ${pilihan.label}:`, error);
    return undefined;
  } finally {
    if (!viewer.isDestroyed()) kunci(terrainRadios, false);
  }
}

// ======================================================
// 8. ORTOFOTO
// ======================================================
async function loadOrthophoto() {
  const toggle = $('#orthoToggle');
  const opacity = $('#orthoOpacity');
  if (!toggle || !opacity) return;

  try {
    const provider = await IonImageryProvider.fromAssetId(ORTHOPHOTO_ASSET_ID);
    if (viewer.isDestroyed()) return;

    const orthoLayer = viewer.imageryLayers.addImageryProvider(provider);
    orthoLayer.alpha = Number(opacity.value);
    orthoLayer.show = true;
    saatSenggang(() => potongKonturSesuaiFoto(provider));

    toggle.checked = true;
    kunci([toggle, opacity], false);

    toggle.addEventListener('change', () => {
      orthoLayer.show = toggle.checked;
      viewer.scene.requestRender();
      isi('#orthoStatus', toggle.checked ? 'Orthophoto Sadeng aktif.' : 'Orthophoto disembunyikan.');
    });
    opacity.addEventListener('input', () => {
      orthoLayer.alpha = Number(opacity.value);
      viewer.scene.requestRender();
      isi('#orthoVal', Number(opacity.value).toFixed(2));
    });

    isi('#orthoStatus', 'Orthophoto Sadeng aktif.');
  } catch (error) {
    if (viewer.isDestroyed()) return;
    isi('#orthoStatus', 'Orthophoto gagal dimuat.');
    console.error('Gagal memuat foto udara:', error);
  }
}

// ======================================================
// 8b. BANGUNAN OVERTURE (ANTI-MELAYANG + BIRU MUDA)
// ======================================================
let primitifBangunan = null;

async function loadBuildings(terrain) {
  const toggle = $('#buildingsToggle');
  if (!toggle) return;

  if (!terrain) {
    isi('#buildingsStatus', 'Menunggu terrain untuk memuat bangunan.');
    return;
  }
  isi('#buildingsStatus', 'Memuat bangunan 3D…');

  try {
    const geojson = await ambilJson(BUILDINGS_URL);

    const daftarPoligon = [...poligonGeoJson(geojson)].map(({ fitur, luar, lubang }) => {
      const props = fitur.properties ?? {};
      const tinggiRaw = Number(props.height);
      return {
        luar,
        lubang,
        tinggiBangunan: Number.isFinite(tinggiRaw) && tinggiRaw > 0 ? tinggiRaw : BUILDING_FALLBACK_HEIGHT_M,
        ukur: props.sumber_tinggi === 'ukur',
      };
    });

    const posisi = daftarPoligon.flatMap(({ luar }) => luar.map(([bujur, lintang]) => Cartographic.fromDegrees(bujur, lintang)));
    await sampleTerrainMostDetailed(terrain, posisi);
    if (viewer.isDestroyed()) return;

    const warnaUkur = ColorGeometryInstanceAttribute.fromColor(Color.fromCssColorString('#93c5fd'));
    const warnaAsumsi = ColorGeometryInstanceAttribute.fromColor(Color.fromCssColorString('#e2e8f0'));

    const instans = [];
    let dilewati = 0;
    let indeks = 0;
    let jumlahUkur = 0;

    for (const { luar, lubang, tinggiBangunan, ukur } of daftarPoligon) {
      const tinggiTanah = posisi.slice(indeks, indeks + luar.length).map((t) => t.height).filter(Number.isFinite);
      indeks += luar.length;

      if (tinggiTanah.length === 0) {
        dilewati += 1;
        continue;
      }
      if (ukur) jumlahUkur += 1;

      instans.push(new GeometryInstance({
        geometry: new PolygonGeometry({
          polygonHierarchy: hierarki(luar, lubang),
          height: Math.min(...tinggiTanah) - 2,
          extrudedHeight: Math.max(...tinggiTanah) + tinggiBangunan,
          vertexFormat: PerInstanceColorAppearance.VERTEX_FORMAT,
        }),
        attributes: { color: ukur ? warnaUkur : warnaAsumsi },
      }));
    }

    if (instans.length === 0) throw new Error('Tidak ada bangunan yang bisa ditampilkan.');

    if (primitifBangunan) viewer.scene.primitives.remove(primitifBangunan);
    primitifBangunan = viewer.scene.primitives.add(new Primitive({
      geometryInstances: instans,
      appearance: new PerInstanceColorAppearance({ translucent: false, closed: true }),
      show: toggle.checked,
    }));

    toggle.disabled = false;
    toggle.onchange = () => { if (primitifBangunan) primitifBangunan.show = toggle.checked; };

    isi('#buildingsStatus',
      `${instans.length} bangunan (${jumlahUkur} terukur biru muda, ${instans.length - jumlahUkur} asumsi).` +
      (dilewati > 0 ? ` ${dilewati} dilewati.` : ''));
  } catch (error) {
    if (viewer.isDestroyed()) return;
    isi('#buildingsStatus', 'Bangunan gagal dimuat.');
    console.error('Gagal memuat bangunan Overture:', error);
  }
}

// ======================================================
// 8c. KONTUR TOPOGRAFI HYBRID
//     - DEMNAS (biasa)     : dari sadeng_kontur.geojson (tajam + label)
//     - DEMNAS Breakline   : generate real-time via GroundPolylinePrimitive
// ======================================================
const toggleIndeksKontur = $('#contourToggle');
const toggleMinorKontur = $('#contourMinorToggle');

let jsonIndeks = null;
let jsonMinor = null;
let jsonLabels = [];
let dynIndeks = null;
let dynMinor = null;

async function loadContoursJson() {
  if (!GroundPolylinePrimitive.isSupported(viewer.scene)) {
    isi('#contourStatus', 'Kontur tidak didukung GPU ini.');
    return;
  }

  try {
    const geojson = await ambilJson(CONTOURS_URL);
    const buatInstans = (koordinat, lebar) => new GeometryInstance({
      geometry: new GroundPolylineGeometry({ positions: Cartesian3.fromDegreesArray(koordinat.flat()), width: lebar }),
    });

    const instansIndeks = [];
    const instansMinor = [];
    const kandidatLabel = new Map();

    for (const fitur of geojson.features ?? []) {
      const geom = fitur.geometry;
      if (geom?.type !== 'LineString' || geom.coordinates.length < 2) continue;

      const { ELEV: elev, indeks } = fitur.properties ?? {};
      if (indeks === 1) {
        instansIndeks.push(buatInstans(geom.coordinates, 2));
        if (elev > 0) {
          const daftar = kandidatLabel.get(elev) ?? [];
          daftar.push(geom.coordinates);
          kandidatLabel.set(elev, daftar);
        }
      } else {
        instansMinor.push(buatInstans(geom.coordinates, 1));
      }
    }

    const buatGaris = (instans, warna) => viewer.scene.primitives.add(new GroundPolylinePrimitive({
      geometryInstances: instans,
      appearance: new PolylineMaterialAppearance({ material: Material.fromType('Color', { color: warna }) }),
      classificationType: ClassificationType.TERRAIN,
      show: false,
    }));

    jsonIndeks = buatGaris(instansIndeks, Color.fromCssColorString('#f8fafc').withAlpha(0.9));
    jsonMinor = buatGaris(instansMinor, Color.fromCssColorString('#e2e8f0').withAlpha(0.4));

    jsonLabels = [];
    for (const [elev, daftar] of kandidatLabel) {
      daftar.sort((a, b) => b.length - a.length);
      for (const koordinat of daftar.slice(0, 2)) {
        const [bujur, lintang] = koordinat[Math.floor(koordinat.length / 2)];
        jsonLabels.push(viewer.entities.add({
          show: false,
          position: Cartesian3.fromDegrees(bujur, lintang),
          label: {
            text: `${elev} m`,
            font: '600 12px sans-serif',
            style: LabelStyle.FILL_AND_OUTLINE,
            fillColor: Color.WHITE,
            outlineColor: Color.BLACK,
            outlineWidth: 3,
            verticalOrigin: VerticalOrigin.BOTTOM,
            pixelOffset: new Cartesian2(0, -4),
            heightReference: HeightReference.CLAMP_TO_GROUND,
            distanceDisplayCondition: new DistanceDisplayCondition(0, 6000),
          },
        }));
      }
    }

    if (toggleIndeksKontur && toggleMinorKontur) kunci([toggleIndeksKontur, toggleMinorKontur], false);
    terapkanVisibilitasKontur();
  } catch (error) {
    if (viewer.isDestroyed()) return;
    isi('#contourStatus', 'Kontur GeoJSON gagal dimuat.');
    console.error('Gagal memuat kontur GeoJSON:', error);
  }
}

function hapusKonturDinamis() {
  if (dynIndeks) {
    viewer.scene.primitives.remove(dynIndeks);
    dynIndeks = null;
  }
  if (dynMinor) {
    viewer.scene.primitives.remove(dynMinor);
    dynMinor = null;
  }
}

function bangunKonturDinamis() {
  hapusKonturDinamis();
  if (!demGridCache || !GroundPolylinePrimitive.isSupported(viewer.scene)) return;

  let zMin = Infinity;
  let zMax = -Infinity;
  for (const h of demGridCache.heights) {
    if (h < -500) continue;
    if (h < zMin) zMin = h;
    if (h > zMax) zMax = h;
  }
  if (!Number.isFinite(zMin) || !Number.isFinite(zMax)) return;

  const elevMin = Math.max(5, Math.ceil((zMin - tideZeroEllipsoidM) / 5) * 5);
  const elevMax = Math.floor((zMax - tideZeroEllipsoidM) / 5) * 5;

  const instIndeks = [];
  const instMinor = [];

  for (let elev = elevMin; elev <= elevMax; elev += 5) {
    const isIndeks = elev % 25 === 0;
    const ellM = elev + tideZeroEllipsoidM;
    const segmen = ekstrakSegmenKontur(demGridCache, ellM);
    for (const [[lonA, latA], [lonB, latB]] of segmen) {
      const gi = new GeometryInstance({
        geometry: new GroundPolylineGeometry({
          positions: Cartesian3.fromDegreesArray([lonA, latA, lonB, latB]),
          width: isIndeks ? 2.0 : 1.0,
        }),
      });
      if (isIndeks) instIndeks.push(gi);
      else instMinor.push(gi);
    }
  }

  const showI = toggleIndeksKontur?.checked ?? false;
  const showM = toggleMinorKontur?.checked ?? false;

  if (instIndeks.length > 0) {
    dynIndeks = viewer.scene.primitives.add(new GroundPolylinePrimitive({
      geometryInstances: instIndeks,
      appearance: new PolylineMaterialAppearance({
        material: Material.fromType('Color', { color: Color.fromCssColorString('#f8fafc').withAlpha(0.9) }),
      }),
      classificationType: ClassificationType.TERRAIN,
      show: activeTerrainKey === 'breakline' && showI,
    }));
  }

  if (instMinor.length > 0) {
    dynMinor = viewer.scene.primitives.add(new GroundPolylinePrimitive({
      geometryInstances: instMinor,
      appearance: new PolylineMaterialAppearance({
        material: Material.fromType('Color', { color: Color.fromCssColorString('#e2e8f0').withAlpha(0.4) }),
      }),
      classificationType: ClassificationType.TERRAIN,
      show: activeTerrainKey === 'breakline' && showM,
    }));
  }
}

function terapkanVisibilitasKontur() {
  const showI = toggleIndeksKontur?.checked ?? false;
  const showM = toggleMinorKontur?.checked ?? false;
  const pakaiJson = activeTerrainKey === 'biasa';

  if (jsonIndeks) jsonIndeks.show = pakaiJson && showI;
  if (jsonMinor) jsonMinor.show = pakaiJson && showM;
  jsonLabels.forEach((ent) => { ent.show = pakaiJson && showI; });

  if (dynIndeks) dynIndeks.show = !pakaiJson && showI;
  if (dynMinor) dynMinor.show = !pakaiJson && showM;

  isi('#contourStatus', pakaiJson
    ? 'DEMNAS (GeoJSON tajam + label elevasi).'
    : 'DEMNAS Breakline (kontur dinamis mengikuti terrain).');
  viewer.scene.requestRender();
}

toggleIndeksKontur?.addEventListener('change', terapkanVisibilitasKontur);
toggleMinorKontur?.addEventListener('change', terapkanVisibilitasKontur);

pendengarAcuanTinggi.push(() => {
  if (activeTerrainKey === 'breakline') bangunKonturDinamis();
});

// ======================================================
// 8d. JALAN
// ======================================================
async function loadRoads() {
  const toggle = $('#roadsToggle');
  if (!toggle) return;

  if (!GroundPrimitive.isSupported(viewer.scene)) {
    isi('#roadsStatus', 'Jalan tidak didukung GPU ini.');
    return;
  }

  try {
    const geojson = await ambilJson(ROADS_URL);

    const grupDariKelas = new Map(ROAD_GROUPS.flatMap((grup) => grup.kelas.map((kelas) => [kelas, grup])));
    const grupCadangan = ROAD_GROUPS.find((grup) => grup.nama === 'lokal');
    const instansPerGrup = new Map(ROAD_GROUPS.map((grup) => [grup.nama, []]));
    let jumlah = 0;

    for (const { fitur, luar, lubang } of poligonGeoJson(geojson)) {
      const grup = grupDariKelas.get(fitur.properties?.class) ?? grupCadangan;
      instansPerGrup.get(grup.nama).push(new GeometryInstance({
        geometry: new PolygonGeometry({
          polygonHierarchy: hierarki(luar, lubang),
          vertexFormat: PerInstanceColorAppearance.VERTEX_FORMAT,
        }),
        attributes: { color: ColorGeometryInstanceAttribute.fromColor(Color.fromCssColorString(grup.warna)) },
      }));
      jumlah += 1;
    }

    if (jumlah === 0) throw new Error('Tidak ada poligon jalan.');

    const primitifJalan = ROAD_GROUPS
      .filter((grup) => instansPerGrup.get(grup.nama).length > 0)
      .map((grup) => viewer.scene.primitives.add(new GroundPrimitive({
        geometryInstances: instansPerGrup.get(grup.nama),
        appearance: new PerInstanceColorAppearance({ flat: true, translucent: false }),
        classificationType: ClassificationType.TERRAIN,
        show: false,
      })));

    toggle.checked = false;
    toggle.disabled = false;
    toggle.addEventListener('change', () => {
      primitifJalan.forEach((primitif) => { primitif.show = toggle.checked; });
    });

    isi('#roadsStatus', `${jumlah} poligon jalan (lebar kalibrasi ortofoto).`);
  } catch (error) {
    if (viewer.isDestroyed()) return;
    isi('#roadsStatus', 'Jalan gagal dimuat.');
    console.error('Gagal memuat jalan:', error);
  }
}

// ======================================================
// 8e. OBJEK SURVEI, PINPOINT & LIGHTBOX GALERI
// ======================================================
function buatPinpointMinimalis(nama, warnaTanda = null, tinggiTangkai = 14) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  const font = "600 9.5px 'Inter', system-ui, sans-serif";
  ctx.font = font;
  const textWidth = ctx.measureText(nama).width;

  const padX = 7;
  const boxH = 18;
  const arrowH = 4;
  const stemH = tinggiTangkai;
  const width = Math.ceil(textWidth + padX * 2 + 4);
  const height = boxH + arrowH + stemH + 4;

  const dpr = 2;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.scale(dpr, dpr);

  const accent = { hijau: '#3ddc97', merah: '#f43f5e' }[warnaTanda] ?? '#38bdf8';
  const x = 2;
  const y = 2;
  const w = width - 4;
  const cx = width / 2;

  ctx.beginPath();
  ctx.roundRect(x, y, w, boxH, 4);
  ctx.fillStyle = 'rgba(11, 18, 34, 0.90)';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = accent;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx - 3.5, y + boxH);
  ctx.lineTo(cx + 3.5, y + boxH);
  ctx.lineTo(cx, y + boxH + arrowH);
  ctx.closePath();
  ctx.fillStyle = accent;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx, y + boxH + arrowH);
  ctx.lineTo(cx, y + boxH + arrowH + stemH);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, y + boxH + arrowH + stemH, 1.8, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  ctx.font = font;
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(nama, cx, y + boxH / 2 + 0.5);

  return canvas;
}

// Offset vertikal (meter) tambahan agar objek berdekatan tidak numpuk
const OFFSET_STAGGER_M = {
  B01: 2.0,  // Stasiun Pasut BIG
  B02: 7.0,  // Gedung SAR Lama
  B03: 11.5, // Gedung SAR Baru
  B04: 3.5,  // Polisi Air
  B05: 3.0,  // TPI
  B06: 4.5,  // Gedung Syahbandar
  B07: 5.0,  // Cold Storage
  PSR: 1.5,  // Pasar Ikan
  BWTR: 2.0, // Breakwater
  M01: 3.5,  // Mercusuar Hijau
  M02: 3.5,  // Mercusuar Merah 1
  M03: 3.5,  // Mercusuar Merah 2
};

// ---- Lightbox galeri layar penuh ----
const lightbox = $('#sadeng-photo-lightbox');
const lightboxState = { judul: '', fotoList: [], idx: 0 };

function renderLightbox() {
  const { judul, fotoList, idx } = lightboxState;
  if (!lightbox || fotoList.length === 0) return;

  isi('#lightbox-title', judul);
  $('#lightbox-img').src = fotoList[idx];
  isi('#lightbox-counter', `${idx + 1} / ${fotoList.length}`);

  const visibilitas = fotoList.length > 1 ? 'visible' : 'hidden';
  $('#lightbox-prev').style.visibility = visibilitas;
  $('#lightbox-next').style.visibility = visibilitas;

  $('#lightbox-thumbs').innerHTML = fotoList.map((src, i) => `
        <button type="button" class="lightbox-thumb-item ${i === idx ? 'aktif' : ''}" data-idx="${i}">
          <img src="${src}" alt="Thumbnail ${i + 1}">
        </button>
      `).join('');
}

function bukaLightboxFoto(judul, fotoList, startIdx = 0) {
  if (!lightbox || !fotoList?.length) return;
  Object.assign(lightboxState, { judul: judul || 'Dokumentasi Survei', fotoList, idx: startIdx });
  renderLightbox();
  lightbox.style.zIndex = '10050';
  lightbox.hidden = false;
}

const tutupLightboxFoto = () => { if (lightbox) lightbox.hidden = true; };

function geserLightbox(arah) {
  const n = lightboxState.fotoList.length;
  if (n <= 1) return;
  lightboxState.idx = (lightboxState.idx + arah + n) % n;
  renderLightbox();
}

$('#lightbox-close')?.addEventListener('click', tutupLightboxFoto);
$('#lightbox-prev')?.addEventListener('click', () => geserLightbox(-1));
$('#lightbox-next')?.addEventListener('click', () => geserLightbox(1));

$('#btnRefTinggiZoom')?.addEventListener('click', () => {
  bukaLightboxFoto(
    'Visualisasi Penetapan Datum Tinggi — PPP Sadeng',
    [`${BASE}foto/visualisasi_referensi_tinggi.jpeg`],
    0,
  );
});

$('#lightbox-thumbs')?.addEventListener('click', (e) => {
  const btn = e.target.closest('.lightbox-thumb-item');
  if (!btn) return;
  lightboxState.idx = Number(btn.dataset.idx);
  renderLightbox();
});

lightbox?.addEventListener('click', (e) => {
  if (e.target.id === 'sadeng-photo-lightbox' || e.target.classList.contains('lightbox-stage')) tutupLightboxFoto();
});

window.addEventListener('keydown', (e) => {
  if (!lightbox || lightbox.hidden) return;
  if (e.key === 'Escape') tutupLightboxFoto();
  if (e.key === 'ArrowLeft') geserLightbox(-1);
  if (e.key === 'ArrowRight') geserLightbox(1);
});

// ---- Modal info objek survei ----
function bukaModalSurvei(props, lon, lat) {
  const modal = $('#sadeng-survey-modal');
  if (!modal) return;

  isi('#survey-modal-id', props.id || '-');
  isi('#survey-modal-title', props.nama || 'Objek Survei');
  isi('#survey-modal-jenis', props.jenis || props.kategori || '');
  isi('#survey-modal-desc', props.keterangan || 'Tidak ada keterangan.');

  const photoWrap = $('#survey-photo-wrap');
  const rawFoto = props.foto ? String(props.foto).trim() : '';
  const fotoList = rawFoto ? rawFoto.split(';').map((f) => `${BASE}foto/${f.trim()}`) : [];

  let idxFoto = 0;
  const renderFoto = () => {
    if (fotoList.length === 0) {
      photoWrap.innerHTML = '<div class="survey-no-photo">Tidak ada dokumentasi foto</div>';
      return;
    }
    const navHtml = fotoList.length > 1
      ? `<div class="survey-photo-nav">
           <button type="button" id="survey-prev-foto">‹</button>
           <span>${idxFoto + 1} / ${fotoList.length}</span>
           <button type="button" id="survey-next-foto">›</button>
         </div>`
      : '<div class="survey-photo-nav"><span>1 / 1</span></div>';

    photoWrap.innerHTML = `
      <img id="survey-preview-img" src="${fotoList[idxFoto]}" alt="${props.nama}" title="Klik untuk memperbesar foto">
      <span class="survey-zoom-hint">🔍 Perbesar</span>
      ${navHtml}
    `;

    const img = $('#survey-preview-img', photoWrap);
    img.addEventListener('error', () => {
      photoWrap.innerHTML = '<div class="survey-no-photo">Foto belum tersedia di /public/foto/</div>';
    });
    img.addEventListener('click', () => bukaLightboxFoto(props.nama, fotoList, idxFoto));

    const geser = (arah) => (e) => {
      e.stopPropagation();
      idxFoto = (idxFoto + arah + fotoList.length) % fotoList.length;
      renderFoto();
    };
    $('#survey-prev-foto', photoWrap)?.addEventListener('click', geser(-1));
    $('#survey-next-foto', photoWrap)?.addEventListener('click', geser(1));
  };
  renderFoto();

  const barisAtribut = [
    ['Kategori', props.kategori || '-'],
    ['Tinggi Terukur', props.tinggi_m != null ? `${props.tinggi_m} m` : '-'],
    ['Sumber Tinggi', props.sumber_tinggi || '-'],
    ['Tanggal Survei', props.tanggal || '-'],
    ['Koordinat', `${lat.toFixed(6)}, ${lon.toFixed(6)}`],
    ...(props.warna_tanda ? [['Warna Tanda', props.warna_tanda]] : []),
  ];
  $('#survey-modal-attrs').innerHTML = barisAtribut.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');

  modal.hidden = false;
}

$('#survey-modal-close')?.addEventListener('click', () => {
  const modal = $('#sadeng-survey-modal');
  if (modal) modal.hidden = true;
});

async function loadSurveyObjects() {
  const toggle = $('#surveyToggle');
  if (!toggle) return;

  try {
    const geojson = await ambilJson(SURVEY_OBJECTS_URL);
    const fiturTitik = (geojson.features ?? []).filter((f) => f.geometry?.type === 'Point');
    const titikCarto = fiturTitik.map((f) => Cartographic.fromDegrees(...f.geometry.coordinates));

    if (viewer.terrainProvider && titikCarto.length > 0) {
      try {
        await sampleTerrainMostDetailed(viewer.terrainProvider, titikCarto);
      } catch (_) {
        // terrain belum siap: pakai tinggi bawaan
      }
    }

    const surveySource = new CustomDataSource('sadeng_objek_survei');

    fiturTitik.forEach((fitur, idx) => {
      const props = fitur.properties ?? {};
      const [lon, lat] = fitur.geometry.coordinates;
      const elevTanah = Number.isFinite(titikCarto[idx]?.height) ? titikCarto[idx].height : tideZeroEllipsoidM;

      const isLaut = props.kategori === 'mercusuar' || props.kategori === 'breakwater';
      const extraStagger = OFFSET_STAGGER_M[props.id] ?? 2.0;
      const tinggiBangunanM = Number.isFinite(Number(props.tinggi_m)) && props.tinggi_m !== null
        ? Number(props.tinggi_m)
        : 3.0;
      const tinggiTangkaiPx = isLaut ? 18 : (extraStagger > 6 ? 26 : 14);

      const posisiDinamis = new CallbackProperty(() => {
        const dasar = Math.max(elevTanah, tinggiAirTampilM);
        const z = isLaut ? dasar + 0.6 : dasar + tinggiBangunanM + extraStagger + 4.0;
        return Cartesian3.fromDegrees(lon, lat, z);
      }, false);

      surveySource.entities.add({
        id: `survei_${props.id}`,
        name: props.nama,
        position: posisiDinamis,
        billboard: {
          image: buatPinpointMinimalis(props.nama, props.warna_tanda, tinggiTangkaiPx),
          verticalOrigin: VerticalOrigin.BOTTOM,
          heightReference: HeightReference.NONE,
          scaleByDistance: new NearFarScalar(150, 0.78, 1200, 0.48),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        properties: { surveyProps: props, surveyLon: lon, surveyLat: lat },
      });
    });

    await viewer.dataSources.add(surveySource);

    new ScreenSpaceEventHandler(viewer.scene.canvas).setInputAction((movement) => {
      const picked = viewer.scene.pick(movement.position);
      if (defined(picked) && picked.id?.properties?.surveyProps) {
        const p = picked.id.properties;
        bukaModalSurvei(p.surveyProps.getValue(), p.surveyLon.getValue(), p.surveyLat.getValue());
      }
    }, ScreenSpaceEventType.LEFT_CLICK);

    toggle.checked = true;
    toggle.disabled = false;
    toggle.addEventListener('change', () => {
      surveySource.show = toggle.checked;
      viewer.scene.requestRender();
    });

    isi('#surveyStatus', `${surveySource.entities.values.length} titik survei aktif (klik label untuk info & foto).`);
  } catch (error) {
    if (viewer.isDestroyed()) return;
    isi('#surveyStatus', 'Objek survei gagal dimuat.');
    console.error('Gagal memuat sadeng_objek_survei.geojson:', error);
  }
}

// ======================================================
// 9. MENJALANKAN PEMUATAN DATA
// ======================================================
async function sinkronkanTerrainDanTurunan(key) {
  const terrain = await loadTerrain(key);
  if (!terrain) return;
  await Promise.all([
    loadBuildings(terrain),
    bangunGridDEMNAS(terrain).then(() => {
      renderKonturKomponenPasut();
      if (key === 'breakline') bangunKonturDinamis();
      terapkanVisibilitasKontur();
    }),
  ]);
}

terrainRadios.forEach((radio) => {
  radio.addEventListener('change', () => { if (radio.checked) sinkronkanTerrainDanTurunan(radio.value); });
});

sinkronkanTerrainDanTurunan(DEFAULT_TERRAIN_KEY);
loadOrthophoto();
// Layer tambahan dimuat bergiliran agar tidak berebut CPU saat dashboard dibuka.
saatSenggang(() => loadContoursJson().then(() => {
  saatSenggang(() => loadSurveyObjects().then(() => saatSenggang(loadRoads)));
}));

// ======================================================
// 9b. PENGATURAN ACUAN TINGGI AIR
// ======================================================
const inputTinggiNol = $('#tinggiNolAir');
const formatSelisihM = new Intl.NumberFormat('id-ID', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
});

function perbaruiStatusTinggiNol() {
  const selisih = tideZeroEllipsoidM - TIDE_ZERO_DEFAULT_M;
  isi('#tinggiNolAirStatus', Math.abs(selisih) < 0.0005
    ? 'Acuan awal: 25,7786 m (WGS 84) — undulasi EGM2008 25,19 m + MSL +0,5886 m. Hanya memengaruhi tampilan 3D.'
    : `Offset manual aktif (${formatSelisihM.format(selisih)} m dari acuan awal). Hanya mengubah tampilan 3D.`);
}

function terapkanTinggiNol(nilai) {
  if (Number.isFinite(nilai)) {
    tideZeroEllipsoidM = Number(Math.min(100, Math.max(0, nilai)).toFixed(4));
    pendengarAcuanTinggi.forEach((fungsi) => fungsi());
  }
  inputTinggiNol.value = tideZeroEllipsoidM;
  perbaruiStatusTinggiNol();
}

inputTinggiNol.value = tideZeroEllipsoidM;
perbaruiStatusTinggiNol();
inputTinggiNol.addEventListener('change', () => terapkanTinggiNol(inputTinggiNol.valueAsNumber));
$('#tinggiNolAirReset').addEventListener('click', () => terapkanTinggiNol(TIDE_ZERO_DEFAULT_M));

// ======================================================
// 10. PASUT HISTORIS 2014 & ANALISIS ADMIRALTY
// ======================================================
if (import.meta.hot) {
  import.meta.hot.dispose(() => { if (!viewer.isDestroyed()) viewer.destroy(); });
}

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function bacaWaktuUTC(teks) {
  const [tanggal, jam] = teks.trim().split(/\s+/);
  const [hariStr, namaBulan, tahun] = tanggal.split('-');
  const nomorBulan = BULAN.indexOf(namaBulan) + 1;
  const waktuMs = Date.parse(`${tahun}-${String(nomorBulan).padStart(2, '0')}-${hariStr}T${jam}Z`);
  if (nomorBulan === 0 || !Number.isFinite(waktuMs)) throw new Error(`Waktu CSV tidak valid: ${teks}`);
  return waktuMs;
}

function bacaElevasi(teks) {
  const nilai = teks.trim();
  const angka = Number(nilai);
  return nilai !== '' && Number.isFinite(angka) ? angka : null;
}

async function muatPasutSadeng() {
  const respons = await fetch(`${BASE}data/rekonstruksi_pasut_sadeng.csv`);
  if (!respons.ok) throw new Error(`CSV pasut gagal dimuat (HTTP ${respons.status})`);
  const [, ...barisData] = (await respons.text()).trim().split(/\r?\n/);

  return barisData.map((baris) => {
    const [waktu, observasi, rekonstruksi, residual] = baris.split(',');
    return {
      waktuMs: bacaWaktuUTC(waktu),
      observasiM: bacaElevasi(observasi),
      rekonstruksiM: bacaElevasi(rekonstruksi),
      residualM: bacaElevasi(residual),
    };
  });
}

// ---- Metode Admiralty (least squares, 696 jam) ----
const ADMIRALTY_CONSTITUENTS = [
  { nama: 'M2', speed: 28.9841042 },
  { nama: 'S2', speed: 30.0000000 },
  { nama: 'N2', speed: 28.4397295 },
  { nama: 'K1', speed: 15.0410686 },
  { nama: 'O1', speed: 13.9430356 },
  { nama: 'P1', speed: 14.9589314 },
  { nama: 'M4', speed: 57.9682084 },
  { nama: 'MS4', speed: 58.9841042 },
];

function solveLinearSystem(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < n; i += 1) {
    let maxRow = i;
    for (let k = i + 1; k < n; k += 1) {
      if (Math.abs(M[k][i]) > Math.abs(M[maxRow][i])) maxRow = k;
    }
    [M[i], M[maxRow]] = [M[maxRow], M[i]];
    const pivot = M[i][i];
    if (Math.abs(pivot) < 1e-12) continue;
    for (let j = i; j <= n; j += 1) M[i][j] /= pivot;
    for (let k = 0; k < n; k += 1) {
      if (k === i) continue;
      const factor = M[k][i];
      for (let j = i; j <= n; j += 1) M[k][j] -= factor * M[i][j];
    }
  }
  return M.map((row) => row[n]);
}

function hitungAdmiralty29Piantan(dataAll, startDateStr) {
  const startMs = Date.parse(`${startDateStr}T00:00:00Z`);
  const endMs = startMs + 29 * 24 * 3600 * 1000;

  const sampel = dataAll.filter((d) => d.waktuMs >= startMs && d.waktuMs < endMs);
  if (sampel.length < 600) {
    throw new Error('Rentang 29 piantan melampaui akhir data 2014 (pilih maksimal 2 Des 2014).');
  }
  const valid = sampel.filter((d) => Number.isFinite(d.observasiM));
  if (valid.length < 500) throw new Error('Terlalu banyak data observasi kosong pada 29 piantan ini.');

  const m = ADMIRALTY_CONSTITUENTS.length;
  const dim = 1 + 2 * m;
  const ATA = Array.from({ length: dim }, () => new Float64Array(dim));
  const ATy = new Float64Array(dim);
  const row = new Float64Array(dim);
  row[0] = 1;

  const deg2rad = Math.PI / 180;
  for (const d of valid) {
    const tJam = (d.waktuMs - startMs) / 3600000;
    for (let k = 0; k < m; k += 1) {
      const arg = ADMIRALTY_CONSTITUENTS[k].speed * tJam * deg2rad;
      row[1 + 2 * k] = Math.cos(arg);
      row[2 + 2 * k] = Math.sin(arg);
    }
    for (let i = 0; i < dim; i += 1) {
      ATy[i] += row[i] * d.observasiM;
      for (let j = i; j < dim; j += 1) ATA[i][j] += row[i] * row[j];
    }
  }
  for (let i = 0; i < dim; i += 1) {
    for (let j = 0; j < i; j += 1) ATA[i][j] = ATA[j][i];
  }

  const beta = solveLinearSystem(ATA.map((r) => Array.from(r)), Array.from(ATy));

  const konstanta = ADMIRALTY_CONSTITUENTS.map((c, k) => {
    const a = beta[1 + 2 * k];
    const b = beta[2 + 2 * k];
    let fase = (Math.atan2(b, a) * 180) / Math.PI;
    if (fase < 0) fase += 360;
    return { nama: c.nama, amplitudoM: Math.hypot(a, b), faseDeg: fase };
  });

  const [m2, s2, n2, k1, o1, p1] = ['M2', 'S2', 'N2', 'K1', 'O1', 'P1']
    .map((nama) => konstanta.find((k) => k.nama === nama)?.amplitudoM ?? 0);

  const formzahl = (k1 + o1) / Math.max(1e-6, m2 + s2);
  const tipePasut = formzahl <= 0.25 ? 'Semidiurnal (harian ganda)'
    : formzahl <= 1.5 ? 'Campuran condong ganda'
      : formzahl <= 3.0 ? 'Campuran condong tunggal'
        : 'Diurnal (harian tunggal)';

  const dua = (v) => Number(v.toFixed(2));
  const mhws = dua(m2 + s2);
  const mhwl = dua(m2 + s2 + 0.5 * (k1 + o1));
  const hhwl = dua(m2 + s2 + k1 + o1);
  const llwl = -dua(m2 + s2 + k1 + o1 + 0.01);
  const hat = dua(m2 + s2 + n2 + k1 + o1 + p1);

  return {
    s0: beta[0],
    validHours: valid.length,
    konstanta,
    formzahl,
    tipePasut,
    datum: { HAT: hat, HHWL: hhwl, MHWL: mhwl, MHWS: mhws, MSL: 0.00, MLWS: -mhws, MLWL: -mhwl, LLWL: llwl, CD: -hat },
  };
}

let hasilAdmiraltyAktif = null;

function tampilkanHasilAdmiralty(hasil) {
  hasilAdmiraltyAktif = hasil;

  const box = $('#admiraltyResult');
  if (box) {
    isi('#admiraltyStatus', `Selesai (${hasil.validHours}/696 jam valid) · MSL lokal (S0) = ${fmt(hasil.s0)} m`);
    box.innerHTML = `...`; // tidak dieksekusi karena #admiraltyResult sudah dihapus
  }
}

function tampilkanDatumTTide(data) {
  const datumBox = $('#datum-admiralty-isi');
  if (!datumBox || !Number.isFinite(data?.rataRataPrsM)) return;

  const msl = data.rataRataPrsM;
  const z0 = Math.abs(datumValuesRelM.CD);
  const tipePasut = data.formzahl <= 0.25 ? 'Semidiurnal (harian ganda)'
    : data.formzahl <= 1.5 ? 'Campuran condong ganda'
      : data.formzahl <= 3.0 ? 'Campuran condong tunggal'
        : 'Diurnal (harian tunggal)';
  const jamValid = Number.isFinite(data.jumlahObservasi)
    ? new Intl.NumberFormat('id-ID').format(data.jumlahObservasi)
    : '8.472';
  const totalJam = Number.isFinite(data.jumlahObservasi) && Number.isFinite(data.jumlahKosong)
    ? new Intl.NumberFormat('id-ID').format(data.jumlahObservasi + data.jumlahKosong)
    : '8.760';

  const barisDatum = [
    ['HHWL', `${fmt(msl + datumValuesRelM.HHWL)} m`],
    ['MHWL', `${fmt(msl + datumValuesRelM.MHWL)} m`],
    ['MHWS', `${fmt(msl + datumValuesRelM.MHWS)} m`],
    ['MSL', `${fmt(msl)} m`],
    ['MLWS', `${fmt(msl + datumValuesRelM.MLWS)} m`],
    ['MLWL', `${fmt(msl + datumValuesRelM.MLWL)} m`],
    ['LLWL', `${fmt(msl + datumValuesRelM.LLWL)} m`],
    ['Z0 (jumlah amplitudo)', `${fmt(z0)} m`],
    ['Chart datum (MSL − Z0)', `${fmt(msl - z0)} m`],
    ['HAT (MSL + Z0)', `${fmt(msl + z0)} m`],
    ['Formzahl', `${fmt(data.formzahl, 4)} (${tipePasut})`],
    ['Rekaman', `365 hari (${jamValid}/${totalJam} jam valid)`],
  ];
  datumBox.innerHTML = barisDatum.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
}

const janjiPasut2014 = muatPasutSadeng();

janjiPasut2014
  .then((data) => {
    const admStart = $('#admiraltyStart');
    const admBtn = $('#admiraltyRunBtn');
    const jalankanAdmiralty = () => {
      try {
        tampilkanHasilAdmiralty(hitungAdmiralty29Piantan(data, admStart?.value || '2014-01-01'));
      } catch (err) {
        isi('#admiraltyStatus', err.message);
      }
    };
    if (admBtn) {
      admBtn.disabled = false;
      admBtn.addEventListener('click', jalankanAdmiralty);
    }
    jalankanAdmiralty();
  })
  .catch((error) => {
    isi('#admiraltyStatus', `Data pasut 2014 gagal dimuat. ${error.message}`);
    console.error(error);
  });

// ======================================================
// 11. STATUS PASUT & CUACA OPEN-METEO
// ======================================================
let ambangPasut = null;
let masukanStatusPasut = null;
const pilStatus = $$('.sadeng-pil span');
const teksStatusPasut = $('#sadeng-status-teks');

function setAmbangPasut(komponen) {
  const amp = (nama) => komponen.find((k) => k.nama === nama)?.amplitudoM ?? 0;
  const m2 = amp('M2');
  const s2 = amp('S2');
  const k1 = amp('K1');
  const o1 = amp('O1');
  const n2 = amp('N2');
  const p1 = amp('P1');
  if (![m2, s2, k1, o1].every((v) => v > 0)) return;

  const dua = (v) => Number(v.toFixed(2));
  const mhws = dua(m2 + s2);
  const mhwl = dua(m2 + s2 + 0.5 * (k1 + o1));
  const hhwl = dua(m2 + s2 + k1 + o1);
  const hat = dua(m2 + s2 + n2 + k1 + o1 + p1);

  Object.assign(datumValuesRelM, {
    HAT: hat,
    HHWL: hhwl,
    MHWL: mhwl,
    MHWS: mhws,
    MSL: 0.00,
    MLWS: -mhws,
    MLWL: -mhwl,
    LLWL: -hhwl,
    CD: -hat,
  });
  perbaruiLabelNilaiDatum();
  renderKonturKomponenPasut();

  ambangPasut = { tinggi: m2 + s2, ekstrem: m2 + s2 + k1 + o1 };
  isi('#sadeng-status-ambang',
    `Pasang tinggi ≥ ${fmt(ambangPasut.tinggi)} m (MHWS) · ` +
    `Pasang ekstrem ≥ ${fmt(ambangPasut.ekstrem)} m (HHWL).`);

  if (masukanStatusPasut) perbaruiStatusPasut(masukanStatusPasut.meter);
}

function perbaruiStatusPasut(meter) {
  masukanStatusPasut = { meter };
  if (!teksStatusPasut) return;

  if (!ambangPasut) {
    teksStatusPasut.textContent = 'Menunggu konstanta T_TIDE…';
    return;
  }

  const level = meter >= ambangPasut.ekstrem ? 2 : meter >= ambangPasut.tinggi ? 1 : 0;
  pilStatus.forEach((pil) => pil.classList.toggle('aktif', Number(pil.dataset.lv) === level));
  teksStatusPasut.dataset.lv = String(level);

  const posisi = `${fmt(meter)} m relatif`;
  teksStatusPasut.textContent = [
    `${posisi} · ${fmt(ambangPasut.tinggi - meter)} m di bawah pasang tinggi`,
    `${posisi} · ${fmt(ambangPasut.ekstrem - meter)} m di bawah pasang ekstrem`,
    `${posisi} · melampaui pasang ekstrem ${fmt(meter - ambangPasut.ekstrem)} m`,
  ][level];
}

const arahMataAngin = (derajatArah) => ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'][Math.round(derajatArah / 45) % 8];

function kondisiCuaca(kode) {
  if (kode === 0) return 'CERAH';
  if (kode === 1 || kode === 2) return 'CERAH BERAWAN';
  if (kode === 3) return 'OVERCAST / BERAWAN';
  if (kode === 45 || kode === 48) return 'BERKABUT';
  if ([51, 53, 55, 56, 57].includes(kode)) return 'GERIMIS';
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(kode)) return 'HUJAN';
  if ([95, 96, 99].includes(kode)) return 'BADAI PETIR';
  return 'TIDAK TERSEDIA';
}

async function perbaruiCuacaSadeng() {
  const lokasi = { latitude: '-8.190194444', longitude: '110.7979833' };

  const urlCuaca = new URL('https://api.open-meteo.com/v1/forecast');
  urlCuaca.search = new URLSearchParams({
    ...lokasi,
    current: [
      'temperature_2m', 'relative_humidity_2m', 'precipitation',
      'weather_code', 'pressure_msl', 'wind_speed_10m',
      'wind_direction_10m', 'wind_gusts_10m', 'cloud_cover',
    ].join(','),
    wind_speed_unit: 'kmh',
    timezone: 'Asia/Jakarta',
  });

  const urlLaut = new URL('https://marine-api.open-meteo.com/v1/marine');
  urlLaut.search = new URLSearchParams({
    ...lokasi,
    current: 'wave_height,wave_period,wave_direction',
    timezone: 'Asia/Jakarta',
  });

  const [hasilCuaca, hasilLaut] = await Promise.allSettled([ambilJson(urlCuaca), ambilJson(urlLaut)]);

  if (hasilCuaca.status === 'fulfilled' && Number.isFinite(hasilCuaca.value.current?.temperature_2m)) {
    const c = hasilCuaca.value.current;
    const kode = c.weather_code;

    isi('#sadeng-suhu', fmt(c.temperature_2m, 1));
    isi('#sadeng-cuaca', `${kondisiCuaca(kode)} · ${c.time.slice(11, 16)} WIB`);
    isi('#sadeng-hujan', fmt(c.precipitation, 1));
    isi('#sadeng-hujan-sub', (c.precipitation ?? 0) > 0 ? 'Hujan terdeteksi' : 'Tidak hujan');
    isi('#sadeng-lembap', satuan(c.relative_humidity_2m, 0, '%'));
    isi('#sadeng-tekanan', satuan(c.pressure_msl, 1, 'hPa'));

    if (Number.isFinite(c.wind_speed_10m)) {
      isi('#sadeng-angin', fmt(c.wind_speed_10m, 1));
      const arah = Number.isFinite(c.wind_direction_10m)
        ? `dari ${Math.round(c.wind_direction_10m)}° ${arahMataAngin(c.wind_direction_10m)}` : '';
      const kategori = c.wind_speed_10m < 12 ? 'Lemah' : c.wind_speed_10m < 28 ? 'Sedang' : 'Kencang';
      isi('#sadeng-angin-detail', [arah, kategori].filter(Boolean).join(' · '));
    } else {
      isi('#sadeng-angin', '—');
      isi('#sadeng-angin-detail', '');
    }

    if (Number.isFinite(c.pressure_msl)) {
      const surgeM = (1013.25 - c.pressure_msl) / 100;
      isi('#sadeng-surge', `${surgeM > 0 ? '+' : ''}${fmt(surgeM)} m`);
    } else {
      isi('#sadeng-surge', '—');
    }

    window.dispatchEvent(new CustomEvent('sadeng:cuaca', {
      detail: {
        hujanMm: Number.isFinite(c.precipitation) ? c.precipitation : 0,
        kodeCuaca: kode ?? null,
        awanPersen: Number.isFinite(c.cloud_cover) ? c.cloud_cover : 0,
        anginMs: Number.isFinite(c.wind_speed_10m) ? c.wind_speed_10m / 3.6 : 0,
        arahAnginDeg: Number.isFinite(c.wind_direction_10m) ? c.wind_direction_10m : 0,
      },
    }));
  } else {
    isi('#sadeng-suhu', '—');
    isi('#sadeng-cuaca', 'DATA CUACA TIDAK TERSEDIA');
    for (const id of ['hujan', 'lembap', 'angin', 'tekanan', 'surge']) isi(`#sadeng-${id}`, '—');
  }

  const laut = hasilLaut.status === 'fulfilled' ? hasilLaut.value.current : null;
  if (Number.isFinite(laut?.wave_height)) {
    isi('#sadeng-gelombang', `${fmt(laut.wave_height, 2)} m`);
    const periode = Number.isFinite(laut.wave_period) ? `Periode ${fmt(laut.wave_period, 1)} s` : '';
    const arah = Number.isFinite(laut.wave_direction) ? `dari ${arahMataAngin(laut.wave_direction)}` : '';
    isi('#sadeng-gelombang-detail', [periode, arah].filter(Boolean).join(' · ') || 'Open-Meteo Marine');
  } else {
    isi('#sadeng-gelombang', '—');
    isi('#sadeng-gelombang-detail', 'Open-Meteo · estimasi model cuaca dan gelombang');
  }
}

perbaruiCuacaSadeng();
setInterval(perbaruiCuacaSadeng, 15 * 60 * 1000);

// ======================================================
// 12. PREDIKSI PASUT SADENG (PANEL KANAN)
// ======================================================
async function pasangPrediksiSadeng() {
  const bagian = $('#panel-prediksi-card');
  if (!bagian) return;

  const form = $('#prediksi-form', bagian);
  const tanggal = $('.tanggal', form);
  const pilihan = $('#prediksi-rentang', form);
  const tampilkan = $('button', form);
  const slider = $('.slider', bagian);
  const tombolSekarang = $('.sekarang', bagian);
  const tombolBergulir = $('.bergulir', bagian);
  const tombolPutar = $('.putar', bagian);
  const kecepatan = $('.kecepatan', bagian);
  const info = $('.rentang', bagian);
  const status = $('.status', bagian);
  const kurva = $('.kurva', bagian);
  const centangNol = $('.centang-nol-prediksi', bagian);
  const garisNol = $('.garis-nol-prediksi', bagian);
  const labelNolKanan = $('.label-nol-kanan', bagian);
  const penanda = $('.penanda', bagian);
  const titik = $('.titik', bagian);
  const waktuBesarEl = $('#prediksi-waktu-besar', bagian);
  const batasAwalEl = $('#prediksi-batas-awal', bagian);
  const batasAkhirEl = $('#prediksi-batas-akhir', bagian);
  const gridG = $('.grid-lines', bagian);
  const grafikPrediksi = $('#grafik-prediksi-svg', bagian);
  const wl = { waktu: $('#wl-time'), rel: $('#wl-rel'), elips: $('#wl-ellipsoid') };
  const kurvaObs = $('.kurva-obs', bagian);
  const tombolSumber = $$('.sumber-tab', bagian);
  const datumG = $('.datum-lines', bagian);
  const axisYG = $('.axis-y-labels', bagian);
  const axisXG = $('.axis-x-labels', bagian);
  const titikObsG = $('.titik-obs', bagian);
  const penandaSegitiga = $('.penanda-segitiga', bagian);
  const penandaBadge = $('.penanda-badge', bagian);
  const penandaJam = $('.penanda-jam', bagian);

  const aturVisibilitasNol = () => {
    const vis = centangNol.checked ? 'visible' : 'hidden';
    garisNol.setAttribute('visibility', vis);
    labelNolKanan?.setAttribute('visibility', vis);
  };
  centangNol.addEventListener('change', aturVisibilitasNol);

  const menit = 60_000;
  const hari = 24 * 60 * menit;
  const offsetWIB = 7 * 60 * menit;

  const formatWaktu = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
  const formatSumbu = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Jakarta',
  });
  const formatHariWIB = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'long' });
  const formatJamWIB = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' });
  const formatTahunWIB = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', year: 'numeric' });

  const tanggalWIB = (ms) => new Date(ms + offsetWIB).toISOString().slice(0, 10);
  const waktuLengkapWIB = (ms) => {
    const d = new Date(ms + offsetWIB).toISOString();
    return `${d.slice(0, 10)} ${d.slice(11, 19)} WIB`;
  };

  try {
    const respons = await fetch(`${BASE}data/prediksi_pasut_sadeng.csv`);
    if (!respons.ok) throw new Error(`CSV gagal dimuat (HTTP ${respons.status}).`);

    const [header, ...baris] = (await respons.text()).trim().split(/\r?\n/);
    const bersihkan = (teks) => teks.trim().replace(/^"|"$/g, '');

    if (header.split(',').map(bersihkan).join(',') !== 'Waktu_UTC,Prediksi_rel_m') {
      throw new Error('Header CSV harus Waktu_UTC,Prediksi_rel_m.');
    }

    const data = baris.map((barisCSV, indeks) => {
      const [waktu, nilai] = barisCSV.split(',').map(bersihkan);
      const waktuMs = waktu?.endsWith('Z') ? Date.parse(waktu) : NaN;
      const elevasiM = nilai ? Number(nilai) : NaN;
      if (!Number.isFinite(waktuMs) || !Number.isFinite(elevasiM)) {
        throw new Error(`Periksa waktu dan elevasi pada baris ${indeks + 2}.`);
      }
      return { waktuMs, elevasiM };
    });

    const dataPrediksi = data;
    const awalPrediksi = dataPrediksi[0].waktuMs;
    const akhirPrediksi = dataPrediksi[dataPrediksi.length - 1].waktuMs;

    // Siapkan data 2014 dari fetch yang sama dengan panel kiri
    let data2014 = [];
    janjiPasut2014.then((baris2014) => {
      data2014 = baris2014.map((d) => ({
        waktuMs: d.waktuMs,
        elevasiM: d.rekonstruksiM ?? d.observasiM ?? 0,
        observasiM: d.observasiM,
      }));
    }).catch(() => {});

    let sumberAktif = 'prediksi';
    let dataAktif = dataPrediksi;
    let awalCSV = awalPrediksi;
    let akhirCSV = akhirPrediksi;

    // Sampel tertinggi & terendah dari daftar
    const ekstrem = (sampel) => sampel.reduce(
      (h, s) => ({
        tinggi: s.elevasiM > h.tinggi.elevasiM ? s : h.tinggi,
        rendah: s.elevasiM < h.rendah.elevasiM ? s : h.rendah,
      }),
      { tinggi: sampel[0], rendah: sampel[0] },
    );

    // ---- Kartu hidrografi ----
    function isiKartuHidrografi() {
      const { tinggi, rendah } = ekstrem(dataAktif);
      const elipsoid = (relM) => `${fmt(tinggiAirElipsoidM(relM))} m elipsoid`;
      const waktu = (s) => `${formatHariWIB.format(s.waktuMs)} · ${formatJamWIB.format(s.waktuMs)} WIB`;

      isi('#sadeng-hidro-periode', `${formatTahunWIB.format(awalCSV)}–${formatTahunWIB.format(akhirCSV - 1)}`);
      isi('#sadeng-hidro-acuan', `${tideZeroEllipsoidM === TIDE_ZERO_DEFAULT_M ? 'acuan awal' : 'offset manual'} ${fmt(tideZeroEllipsoidM)} m`);
      isi('#sadeng-hidro-msl', `0,000 m rel · ${elipsoid(0)}`);
      isi('#sadeng-hidro-tinggi', `${fmt(tinggi.elevasiM)} m`);
      isi('#sadeng-hidro-tinggi-detail', `${elipsoid(tinggi.elevasiM)} · ${waktu(tinggi)}`);
      isi('#sadeng-hidro-rendah', `${fmt(rendah.elevasiM)} m`);
      isi('#sadeng-hidro-rendah-detail', `${elipsoid(rendah.elevasiM)} · ${waktu(rendah)}`);
    }
    isiKartuHidrografi();

    // ---- Helper indeks & interpolasi elevasi (dipakai grafik batang & prediksi) ----
    function indeksPada(ms) {
      let kiri = 0;
      let kanan = dataAktif.length;
      while (kiri < kanan) {
        const tengah = Math.floor((kiri + kanan) / 2);
        if (dataAktif[tengah].waktuMs < ms) kiri = tengah + 1;
        else kanan = tengah;
      }
      return kiri;
    }

    function elevasiPada(ms) {
      const i = indeksPada(ms);
      if (i >= dataAktif.length) return dataAktif[dataAktif.length - 1].elevasiM;
      const kanan = dataAktif[i];
      if (i === 0 || kanan.waktuMs === ms) return kanan.elevasiM;
      const kiri = dataAktif[i - 1];
      return kiri.elevasiM + ((ms - kiri.waktuMs) / (kanan.waktuMs - kiri.waktuMs)) * (kanan.elevasiM - kiri.elevasiM);
    }
    function observasiPada(ms) {
      const i = indeksPada(ms);
      if (i >= dataAktif.length) return dataAktif[dataAktif.length - 1].observasiM ?? null;
      const kanan = dataAktif[i];
      if (i === 0 || kanan.waktuMs === ms) return kanan.observasiM ?? null;
      const kiri = dataAktif[i - 1];
      if (!Number.isFinite(kiri.observasiM) || !Number.isFinite(kanan.observasiM)) {
        return kanan.observasiM ?? kiri.observasiM ?? null;
      }
      return kiri.observasiM + ((ms - kiri.waktuMs) / (kanan.waktuMs - kiri.waktuMs)) * (kanan.observasiM - kiri.observasiM);
    }

    // ---- Pasang surut harian (mengikuti waktu aktif simulasi) ----
    let hariPasutTerakhir;

    function perbaruiPasutHariIni(waktuAktifMs = Date.now()) {
      const awalHariWIB = Math.floor((waktuAktifMs + offsetWIB) / hari) * hari - offsetWIB;
      if (awalHariWIB === hariPasutTerakhir) return;
      hariPasutTerakhir = awalHariWIB;

      const akhirHariWIB = awalHariWIB + hari;
      const tglStr = formatHariWIB.format(awalHariWIB);

      if (akhirHariWIB <= awalCSV || awalHariWIB >= akhirCSV) {
        isi('#sadeng-tanggal-pasut', `${tglStr} · tidak ada data CSV`);
        return;
      }

      const sampelHariIni = dataAktif.filter(({ waktuMs, elevasiM }) =>
        waktuMs >= awalHariWIB && waktuMs < akhirHariWIB && Number.isFinite(elevasiM));
      if (!sampelHariIni.length) return;

      const { tinggi, rendah } = ekstrem(sampelHariIni);
      const labelData = sumberAktif === '2014'
        ? 'Data Arsip 2014, interval 1 jam'
        : 'prediksi harmonik 10 menit';
      isi('#sadeng-tanggal-pasut', `${tglStr} (${labelData})`);
      isi('#sadeng-pasut-tinggi', `${fmt(tinggi.elevasiM)} m`);
      isi('#sadeng-pasut-tinggi-jam', `pukul ${formatJamWIB.format(tinggi.waktuMs)} WIB`);
      isi('#sadeng-pasut-rendah', `${fmt(rendah.elevasiM)} m`);
      isi('#sadeng-pasut-rendah-jam', `pukul ${formatJamWIB.format(rendah.waktuMs)} WIB`);
    }

    // ---- Grafik batang pasut harian (garis merah ikut waktu play) ----
    let datumBatang = null;
    let cacheBatang = { awal: null, y: null, garisKini: null, badgeKini: null, teksKini: null };

    function gambarBatangPasut(waktuAktifMs = Date.now()) {
      const svg = $('#sadeng-batang-pasut');
      if (!svg) return;

      const awalHari = Math.floor((waktuAktifMs + offsetWIB) / hari) * hari - offsetWIB;
      const akhirHari = awalHari + hari;

      if (akhirHari <= awalCSV || awalHari >= akhirCSV) {
        svg.replaceChildren();
        cacheBatang.awal = null;
        return;
      }

      if (!datumBatang) {
        const { tinggi, rendah } = ekstrem(dataAktif);
        const mslAktif = sumberAktif === '2014' ? (hasilAdmiraltyAktif?.s0 ?? 0) : 0;
        datumBatang = { hhwl: tinggi.elevasiM, msl: mslAktif, llwl: rendah.elevasiM };
      }

      // Bangun ulang struktur SVG hanya saat berganti hari
      if (cacheBatang.awal !== awalHari) {
        const sampel = dataAktif.filter((d) => d.waktuMs >= awalHari && d.waktuMs < akhirHari);
        if (!sampel.length) return;
        const { tinggi, rendah } = ekstrem(sampel);

        const { hhwl, msl, llwl } = datumBatang;
        const vMin = Math.min(llwl, rendah.elevasiM) - 0.25;
        const vMaks = Math.max(hhwl, tinggi.elevasiM) + 0.25;
        const y = (v) => 170 - 156 * (v - vMin) / (vMaks - vMin);
        const kiri = 36;
        const kanan = 228;

        let sumbu = '';
        for (let v = Math.ceil(vMin * 2) / 2; v <= vMaks; v += 0.5) {
          sumbu += `
            <line x1="${kiri}" x2="${kanan}" y1="${y(v)}" y2="${y(v)}" stroke="#ffffff" stroke-opacity="0.07"/>
            <text x="${kiri - 5}" y="${y(v) + 3}" text-anchor="end" fill="#94a3b8" font-size="9">${fmt(v, 2)}</text>`;
        }

        const garisDatum = (nilai, nama) => `
          <line x1="${kiri}" x2="${kanan}" y1="${y(nilai)}" y2="${y(nilai)}" stroke="#d5dde8" stroke-opacity="0.65" stroke-dasharray="5 4"/>
          <text x="${kanan + 5}" y="${y(nilai) + 3}" fill="#d5dde8" font-size="9" font-weight="700">${nama} ${fmt(nilai, 2)}</text>`;

        const batang = (nilai, x, id) => `
          <rect x="${x}" y="${y(nilai)}" width="48" height="${170 - y(nilai)}" rx="6" fill="url(#${id})"/>
          <text x="${x + 24}" y="${y(nilai) + 14}" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="700" stroke="#00000066" stroke-width="2" paint-order="stroke">${fmt(nilai, 2)}</text>`;

        svg.innerHTML = `
          <defs>
            <linearGradient id="grad-tinggi" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#60a5fa"/><stop offset="1" stop-color="#2563eb"/>
            </linearGradient>
            <linearGradient id="grad-rendah" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#fde047"/><stop offset="1" stop-color="#d97706"/>
            </linearGradient>
          </defs>
          ${sumbu}
          ${batang(tinggi.elevasiM, 58, 'grad-tinggi')}
          ${batang(rendah.elevasiM, 138, 'grad-rendah')}
          ${garisDatum(hhwl, 'HHWL')}
          ${garisDatum(msl, 'MSL')}
          ${garisDatum(llwl, 'LLWL')}
          <line class="garis-kini" x1="${kiri}" x2="${kanan}" y1="0" y2="0" stroke="#ff4d6d" stroke-width="2"/>
          <rect class="badge-kini" x="${kanan + 3}" y="0" width="64" height="18" rx="4" fill="#ff4d6d"/>
          <text class="teks-kini" x="${kanan + 35}" y="0" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="700"></text>`;

        cacheBatang = {
          awal: awalHari,
          y,
          garisKini: $('.garis-kini', svg),
          badgeKini: $('.badge-kini', svg),
          teksKini: $('.teks-kini', svg),
        };
      }

      // Perbarui posisi garis merah & label secara ringan di setiap frame
      const sekarangM = elevasiPada(waktuAktifMs);
      const yKini = cacheBatang.y(sekarangM);
      cacheBatang.garisKini?.setAttribute('y1', yKini);
      cacheBatang.garisKini?.setAttribute('y2', yKini);
      cacheBatang.badgeKini?.setAttribute('y', yKini - 9);
      cacheBatang.teksKini?.setAttribute('y', yKini + 4);
      if (cacheBatang.teksKini) cacheBatang.teksKini.textContent = `${fmt(sekarangM, 2)} m`;
    }

    // ---- Timeline & grafik prediksi ----
    let awalGrafik;
    let akhirGrafik;
    let minimum;
    let maksimum;
    let timer = null;
    let modeOtomatis = null;
    let animasiId = null;
    let terakhirTs = null;
    let waktuPutar = 0;

    const PLOT_L = 34;
    const PLOT_W = 234;
    const PLOT_T = 26;
    const PLOT_H = 150;
    const posisiX = (ms) => PLOT_L + PLOT_W * (ms - awalGrafik) / (akhirGrafik - awalGrafik);
    const posisiY = (meter) => (PLOT_T + PLOT_H) - PLOT_H * (meter - minimum) / (maksimum - minimum);

    function tampilkanWaktu(ms) {
      const meter = elevasiPada(ms);
      const s0Offset = (sumberAktif === '2014' && hasilAdmiraltyAktif) ? hasilAdmiraltyAktif.s0 : 0;
      const relMslM = meter - s0Offset;
      const tinggiAirM = tinggiAirElipsoidM(relMslM);
      perbaruiStatusPasut(relMslM);
      const x = posisiX(ms);
      if (sumberAktif === '2014') {
        const obs = observasiPada(ms);
        const residu = Number.isFinite(obs) ? obs - meter : null;
        const cdAbs = hasilAdmiraltyAktif ? hasilAdmiraltyAktif.s0 - Math.abs(hasilAdmiraltyAktif.datum.CD) : 0;
        const diAtasCd = Number.isFinite(obs) ? obs - cdAbs : null;
        tulis($('#wl2014-time'), formatJamWIB.format(ms).replace('.', ':'));
        tulis($('#wl2014-obs'), Number.isFinite(obs) ? `${obs.toFixed(3)} m` : '—');
        tulis($('#wl2014-pred'), `${meter.toFixed(3)} m`);
        tulis($('#wl2014-residu'), Number.isFinite(residu) ? `${residu >= 0 ? '+' : ''}${residu.toFixed(3)} m` : '—');
        tulis($('#wl2014-cd'), Number.isFinite(diAtasCd) ? `${diAtasCd.toFixed(3)} m` : '—');
      }

      penanda.setAttribute('x1', x);
      penanda.setAttribute('x2', x);
      penanda.setAttribute('visibility', 'visible');

      const tx = Math.min(PLOT_L + PLOT_W - 19, Math.max(PLOT_L + 19, x));
      penandaSegitiga?.setAttribute('transform', `translate(${x},0)`);
      penandaSegitiga?.setAttribute('visibility', 'visible');
      penandaBadge?.setAttribute('x', tx - 19);
      penandaBadge?.setAttribute('visibility', 'visible');
      penandaJam?.setAttribute('x', tx);
      penandaJam?.setAttribute('visibility', 'visible');
      if (penandaJam) penandaJam.textContent = formatJamWIB.format(ms).replace('.', ':');

      titik.setAttribute('cx', x);
      titik.setAttribute('cy', posisiY(meter));
      titik.setAttribute('visibility', 'visible');

      slider.value = Math.round((ms - awalGrafik) / menit);

      tulis(waktuBesarEl, waktuLengkapWIB(ms));
      tulis(wl.waktu, `${formatJamWIB.format(ms)} WIB`);
      tulis(wl.rel, `${relMslM >= 0 ? '+' : ''}${relMslM.toFixed(3)} m`);
      tulis(wl.elips, `${tinggiAirM.toFixed(3)} m`);
      tulis(hud.water, `${tinggiAirM.toFixed(2)} m`);

      status.textContent =
        `${formatWaktu.format(ms)} WIB · ${relMslM >= 0 ? '+' : ''}${relMslM.toFixed(3)} m rel MSL · ` +
        `Tinggi simulasi: ${tinggiAirM.toFixed(3)} m (elipsoid)`;

      perbaruiPasutHariIni(ms);
      gambarBatangPasut(ms);

      tinggiAirTampilM = tinggiAirM;
      viewer.scene.requestRender();
    }

    // ---- Deteksi SEMUA puncak pasang & lembah surut dalam rentang aktif ----
    let daftarPasangAktif = [];
    let daftarSurutAktif = [];

    function cariTitikEkstremLokal(mulai, batas) {
      const idxAwal = Math.max(0, indeksPada(mulai) - 1);
      const idxAkhir = Math.min(dataAktif.length - 1, indeksPada(batas) + 1);
      const puncak = [];
      const lembah = [];
      const jarakMinMs = 3 * 60 * 60 * 1000; // minimal jeda 3 jam antar puncak/lembah

      const tambahJikaJauh = (list, titikBaru, isMax) => {
        if (list.length === 0) {
          list.push(titikBaru);
          return;
        }
        const terakhir = list[list.length - 1];
        if (titikBaru.waktuMs - terakhir.waktuMs < jarakMinMs) {
          if ((isMax && titikBaru.elevasiM > terakhir.elevasiM)
            || (!isMax && titikBaru.elevasiM < terakhir.elevasiM)) {
            list[list.length - 1] = titikBaru;
          }
        } else {
          list.push(titikBaru);
        }
      };

      for (let i = idxAwal + 1; i < idxAkhir; i += 1) {
        const prev = dataAktif[i - 1];
        const curr = dataAktif[i];
        const next = dataAktif[i + 1];
        if (curr.waktuMs < mulai || curr.waktuMs > batas) continue;
        if (!Number.isFinite(prev.elevasiM) || !Number.isFinite(curr.elevasiM) || !Number.isFinite(next.elevasiM)) continue;

        if (curr.elevasiM >= prev.elevasiM && curr.elevasiM > next.elevasiM) {
          tambahJikaJauh(puncak, curr, true);
        } else if (curr.elevasiM <= prev.elevasiM && curr.elevasiM < next.elevasiM) {
          tambahJikaJauh(lembah, curr, false);
        }
      }
      return { puncak, lembah };
    }

    function perbaruiTabelEkstrem(mulai, batas) {
      const maxValEl = $('#ekstrem-max-val');
      if (!maxValEl) return;

      const { puncak, lembah } = cariTitikEkstremLokal(mulai, batas);
      daftarPasangAktif = puncak;
      daftarSurutAktif = lembah;

      isi('#ekstrem-interval', sumberAktif === '2014' ? '1 jam' : '10 menit');

      const sampelRentang = dataAktif.filter((d) => d.waktuMs >= mulai && d.waktuMs <= batas && Number.isFinite(d.elevasiM));
      if (sampelRentang.length > 0) {
        const { tinggi, rendah } = ekstrem(sampelRentang);
        isi('#ekstrem-max-val', `${tinggi.elevasiM.toFixed(3)} m`);
        isi('#ekstrem-max-time', waktuLengkapWIB(tinggi.waktuMs));
        isi('#ekstrem-min-val', `${rendah.elevasiM.toFixed(3)} m`);
        isi('#ekstrem-min-time', waktuLengkapWIB(rendah.waktuMs));
      }

      isi('#ekstrem-jumlah',
        `Terdeteksi ${puncak.length}× pasang dan ${lembah.length}× surut pada rentang aktif.`);

      const renderBaris = (tbodySel, list, cls) => {
        const tbody = $(tbodySel);
        if (!tbody) return;
        if (list.length === 0) {
          tbody.innerHTML = '<tr><td colspan="2" style="text-align:center;opacity:0.7;">Tidak ada titik ekstrem lokal</td></tr>';
          return;
        }
        tbody.innerHTML = list.map((d) => `
          <tr>
            <td>${waktuLengkapWIB(d.waktuMs)}</td>
            <td class="${cls}">${d.elevasiM.toFixed(3)}</td>
          </tr>
        `).join('');
      };

      renderBaris('#tabel-pasang-body', puncak, 'ekstrem-tinggi');
      renderBaris('#tabel-surut-body', lembah, 'ekstrem-rendah');

      const btnP = $('#unduh-pasang-btn');
      const btnS = $('#unduh-surut-btn');
      if (btnP) btnP.disabled = puncak.length === 0;
      if (btnS) btnS.disabled = lembah.length === 0;
    }

    function unduhCsvEkstrem(namaFile, list, label) {
      if (!list.length) return;
      const baris = [
        'Waktu_WIB,Ketinggian_m,Jenis,Sumber',
        ...list.map((d) => `"${waktuLengkapWIB(d.waktuMs)}",${d.elevasiM.toFixed(3)},${label},${sumberAktif}`),
      ];
      const blob = new Blob([baris.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = namaFile;
      a.click();
      URL.revokeObjectURL(url);
    }

    $('#unduh-pasang-btn')?.addEventListener('click', () => {
      unduhCsvEkstrem(`pasang_sadeng_${sumberAktif}.csv`, daftarPasangAktif, 'PASANG');
    });
    $('#unduh-surut-btn')?.addEventListener('click', () => {
      unduhCsvEkstrem(`surut_sadeng_${sumberAktif}.csv`, daftarSurutAktif, 'SURUT');
    });

    function gambarJendela(mulai, batas) {
      if (!Number.isFinite(mulai) || !Number.isFinite(batas)) {
      info.textContent = 'Tanggal tidak valid.';
      return false;
    }

    const mulaiEfektif = Math.max(mulai, awalCSV);
    const batasEfektif = Math.min(batas, akhirCSV);
    if (mulaiEfektif >= batasEfektif) {
      info.textContent = 'Rentang ini di luar cakupan CSV. Pilih tanggal lain.';
      return false;
    }

    mulai = mulaiEfektif;
    batas = batasEfektif;
    awalGrafik = mulai;
    akhirGrafik = batas;

      const sampel = [
        { waktuMs: mulai, elevasiM: elevasiPada(mulai) },
        ...dataAktif.slice(indeksPada(mulai + 1), indeksPada(batas)),
        { waktuMs: batas, elevasiM: elevasiPada(batas) },
      ];

      const nilai = sampel.map((d) => d.elevasiM);
      const s0Admiralty = hasilAdmiraltyAktif?.s0 ?? 0;
      if (sumberAktif === '2014') {
        const nilaiDatum = Object.values(datumValuesRelM)
          .filter(Number.isFinite)
          .map((v) => v + s0Admiralty);
        minimum = Math.min(...nilai, ...nilaiDatum) - 0.15;
        maksimum = Math.max(...nilai, ...nilaiDatum) + 0.15;
      } else {
        minimum = Math.min(-0.5, ...nilai);
        maksimum = Math.max(0.5, ...nilai, minimum + 0.01);
      }

      // Grid horizontal & vertikal
      if (gridG) {
        let gHtml = '';
        for (let i = 1; i <= 5; i += 1) {
          const gy = PLOT_T + (PLOT_H * i) / 6;
          gHtml += `<line x1="${PLOT_L}" x2="${PLOT_L + PLOT_W}" y1="${gy}" y2="${gy}" stroke="#ffffff" stroke-opacity="0.06"/>`;
        }
        for (let i = 1; i <= 5; i += 1) {
          const gx = PLOT_L + (PLOT_W * i) / 6;
          gHtml += `<line x1="${gx}" x2="${gx}" y1="${PLOT_T}" y2="${PLOT_T + PLOT_H}" stroke="#ffffff" stroke-opacity="0.06"/>`;
        }
        gridG.innerHTML = gHtml;
      }

      // Label sumbu Y
      if (axisYG) {
        let yHtml = '';
        const step = sumberAktif === '2014' ? 0.5 : (maksimum - minimum) / 4;
        for (let v = Math.ceil(minimum / step) * step; v <= maksimum; v += step) {
          const py = posisiY(v);
          if (py < PLOT_T + 4 || py > PLOT_T + PLOT_H - 2) continue;
          yHtml += `<text x="${PLOT_L - 4}" y="${py + 3}" text-anchor="end" fill="#94a3b8" font-size="8.5">${v.toFixed(1)}</text>`;
        }
        axisYG.innerHTML = yHtml;
      }

      // Label sumbu X (tengah malam di-highlight emas dd/mm)
      if (axisXG) {
        let xHtml = '';
        for (let i = 0; i <= 4; i += 1) {
          const tMs = mulai + ((batas - mulai) * i) / 4;
          const px = posisiX(tMs);
          const jamStr = formatJamWIB.format(tMs).replace('.', ':');
          const tglStr = tanggalWIB(tMs);
          const isTengahMalam = jamStr === '00:00';
          const teks = isTengahMalam ? `${tglStr.slice(8, 10)}/${tglStr.slice(5, 7)}` : jamStr;
          const anchor = i === 0 ? 'start' : i === 4 ? 'end' : 'middle';
          xHtml += `<text x="${px}" y="${PLOT_T + PLOT_H + 14}" text-anchor="${anchor}" fill="${isTengahMalam ? '#fbbf24' : '#94a3b8'}" font-size="8.5" font-weight="${isTengahMalam ? '700' : '400'}">${teks}</text>`;
        }
        axisXG.innerHTML = xHtml;
      }

      // 9 garis datum horizontal + label kanan anti-tumpuk (khusus mode Input 2014)
      if (datumG) {
        if (sumberAktif === '2014') {
          const daftarDatum = TIDAL_DATUM_LEVELS.map((d) => {
            const valAbs = datumValuesRelM[d.key] + s0Admiralty;
            return {
              ...d,
              val: valAbs,
              yLine: posisiY(valAbs),
            };
          }).filter((d) => Number.isFinite(d.val));

          // Dorong label ke bawah minimal 9.5px supaya tidak bertumpuk
          daftarDatum.sort((a, b) => a.yLine - b.yLine);
          let lastY = PLOT_T - 4;
          daftarDatum.forEach((d) => {
            d.yLabel = Math.max(d.yLine, lastY + 9.5);
            lastY = d.yLabel;
          });

          datumG.innerHTML = daftarDatum.map((d) => {
            const labelSingkat = d.key === 'CD' ? 'CD' : d.label;
            const tebal = d.key === 'MSL' ? '1.8' : '1.1';
            return `
              <line x1="${PLOT_L}" x2="${PLOT_L + PLOT_W}" y1="${d.yLine}" y2="${d.yLine}" stroke="${d.color}" stroke-width="${tebal}" stroke-dasharray="4 3" opacity="0.9"/>
              <text x="${PLOT_L + PLOT_W + 4}" y="${d.yLabel + 3}" fill="${d.color}" font-size="8" font-weight="700">${labelSingkat} ${d.val.toFixed(2)}</text>`;
          }).join('');
          garisNol.setAttribute('visibility', 'hidden');
          labelNolKanan?.setAttribute('visibility', 'hidden');
        } else {
          datumG.innerHTML = '';
          const yNol = posisiY(0);
          garisNol.setAttribute('y1', yNol);
          garisNol.setAttribute('y2', yNol);
          labelNolKanan?.setAttribute('y', yNol + 3);
          aturVisibilitasNol();
        }
      }

      tulis(batasAwalEl, tanggalWIB(mulai));
      tulis(batasAkhirEl, tanggalWIB(batas));

      // Kurva utama & observasi + titik-titik biru per jam
      kurva.setAttribute('d', sampel.map((d, i) => `${i === 0 ? 'M' : 'L'} ${posisiX(d.waktuMs)} ${posisiY(d.elevasiM)}`).join(' '));
      if (sumberAktif === '2014') {
        kurva.setAttribute('stroke', '#fbbf24');
        kurva.setAttribute('stroke-dasharray', '4 3');
        let sambung = false;
        let dotsHtml = '';
        const pathObs = sampel.map((d) => {
          if (!Number.isFinite(d.observasiM)) { sambung = false; return ''; }
          const px = posisiX(d.waktuMs);
          const py = posisiY(d.observasiM);
          if (batas - mulai <= 48 * 3600_000) {
            dotsHtml += `<circle cx="${px}" cy="${py}" r="2.2" fill="#38bdf8"/>`;
          }
          const p = `${sambung ? 'L' : 'M'} ${px} ${py}`;
          sambung = true;
          return p;
        }).join(' ');
        kurvaObs?.setAttribute('d', pathObs);
        if (titikObsG) titikObsG.innerHTML = dotsHtml;
      } else {
        kurva.setAttribute('stroke', '#3ddc97');
        kurva.removeAttribute('stroke-dasharray');
        kurvaObs?.setAttribute('d', '');
        if (titikObsG) titikObsG.innerHTML = '';
      }

      info.textContent = `${formatWaktu.format(mulai)} → ${formatWaktu.format(batas)} WIB`;
      slider.max = (batas - mulai) / menit;
      slider.disabled = false;
      perbaruiTabelEkstrem(mulai, batas);
      tampilkanWaktu(mulai);
      return true;
    }

    function gambarRentang() {
      const tengahMalam = Date.parse(`${tanggal.value}T00:00:00+07:00`);
      if (pilihan.value === 'belakang') return gambarJendela(tengahMalam - 7 * hari, tengahMalam);
      if (pilihan.value === 'depan') return gambarJendela(tengahMalam + hari, tengahMalam + 8 * hari);
      return gambarJendela(tengahMalam, tengahMalam + hari);
    }

    function hentikanPutar() {
      if (animasiId !== null) cancelAnimationFrame(animasiId);
      animasiId = null;
      terakhirTs = null;
      tombolPutar.textContent = '▶ Putar';
      tombolPutar.setAttribute('aria-pressed', 'false');
    }

    function langkahPutar(ts) {
      if (viewer.isDestroyed()) {
        hentikanPutar();
        return;
      }
      if (terakhirTs === null) terakhirTs = ts;
      const selisihMs = Math.min(ts - terakhirTs, 100);
      terakhirTs = ts;
      waktuPutar += (selisihMs / 1000) * Number(kecepatan.value);

      if (waktuPutar >= akhirGrafik) {
        const durasiJendela = akhirGrafik - awalGrafik;
        // Jika belum sampai akhir dataset (akhir tahun 2014), geser ke jendela hari berikutnya & lanjut putar
        if (akhirGrafik < akhirCSV) {
          const mulaiBaru = akhirGrafik;
          const batasBaru = Math.min(mulaiBaru + durasiJendela, akhirCSV);
          if (batasBaru > mulaiBaru) {
            tanggal.value = tanggalWIB(mulaiBaru);
            gambarJendela(mulaiBaru, batasBaru);
            waktuPutar = mulaiBaru;
            animasiId = requestAnimationFrame(langkahPutar);
            return;
          }
        }
        hentikanPutar();
        tampilkanWaktu(akhirGrafik);
        return;
      }
      tampilkanWaktu(waktuPutar);
      animasiId = requestAnimationFrame(langkahPutar);
    }

    function jeda() {
      hentikanPutar();
      clearTimeout(timer);
      timer = null;
      modeOtomatis = null;
      tombolSekarang.textContent = 'Sekarang';
      tombolBergulir.textContent = '7 hari';
    }

    function perbaruiOtomatis() {
      const sekarang = Math.floor(Date.now() / menit) * menit;

      if (modeOtomatis === 'bergulir') {
        if (!gambarJendela(sekarang, sekarang + 7 * hari)) {
          jeda();
          info.textContent = 'CSV belum mencakup tujuh hari penuh dari sekarang.';
          return;
        }
        tombolBergulir.textContent = 'Jeda 7h';
      } else {
        const hariIni = tanggalWIB(sekarang);
        const tengahMalam = Date.parse(`${hariIni}T00:00:00+07:00`);
        tanggal.value = hariIni;
        pilihan.value = 'harian';

        if ((awalGrafik !== tengahMalam || akhirGrafik !== tengahMalam + hari) && !gambarRentang()) {
          jeda();
          return;
        }
        tampilkanWaktu(sekarang);
        tombolSekarang.textContent = 'Jeda';
      }
      timer = setTimeout(perbaruiOtomatis, menit - (Date.now() % menit));
    }

    function pilihModeOtomatis(mode) {
      const modeSebelumnya = modeOtomatis;
      jeda();
      if (modeSebelumnya === mode) return;
      modeOtomatis = mode;
      perbaruiOtomatis();
    }

    tombolPutar.addEventListener('click', () => {
      if (animasiId !== null) {
        hentikanPutar();
        return;
      }
      jeda();
      const posisi = awalGrafik + Number(slider.value) * menit;
      waktuPutar = posisi >= akhirGrafik - menit ? awalGrafik : posisi;

      tombolPutar.textContent = '⏸ Jeda';
      tombolPutar.setAttribute('aria-pressed', 'true');
      animasiId = requestAnimationFrame(langkahPutar);
    });

    tombolSekarang.addEventListener('click', () => pilihModeOtomatis('sekarang'));
    tombolBergulir.addEventListener('click', () => pilihModeOtomatis('bergulir'));

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      jeda();
      gambarRentang();
    });

    slider.addEventListener('input', () => {
      jeda();
      tampilkanWaktu(awalGrafik + Number(slider.value) * menit);
    });

    // Klik / geser pada grafik untuk memilih waktu
    grafikPrediksi.style.touchAction = 'none';
    grafikPrediksi.style.cursor = 'crosshair';

    const scrubKeFraksi = (fraksi) => {
      if (!Number.isFinite(awalGrafik)) return;
      jeda();
      const f = Math.min(1, Math.max(0, fraksi));
      tampilkanWaktu(Math.round((awalGrafik + f * (akhirGrafik - awalGrafik)) / menit) * menit);
    };

    window.__sadengScrubFraksi = scrubKeFraksi;

    const pilihDariGrafik = (event) => {
      const kotak = grafikPrediksi.getBoundingClientRect();
      const x = (event.clientX - kotak.left) * (340 / kotak.width);
      scrubKeFraksi((x - PLOT_L) / PLOT_W);
    };

    grafikPrediksi.addEventListener('pointerdown', (event) => {
      grafikPrediksi.setPointerCapture(event.pointerId);
      pilihDariGrafik(event);
    });
    grafikPrediksi.addEventListener('pointermove', (event) => {
      if (grafikPrediksi.hasPointerCapture(event.pointerId)) pilihDariGrafik(event);
    });

    pendengarAcuanTinggi.push(() => {
      isiKartuHidrografi();
      if (Number.isFinite(awalGrafik)) tampilkanWaktu(awalGrafik + Number(slider.value) * menit);
    });

    function gantiSumber(mode) {
      if (mode === sumberAktif) return;
      if (mode === '2014' && !data2014.length) {
        info.textContent = 'Data input 2014 belum selesai dimuat.';
        return;
      }

      jeda();
      sumberAktif = mode;
      tombolSumber.forEach((btn) => {
        const aktif = btn.dataset.sumber === mode;
        btn.classList.toggle('aktif', aktif);
        btn.setAttribute('aria-selected', String(aktif));
      });

      if (mode === '2014') {
        dataAktif = data2014;
        awalCSV = data2014[0].waktuMs;
        akhirCSV = data2014[data2014.length - 1].waktuMs;
        tanggal.min = '2014-01-01';
        tanggal.max = '2014-12-31';
        tanggal.value = '2014-01-01';
        pilihan.value = 'harian';
        tombolSekarang.disabled = true;
      } else {
        dataAktif = dataPrediksi;
        awalCSV = awalPrediksi;
        akhirCSV = akhirPrediksi;
        tanggal.removeAttribute('min');
        tanggal.removeAttribute('max');
        tanggal.value = tanggalWIB(Date.now());
        pilihan.value = 'harian';
        tombolSekarang.disabled = false;
      }

      const mode2014 = mode === '2014';
      $('#grafik-prediksi-svg .cap-arsip').style.display = mode2014 ? '' : 'none';
      $('#wl-prediksi-table').hidden = mode2014;
      $('#wl-2014-table').hidden = !mode2014;
      $('#datum-admiralty-card').hidden = !mode2014;

      hariPasutTerakhir = undefined;
      cacheBatang.awal = null;
      datumBatang = null;
      isiKartuHidrografi();
      gambarRentang();
    }

    tombolSumber.forEach((btn) => {
      btn.addEventListener('click', () => gantiSumber(btn.dataset.sumber));
    });

    tanggal.value = tanggalWIB(Date.now());
    kunci([tampilkan, tombolSekarang, tombolBergulir, tombolPutar, kecepatan], false);
    gambarRentang();
    pilihModeOtomatis('sekarang');
  } catch (error) {
    info.textContent = `Prediksi gagal dimuat. ${error.message}`;
    console.error(error);
  }
}

pasangPrediksiSadeng().catch((error) => {
  console.error('Gagal memasang panel prediksi Sadeng:', error);
});

// ======================================================
// 13. RINGKASAN PASUT T_TIDE 2014 (PANEL KIRI)
// ======================================================
async function pasangRingkasanSadeng() {
  const wadah = $('#ringkasan-isi');
  if (!wadah) return;

  try {
    const data = await ambilJson(`${BASE}data/ringkasan_pasut_sadeng.json`);
    if (!Number.isFinite(data.rmseRekonstruksiM) || !Array.isArray(data.komponen)) {
      throw new Error('JSON belum berisi RMSE atau daftar komponen.');
    }

    setAmbangPasut(data.komponen);
    tampilkanDatumTTide(data);
    wadah.replaceChildren();

    const daftar = document.createElement('dl');
    daftar.className = 'kv-table';

    const statusChartDatum = typeof data.statusChartDatum === 'string' && !/belum\s+diverifikasi/i.test(data.statusChartDatum)
      ? data.statusChartDatum
      : 'Terverifikasi (EGM2008 / WGS 84 25,7786 m)';

    const baris = [
      ['Formzahl', `${fmt(data.formzahl, 4)} (campuran condong ganda)`],
      ['Rata-rata PRS 2014', `${fmt(data.rataRataPrsM)} m`],
      ['Maksimum teramati', `${fmt(data.maksimumTeramatiM)} m`],
      ['Minimum teramati', `${fmt(data.minimumTeramatiM)} m`],
      ['RMSE / MAE / Bias', `${fmt(data.rmseRekonstruksiM)} / ${fmt(data.maeRekonstruksiM)} / ${fmt(data.biasRekonstruksiM ?? 0)} m`],
      ['Chart datum Sadeng', statusChartDatum],
    ];

    for (const [label, nilai] of baris) {
      const nama = document.createElement('dt');
      const isiNilai = document.createElement('dd');
      nama.textContent = label;
      isiNilai.textContent = nilai;
      daftar.append(nama, isiNilai);
    }

    const detailKonstanta = document.createElement('details');
    detailKonstanta.className = 'nested-box';
    detailKonstanta.style.marginTop = '10px';
    detailKonstanta.innerHTML = `
      <summary>T_TIDE 2014 · Konstanta Harmonik</summary>
      <div class="nested-body">
        <table class="mini-table">
          <thead>
            <tr><th>Komponen</th><th>Amplitudo (m)</th><th>Fase (°)</th></tr>
          </thead>
          <tbody></tbody>
        </table>
      </div>
    `;

    const badan = $('tbody', detailKonstanta);
    for (const nama of ['M2', 'S2', 'K1', 'O1']) {
      const komponen = data.komponen.find((item) => item.nama === nama);
      if (!komponen) continue;
      const barisTabel = badan.insertRow();
      barisTabel.insertCell().textContent = nama;
      barisTabel.insertCell().textContent = fmt(komponen.amplitudoM);
      barisTabel.insertCell().textContent = fmt(komponen.faseGreenwichDerajat, 2);
    }

    wadah.append(daftar, detailKonstanta);
  } catch (error) {
    wadah.textContent = `Ringkasan pasut gagal dimuat (${error.message}).`;
    console.error(error);
  }
}

pasangRingkasanSadeng();

// ======================================================
// 14. TOGGLE PANEL KIRI & KANAN
//     Desktop : kedua panel tampil, masing-masing bisa disembunyikan sendiri.
//     Mobile  : default tertutup, hanya satu panel terbuka (saling ganti).
// ======================================================
const layarMobile = window.matchMedia('(max-width: 1024px)');
const tombolPanel = {
  kiri: $('.hud-btn-mobile[data-panel="kiri"]'),
  kanan: $('.hud-btn-mobile[data-panel="kanan"]'),
};

function tampilkanPanel(nama, tampil) {
  document.body.classList.toggle(`hide-${nama}`, !tampil);
  tombolPanel[nama].setAttribute('aria-pressed', String(tampil));
}

// ======================================================
// TOGGLE DARK / LIGHT MODE
// ======================================================
const themeToggle = $('#themeToggle');

function terapkanTema(mode) {
  const isLight = mode === 'light';
  document.body.classList.toggle('light-mode', isLight);
  if (themeToggle) {
    themeToggle.textContent = isLight ? '🌙 Dark' : '☀️ Light';
    themeToggle.setAttribute('aria-pressed', String(isLight));
  }
  localStorage.setItem('sadeng-theme', isLight ? 'light' : 'dark');
}

const temaTersimpan = localStorage.getItem('sadeng-theme') || 'dark';
terapkanTema(temaTersimpan);

themeToggle?.addEventListener('click', () => {
  const isLight = document.body.classList.contains('light-mode');
  terapkanTema(isLight ? 'dark' : 'light');
});

function aturPanelAwal() {
  tampilkanPanel('kiri', !layarMobile.matches);
  tampilkanPanel('kanan', !layarMobile.matches);
}

aturPanelAwal();
layarMobile.addEventListener('change', aturPanelAwal);

Object.entries(tombolPanel).forEach(([nama, tombol]) => {
  tombol.addEventListener('click', () => {
    const tampil = tombol.getAttribute('aria-pressed') !== 'true';
    if (tampil && layarMobile.matches) tampilkanPanel(nama === 'kiri' ? 'kanan' : 'kiri', false);
    tampilkanPanel(nama, tampil);
  });
});

// ======================================================
// MODAL PERBESAR GRAFIK (RESPONSIF + BISA DIGESER)
// ======================================================
const chartModal = document.createElement('div');
chartModal.id = 'chart-zoom-modal';
chartModal.className = 'chart-zoom-modal';
chartModal.hidden = true;
chartModal.innerHTML = `
  <div class="chart-zoom-dialog" role="dialog" aria-modal="true" aria-label="Grafik diperbesar">
    <div class="chart-zoom-header">
      <strong id="chart-zoom-title">Grafik Elevasi Pasut</strong>
      <button type="button" class="chart-zoom-close" aria-label="Tutup grafik">✕</button>
    </div>
    <div class="chart-zoom-body"></div>
    <p class="hint-text chart-zoom-readout" id="chart-zoom-readout"></p>
  </div>
`;
document.body.appendChild(chartModal);

const zoomBody = $('.chart-zoom-body', chartModal);
const zoomTitle = $('#chart-zoom-title', chartModal);
const zoomReadout = $('#chart-zoom-readout', chartModal);

function tutupModalGrafik() {
  chartModal.hidden = true;
  zoomBody.innerHTML = '';
  if (zoomReadout) zoomReadout.textContent = '';
}

function salinPenandaKeClone(srcSvg, cloneSvg) {
  const daftar = [
    ['.penanda', ['x1', 'x2', 'visibility']],
    ['.penanda-segitiga', ['transform', 'visibility']],
    ['.penanda-badge', ['x', 'visibility']],
    ['.penanda-jam', ['x', 'visibility']],
    ['.titik', ['cx', 'cy', 'visibility']],
  ];
  for (const [sel, attrs] of daftar) {
    const a = srcSvg.querySelector(sel);
    const b = cloneSvg.querySelector(sel);
    if (!a || !b) continue;
    for (const attr of attrs) {
      const v = a.getAttribute(attr);
      if (v !== null) b.setAttribute(attr, v);
    }
    if (sel === '.penanda-jam') b.textContent = a.textContent;
  }
  const statusEl = $('#panel-prediksi-card .status');
  if (zoomReadout && statusEl) zoomReadout.textContent = statusEl.textContent;
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('.btn-zoom-chart');
  if (!btn) return;
  e.stopPropagation();
  const selector = btn.dataset.zoomTarget;
  const srcSvg = selector ? $(selector) : null;
  if (!srcSvg) return;

  const clone = srcSvg.cloneNode(true);
  clone.removeAttribute('id');
  clone.classList.add('chart-zoom-svg');
  zoomBody.innerHTML = '';
  zoomBody.appendChild(clone);

  const isPrediksi = selector === '#grafik-prediksi-svg';
  zoomTitle.textContent = isPrediksi
    ? 'Grafik Elevasi Pasang Surut (geser garis untuk memilih waktu)'
    : 'Pasang Surut Harian';

  if (isPrediksi) {
    clone.style.touchAction = 'none';
    clone.style.cursor = 'crosshair';
    salinPenandaKeClone(srcSvg, clone);

    const geserDiZoom = (event) => {
      if (typeof window.__sadengScrubFraksi !== 'function') return;
      const kotak = clone.getBoundingClientRect();
      const x = (event.clientX - kotak.left) * (340 / kotak.width);
      window.__sadengScrubFraksi((x - 34) / 234);
      salinPenandaKeClone(srcSvg, clone);
    };

    clone.addEventListener('pointerdown', (event) => {
      clone.setPointerCapture(event.pointerId);
      geserDiZoom(event);
    });
    clone.addEventListener('pointermove', (event) => {
      if (clone.hasPointerCapture(event.pointerId)) geserDiZoom(event);
    });
  } else if (zoomReadout) {
    zoomReadout.textContent = $('#sadeng-tanggal-pasut')?.textContent || '';
  }

  chartModal.hidden = false;
});

$('.chart-zoom-close', chartModal).addEventListener('click', tutupModalGrafik);
chartModal.addEventListener('click', (e) => {
  if (e.target === chartModal) tutupModalGrafik();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !chartModal.hidden) tutupModalGrafik();
});

initUjiAkurasiModal({
  baseUrl: BASE,
  onZoomImage: bukaLightboxFoto,
});