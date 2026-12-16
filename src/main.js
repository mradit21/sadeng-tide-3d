import './style.css';
import 'cesium/Build/Cesium/Widgets/widgets.css';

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
  HeadingPitchRange,
  PostProcessStage,
  CustomDataSource,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  defined,
  NearFarScalar,
} from 'cesium';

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
const TIDE_ZERO_DEFAULT_M = 25.18;
let tideZeroEllipsoidM = TIDE_ZERO_DEFAULT_M;
const pendengarAcuanTinggi = [];

function tinggiAirElipsoidM(prediksiRelM) {
  return tideZeroEllipsoidM + prediksiRelM;
}

const TERRAIN_OPTIONS = {
  biasa: { id: 6110338, label: 'DEMNAS' },
  breakline: { id: 6261240, label: 'DEMNAS Breakline' },
};
const DEFAULT_TERRAIN_KEY = 'biasa';
const ORTHOPHOTO_ASSET_ID = 6110740;

const BUILDINGS_URL = `${import.meta.env.BASE_URL}data/sadeng_bangunan_overture.geojson`;
const BUILDING_FALLBACK_HEIGHT_M = 3;
const CONTOURS_URL = `${import.meta.env.BASE_URL}data/sadeng_kontur.geojson`;
const ROADS_URL = `${import.meta.env.BASE_URL}data/sadeng_jalan_lebar.geojson`;
const SURVEY_OBJECTS_URL = `${import.meta.env.BASE_URL}data/sadeng_objek_survei.geojson`;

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

const datumValuesRelM = Object.fromEntries(
  TIDAL_DATUM_LEVELS.map(d => [d.key, d.defaultRel]),
);

function tanpaTitikPenutup(cincin) {
  const awal = cincin[0];
  const akhir = cincin[cincin.length - 1];
  const tertutup = awal[0] === akhir[0] && awal[1] === akhir[1];
  return tertutup ? cincin.slice(0, -1) : cincin;
}

Ion.defaultAccessToken = import.meta.env.VITE_CESIUM_ION_TOKEN;

const longitude = 110.7979833;
const latitude = -8.1901944;

// ======================================================
// 2. STRUKTUR UI 2 PANEL + HUD TENGAH + MODAL & LIGHTBOX
// ======================================================
const rootApp = document.querySelector('#app') || document.body;
rootApp.innerHTML = `
  <div id="cesiumContainer"></div>

  <div class="sadeng-hud-atas">
    <button type="button" class="hud-btn-mobile" data-panel="kiri" aria-pressed="true">☰ Panel Kiri</button>
    <div class="sadeng-hud-pill" id="sadeng-fps-pill">
      <strong id="sadeng-fps">-- FPS</strong>
      <span id="sadeng-ms">-- ms</span>
      <em id="sadeng-perf-status">MEMUAT</em>
    </div>
    <button type="button" class="hud-btn-mobile" data-panel="kanan" aria-pressed="true">📊 Panel Kanan</button>
  </div>

  <div class="sadeng-hud-bawah" id="sadeng-cam-pill">
    <span>Mode <strong>Orbit</strong></span>
    <span>Arah <strong id="hud-heading">0°</strong></span>
    <span>Pitch <strong id="hud-pitch">-55°</strong></span>
    <span>Tinggi <strong id="hud-height">1800.0 m</strong></span>
    <span>Muka air <strong id="hud-water">25.18 m</strong></span>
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
        <li>Acuan tinggi sementara (EGM2008) · tide record: 8.760 jam (T_TIDE 2014)</li>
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
        <input type="number" id="tinggiNolAir" class="dark-input" min="0" max="100" step="0.01">
        <button type="button" id="tinggiNolAirReset" class="btn-grad">Kembalikan ke acuan awal</button>
      </div>
      <p class="hint-text" id="tinggiNolAirStatus" role="status"></p>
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

    <section class="card card-accent-pink">
      <div class="sub-label">GRAFIK PASUT HISTORIS 2014 (UTC)</div>
      <form id="filter-pasut" class="hist-form">
        <div class="hist-dates">
          <label>Mulai
            <input id="pasut-mulai" class="dark-input" type="date" value="2014-01-01" min="2014-01-01" max="2014-12-31" required>
          </label>
          <label>Sampai
            <input id="pasut-sampai" class="dark-input" type="date" value="2014-01-07" min="2014-01-01" max="2014-12-31" required>
          </label>
          <button type="submit" class="btn-teal" disabled>Tampilkan</button>
        </div>
      </form>
      <div class="plot-box">
        <svg id="grafik-pasut" viewBox="0 0 340 140" width="100%" role="img" aria-label="Grafik elevasi pasut Sadeng 2014"></svg>
      </div>
      <div class="chart-legend-inline">
        <span><i class="line-swatch" style="background:#38bdf8"></i>Observasi PRS</span>
        <span><i class="line-swatch" style="background:#fbbf24"></i>T_TIDE 2014</span>
        <label class="chk-inline"><input type="checkbox" id="centangRataPrs" checked> Rata-rata PRS</label>
      </div>
      <p class="hint-text" id="status-pasut">Memuat data pasut 2014…</p>
    </section>

    <section class="card card-accent-cyan" id="admiralty-card">
      <div class="sub-label">ANALISIS ADMIRALTY (29 PIANTAN)</div>
      <p class="field-caption">Pilih tanggal awal 29 hari (696 jam observasi PRS 2014):</p>
      <div class="inline-control" style="margin-bottom:8px;">
        <input type="date" id="admiraltyStart" class="dark-input" value="2014-01-01" min="2014-01-01" max="2014-12-02">
        <button type="button" id="admiraltyRunBtn" class="btn-grad" disabled>Hitung</button>
      </div>
      <p class="hint-text" id="admiraltyStatus" style="margin-bottom:8px;">Menunggu data PRS 2014…</p>
      <div id="admiraltyResult"></div>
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
          <p><strong>Data pasut:</strong> Sensor tekanan PRS stasiun Sadeng (IOC <code>sade</code>) tahun 2014 interval 1 jam (UTC).</p>
          <p><strong>Admiralty & T_TIDE:</strong> Konstanta harmonik M2, S2, N2, K1, O1, P1, M4, MS4 dihitung otomatis menggunakan analisis 29 piantan Admiralty serta dibandingkan dengan T_TIDE 2014.</p>
          <p><strong>Kontur Komponen Pasut:</strong> Garis elevasi datum vertikal (HAT hingga Chart Datum) diekstraksi secara real-time di atas DEMNAS Sadeng menggunakan algoritma <em>Marching Squares</em>.</p>
          <p><strong>Bangunan & Jalan:</strong> © Overture Maps Foundation & pengukuran lapangan (biru muda = tinggi terukur).</p>
        </div>
      </details>
    </section>
  </aside>

  <!-- ================= PANEL KANAN ================= -->
  <aside class="sadeng-panel-kanan" aria-label="Panel Prediksi dan Meteorologi Sadeng">
    <section class="card card-accent-pink" id="panel-prediksi-card">
      <div class="sub-label">TIMELINE & PREDIKSI PASUT SADENG</div>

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

      <div class="plot-box" style="margin-top:10px;">
        <svg id="grafik-prediksi-svg" viewBox="0 0 340 165" width="100%" role="img" aria-label="Grafik prediksi elevasi relatif Sadeng">
          <g class="grid-lines"></g>
          <path d="M36 16 V136 H286" fill="none" stroke="#475569"/>
          <line class="garis-nol-prediksi" x1="36" x2="286" stroke="#34d399" stroke-dasharray="4 3" visibility="hidden"/>
          <text class="label-nol-kanan" x="290" y="76" fill="#34d399" font-size="9" font-weight="700">MSL 0.00</text>
          <text class="atas" x="32" y="20" text-anchor="end" fill="#94a3b8" font-size="9"></text>
          <text class="tengah-y" x="32" y="78" text-anchor="end" fill="#94a3b8" font-size="9"></text>
          <text class="bawah" x="32" y="136" text-anchor="end" fill="#94a3b8" font-size="9"></text>
          <text class="awal" x="36" y="152" fill="#fbbf24" font-size="9" font-weight="600"></text>
          <text class="akhir" x="286" y="152" text-anchor="end" fill="#fbbf24" font-size="9" font-weight="600"></text>
          <path class="kurva" fill="none" stroke="#3ddc97" stroke-width="2"/>
          <line class="penanda" y1="16" y2="136" stroke="#ffffff" stroke-width="1.5" stroke-dasharray="3 2" visibility="hidden"/>
          <circle class="titik" r="4.5" fill="#ff4d6d" stroke="#ffffff" stroke-width="1.5" visibility="hidden"/>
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
      <dl class="kv-table">
        <dt>Waktu aktif (WIB)</dt><dd id="wl-time">—</dd>
        <dt>Prediksi relatif MSL</dt><dd id="wl-rel">—</dd>
        <dt>Elevasi elipsoid WGS84</dt><dd id="wl-ellipsoid">—</dd>
      </dl>

      <div class="sadeng-pil" role="status" aria-live="polite" style="margin-top:10px;">
        <span data-lv="0">NORMAL</span>
        <span data-lv="1">PASANG TINGGI</span>
        <span data-lv="2">PASANG EKSTREM</span>
      </div>
      <p id="sadeng-status-teks" class="sadeng-status-prs" data-lv="0">Menunggu waktu simulasi…</p>
      <p class="hint-text" id="sadeng-status-ambang">Menunggu konstanta T_TIDE…</p>
    </section>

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

    <section class="card card-accent-purple">
      <div class="sub-label">HIDROGRAFI · PREDIKSI</div>
      <dl class="kv-table">
        <dt>MSL (nol prediksi)</dt><dd id="sadeng-hidro-msl">—</dd>
        <dt>Chart Datum Sadeng</dt><dd>Belum terverifikasi</dd>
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
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  timeZone: 'Asia/Jakarta',
});
const formatTanggalHeader = new Intl.DateTimeFormat('id-ID', {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  timeZone: 'Asia/Jakarta',
});

function perbaruiJamHeader() {
  const sekarang = new Date();
  const jam = document.querySelector('#sadeng-jam');
  const tanggal = document.querySelector('#sadeng-tanggal');
  if (jam) jam.textContent = formatJamHeader.format(sekarang);
  if (tanggal) tanggal.textContent = `${formatTanggalHeader.format(sekarang)} WIB`;
}
perbaruiJamHeader();
setInterval(perbaruiJamHeader, 1000);

// ======================================================
// 3. MEMBUAT VIEWER CESIUM
// ======================================================
const viewer = new Viewer('cesiumContainer', {
  baseLayer: new ImageryLayer(
    new OpenStreetMapImageryProvider({
      url: 'https://tile.openstreetmap.org/',
    }),
  ),
  baseLayerPicker: false,
  geocoder: false,
  animation: false,
  timeline: false,
  sceneModePicker: false,
  navigationHelpButton: false,
  homeButton: false,
  infoBox: false,
  selectionIndicator: false,
});

// ======================================================
// HUD ATAS (FPS) & HUD BAWAH (KAMERA)
// ======================================================
let frameCount = 0;
let lastFpsTime = performance.now();

viewer.scene.postRender.addEventListener(() => {
  frameCount += 1;
  const now = performance.now();
  if (now - lastFpsTime >= 500) {
    const fps = Math.round((frameCount * 1000) / (now - lastFpsTime));
    const ms = (1000 / Math.max(1, fps)).toFixed(1);
    const fpsEl = document.querySelector('#sadeng-fps');
    const msEl = document.querySelector('#sadeng-ms');
    const statEl = document.querySelector('#sadeng-perf-status');
    if (fpsEl) fpsEl.textContent = `${fps} FPS`;
    if (msEl) msEl.textContent = `${ms} ms`;
    if (statEl) {
      statEl.textContent = fps >= 45 ? 'LANCAR' : fps >= 25 ? 'SEDANG' : 'BERAT';
      statEl.style.color = fps >= 45 ? '#3ddc97' : fps >= 25 ? '#fbbf24' : '#ff4d6d';
    }
    frameCount = 0;
    lastFpsTime = now;
  }

  const cam = viewer.camera;
  const hEl = document.querySelector('#hud-heading');
  const pEl = document.querySelector('#hud-pitch');
  const altEl = document.querySelector('#hud-height');
  if (hEl) hEl.textContent = `${Math.round(CesiumMath.toDegrees(cam.heading))}°`;
  if (pEl) pEl.textContent = `${Math.round(CesiumMath.toDegrees(cam.pitch))}°`;
  if (altEl && cam.positionCartographic) {
    altEl.textContent = `${cam.positionCartographic.height.toFixed(1)} m`;
  }
});

// ======================================================
// 4. PILIHAN BASEMAP (RADIO)
// ======================================================
const basemapRadios = document.querySelectorAll('input[name="basemapRadio"]');
const basemapStatus = document.querySelector('#basemapStatus');

let activeBasemap = viewer.imageryLayers.get(0);
let activeBasemapName = 'osm';

basemapRadios.forEach((radio) => {
  radio.addEventListener('change', async () => {
    if (!radio.checked) return;
    const selected = radio.value;

    basemapRadios.forEach(r => { r.disabled = true; });
    basemapStatus.textContent = 'Memuat peta dasar…';

    try {
      let provider;
      if (selected === 'esri') {
        provider = await ArcGisMapServerImageryProvider.fromUrl(
          'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer',
        );
      } else {
        provider = new OpenStreetMapImageryProvider({
          url: 'https://tile.openstreetmap.org/',
        });
      }

      if (viewer.isDestroyed()) return;

      const newBasemap = viewer.imageryLayers.addImageryProvider(provider, 0);
      viewer.imageryLayers.remove(activeBasemap, true);

      activeBasemap = newBasemap;
      activeBasemapName = selected;
      basemapStatus.textContent = '';
    } catch (error) {
      if (viewer.isDestroyed()) return;
      document.querySelector(`input[name="basemapRadio"][value="${activeBasemapName}"]`).checked = true;
      basemapStatus.textContent = 'Gagal memuat basemap. Peta sebelumnya dipertahankan.';
      console.error('Gagal mengganti basemap:', error);
    } finally {
      if (!viewer.isDestroyed()) {
        basemapRadios.forEach(r => { r.disabled = false; });
      }
    }
  });
});

// ======================================================
// 5. PENANDA STASIUN & BIDANG AIR
// ======================================================
viewer.entities.add({
  name: 'Lokasi Stasiun Pasut Sadeng',
  position: Cartesian3.fromDegrees(longitude, latitude),
  point: {
    pixelSize: 12,
    color: Color.YELLOW,
    outlineColor: Color.BLACK,
    outlineWidth: 2,
  },
});
viewer.scene.globe.depthTestAgainstTerrain = true;

let tinggiAirTampilM = tinggiAirElipsoidM(0);
let alphaAirTampil = 0.40;

const permukaanAirSadeng = viewer.entities.add({
  name: 'Simulasi pasut Sadeng · acuan tinggi sementara',
  show: true,
  polygon: {
    hierarchy: Cartesian3.fromDegreesArray([
      110.76813440, -8.20749137,
      110.82465055, -8.20751993,
      110.82467490, -8.15181217,
      110.76816659, -8.15178380,
    ]),
    height: new CallbackProperty(() => tinggiAirTampilM, false),
    material: new Color(0.0, 0.75, 1.0, 0.40),
  },
});

const waterToggle = document.querySelector('#waterToggle');
const waterOpacity = document.querySelector('#waterOpacity');
const waterVal = document.querySelector('#waterVal');

waterToggle?.addEventListener('change', () => {
  permukaanAirSadeng.show = waterToggle.checked;
  viewer.scene.requestRender();
});

waterOpacity?.addEventListener('input', () => {
  alphaAirTampil = Number(waterOpacity.value);
  if (waterVal) waterVal.textContent = alphaAirTampil.toFixed(2);
  permukaanAirSadeng.polygon.material = Color.DEEPSKYBLUE.withAlpha(alphaAirTampil);
  viewer.scene.requestRender();
});

// ======================================================
// 5b. KONTUR KOMPONEN PASUT (TIDAL DATUM ISOLINES)
// ======================================================
const datumTreeList = document.querySelector('#datumTreeList');
const datumAllToggle = document.querySelector('#datumAllToggle');
const datumContourStatus = document.querySelector('#datumContourStatus');

const formatDatumVal = v => `${v >= 0 ? '+' : ''}${v.toFixed(2)} m`;

if (datumTreeList) {
  datumTreeList.innerHTML = TIDAL_DATUM_LEVELS.map(d => `
    <div class="datum-item">
      <label class="chk-label">
        <input type="checkbox" class="datum-chk" data-key="${d.key}">
        <span class="datum-swatch" style="background:${d.color};"></span>
        <span>${d.label}</span>
      </label>
      <span class="datum-val" id="datum-val-${d.key}">${formatDatumVal(datumValuesRelM[d.key])}</span>
    </div>
  `).join('');
}

const datumPolylines = viewer.scene.primitives.add(new PolylineCollection());
let demGridCache = null;

async function bangunGridDEMNAS(terrain) {
  if (!terrain) return null;
  const lonMin = 110.785;
  const lonMax = 110.812;
  const latMin = -8.202;
  const latMax = -8.176;
  const cols = 65;
  const rows = 65;

  const titik = [];
  for (let r = 0; r < rows; r += 1) {
    const lat = latMin + (r / (rows - 1)) * (latMax - latMin);
    for (let c = 0; c < cols; c += 1) {
      const lon = lonMin + (c / (cols - 1)) * (lonMax - lonMin);
      titik.push(Cartographic.fromDegrees(lon, lat));
    }
  }

  await sampleTerrainMostDetailed(terrain, titik);
  if (viewer.isDestroyed()) return null;

  const heights = new Float64Array(titik.length);
  for (let i = 0; i < titik.length; i += 1) {
    heights[i] = Number.isFinite(titik[i].height) ? titik[i].height : -999;
  }

  demGridCache = { cols, rows, lonMin, lonMax, latMin, latMax, heights };
  return demGridCache;
}

function ekstrakSegmenKontur(grid, targetEllipsoidM) {
  const { cols, rows, lonMin, lonMax, latMin, latMax, heights } = grid;
  const dLon = (lonMax - lonMin) / (cols - 1);
  const dLat = (latMax - latMin) / (rows - 1);
  const segmen = [];

  const interp = (v1, v2, p1, p2) => {
    const denom = v2 - v1;
    if (Math.abs(denom) < 1e-7) return (p1 + p2) * 0.5;
    const t = Math.min(1, Math.max(0, (targetEllipsoidM - v1) / denom));
    return p1 + t * (p2 - p1);
  };

  for (let r = 0; r < rows - 1; r += 1) {
    const y0 = latMin + r * dLat;
    const y1 = y0 + dLat;
    for (let c = 0; c < cols - 1; c += 1) {
      const x0 = lonMin + c * dLon;
      const x1 = x0 + dLon;

      const idx00 = r * cols + c;
      const z00 = heights[idx00];
      const z10 = heights[idx00 + 1];
      const z11 = heights[idx00 + cols + 1];
      const z01 = heights[idx00 + cols];

      if (z00 < -500 || z10 < -500 || z11 < -500 || z01 < -500) continue;

      let mask = 0;
      if (z00 >= targetEllipsoidM) mask |= 1;
      if (z10 >= targetEllipsoidM) mask |= 2;
      if (z11 >= targetEllipsoidM) mask |= 4;
      if (z01 >= targetEllipsoidM) mask |= 8;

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

function perbaruiLabelNilaiDatum() {
  for (const d of TIDAL_DATUM_LEVELS) {
    const el = document.querySelector(`#datum-val-${d.key}`);
    if (el) el.textContent = formatDatumVal(datumValuesRelM[d.key]);
  }
}

function renderKonturKomponenPasut() {
  if (viewer.isDestroyed()) return;
  datumPolylines.removeAll();

  const aktifKeys = [...document.querySelectorAll('.datum-chk:checked')].map(el => el.dataset.key);
  if (aktifKeys.length === 0) {
    if (datumContourStatus && demGridCache) {
      datumContourStatus.textContent = 'Centang komponen pasut untuk menampilkan garis batas di DEMNAS.';
    }
    viewer.scene.requestRender();
    return;
  }

  if (!demGridCache) {
    if (datumContourStatus) datumContourStatus.textContent = 'Menunggu grid DEMNAS selesai dimuat…';
    return;
  }

  let totalSegmen = 0;
  for (const key of aktifKeys) {
    const def = TIDAL_DATUM_LEVELS.find(d => d.key === key);
    if (!def) continue;
    const relM = datumValuesRelM[key];
    const ellM = tinggiAirElipsoidM(relM);
    const segmen = ekstrakSegmenKontur(demGridCache, ellM);
    totalSegmen += segmen.length;

    const warnaCesium = Color.fromCssColorString(def.color);

    for (const [[lonA, latA], [lonB, latB]] of segmen) {
      datumPolylines.add({
        positions: Cartesian3.fromDegreesArrayHeights([
          lonA, latA, ellM + 0.15,
          lonB, latB, ellM + 0.15,
        ]),
        width: 2.5,
        material: Material.fromType('Color', { color: warnaCesium }),
      });
    }
  }

  if (datumContourStatus) {
    datumContourStatus.textContent =
      `${aktifKeys.length} komponen datum aktif (${totalSegmen} segmen isoline di DEMNAS).`;
  }
  viewer.scene.requestRender();
}

datumAllToggle?.addEventListener('change', () => {
  const checked = datumAllToggle.checked;
  document.querySelectorAll('.datum-chk').forEach((chk) => {
    chk.checked = checked;
  });
  renderKonturKomponenPasut();
});

datumTreeList?.addEventListener('change', (e) => {
  if (!e.target.classList.contains('datum-chk')) return;
  const semua = [...document.querySelectorAll('.datum-chk')];
  if (datumAllToggle) {
    datumAllToggle.checked = semua.every(c => c.checked);
    datumAllToggle.indeterminate = !datumAllToggle.checked && semua.some(c => c.checked);
  }
  renderKonturKomponenPasut();
});

pendengarAcuanTinggi.push(() => {
  renderKonturKomponenPasut();
});

// ======================================================
// 6. POSISI KAMERA AWAL & PRESET
// ======================================================
viewer.camera.setView({
  destination: Cartesian3.fromDegrees(longitude, latitude - 0.012, 1800),
  orientation: {
    heading: CesiumMath.toRadians(0),
    pitch: CesiumMath.toRadians(-55),
    roll: 0,
  },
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
  const pusat = Cartesian3.fromDegrees(longitude, latitude, tideZeroEllipsoidM);
  viewer.camera.flyToBoundingSphere(new BoundingSphere(pusat, 1), {
    offset: new HeadingPitchRange(
      CesiumMath.toRadians(preset.heading),
      CesiumMath.toRadians(preset.pitch),
      preset.range,
    ),
    duration: 1.5,
  });
}

document.querySelectorAll('[data-kamera]').forEach((tombol) => {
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
  const mode = document.querySelector('#hujanMode')?.value ?? 'otomatis';
  const manual = mode !== 'otomatis';
  intensitasHujan = manual ? HUJAN_MANUAL[mode] : intensitasOtomatis;

  const awan = mode === 'mati' ? 0 : manual ? 0.6 : cuacaHujan.awan / 100;
  terangScene = mode === 'mati' ? 1 : 1 - 0.25 * awan - 0.15 * intensitasHujan;
  tahapCuaca.enabled = terangScene < 0.99 || intensitasHujan > 0;

  const status = document.querySelector('#hujanStatus');
  if (status) {
    status.textContent = !manual
      ? (intensitasHujan > 0
        ? `Hujan aktif (${Math.round(intensitasHujan * 100)}%) · ${keteranganCuaca}`
        : `Tidak hujan menurut data model · ${keteranganCuaca || 'menunggu data cuaca'}`)
      : `Mode simulasi: ${mode} (bukan data nyata).`;
  }
  viewer.scene.requestRender();
}

window.addEventListener('sadeng:cuaca', (event) => {
  const d = event.detail;
  intensitasOtomatis = hitungIntensitasHujan(d);
  cuacaHujan = {
    awan: d.awanPersen ?? 0,
    anginMs: d.anginMs ?? 0,
    arahDeg: d.arahAnginDeg ?? 0,
  };
  keteranganCuaca = `curah ${d.hujanMm} mm, kode ${d.kodeCuaca}`;
  terapkanHujan();
});

document.querySelector('#hujanMode')?.addEventListener('change', terapkanHujan);
terapkanHujan();

// ======================================================
// 7. MEMUAT TERRAIN DEMNAS (RADIO)
// ======================================================
const terrainCache = new Map();
let activeTerrainKey = DEFAULT_TERRAIN_KEY;

async function loadTerrain(key = DEFAULT_TERRAIN_KEY) {
  const status = document.querySelector('#terrainStatus');
  const radios = document.querySelectorAll('input[name="terrainRadio"]');
  const pilihan = TERRAIN_OPTIONS[key];
  if (!pilihan) return;

  radios.forEach(r => { r.disabled = true; });
  status.textContent = `Memuat terrain ${pilihan.label}…`;

  try {
    let terrain = terrainCache.get(key);
    if (!terrain) {
      terrain = await CesiumTerrainProvider.fromIonAssetId(pilihan.id);
      terrainCache.set(key, terrain);
    }
    if (viewer.isDestroyed()) return;

    viewer.terrainProvider = terrain;
    activeTerrainKey = key;
    status.textContent = `Terrain ${pilihan.label} aktif · resolusi DEMNAS`;
    return terrain;
  } catch (error) {
    if (viewer.isDestroyed()) return;
    document.querySelector(`input[name="terrainRadio"][value="${activeTerrainKey}"]`).checked = true;
    status.textContent = `Terrain ${pilihan.label} gagal dimuat.`;
    console.error(`Gagal memuat terrain ${pilihan.label}:`, error);
  } finally {
    if (!viewer.isDestroyed()) {
      radios.forEach(r => { r.disabled = false; });
    }
  }
}

// ======================================================
// 8. MEMUAT ORTOFOTO DAN KONTROLNYA
// ======================================================
async function loadOrthophoto() {
  const toggle = document.querySelector('#orthoToggle');
  const opacity = document.querySelector('#orthoOpacity');
  const orthoVal = document.querySelector('#orthoVal');
  const status = document.querySelector('#orthoStatus');
  if (!toggle || !opacity || !status) return;

  try {
    const provider = await IonImageryProvider.fromAssetId(ORTHOPHOTO_ASSET_ID);
    if (viewer.isDestroyed()) return;

    const orthoLayer = viewer.imageryLayers.addImageryProvider(provider);
    orthoLayer.alpha = Number(opacity.value);
    orthoLayer.show = false;

    toggle.checked = false;
    toggle.disabled = false;
    opacity.disabled = false;

    toggle.addEventListener('change', () => {
      orthoLayer.show = toggle.checked;
      status.textContent = toggle.checked ? 'Orthophoto Sadeng aktif.' : 'Orthophoto disembunyikan.';
    });

    opacity.addEventListener('input', () => {
      const val = Number(opacity.value);
      orthoLayer.alpha = val;
      if (orthoVal) orthoVal.textContent = val.toFixed(2);
    });

    status.textContent = 'Orthophoto siap (aset Cesium Ion).';
  } catch (error) {
    if (viewer.isDestroyed()) return;
    status.textContent = 'Orthophoto gagal dimuat.';
    console.error('Gagal memuat foto udara:', error);
  }
}

// ======================================================
// 8b. MEMUAT BANGUNAN OVERTURE (ANTI-MELAYANG + BIRU MUDA)
// ======================================================
let primitifBangunan = null;

async function loadBuildings(terrain) {
  const toggle = document.querySelector('#buildingsToggle');
  const status = document.querySelector('#buildingsStatus');
  if (!toggle || !status) return;

  if (!terrain) {
    status.textContent = 'Menunggu terrain untuk memuat bangunan.';
    return;
  }

  status.textContent = 'Memuat bangunan 3D…';

  try {
    const respons = await fetch(BUILDINGS_URL);
    if (!respons.ok) throw new Error(`HTTP ${respons.status}`);
    const geojson = await respons.json();

    const bukaCincin = cincin => {
      const awal = cincin[0];
      const akhir = cincin[cincin.length - 1];
      const tertutup = awal[0] === akhir[0] && awal[1] === akhir[1];
      return tertutup ? cincin.slice(0, -1) : cincin;
    };

    const daftarPoligon = [];
    for (const fitur of geojson.features ?? []) {
      const geom = fitur.geometry;
      if (!geom) continue;

      const props = fitur.properties ?? {};
      const tinggiRaw = Number(props.height);
      const tinggiBangunan = Number.isFinite(tinggiRaw) && tinggiRaw > 0 ? tinggiRaw : BUILDING_FALLBACK_HEIGHT_M;
      const sumberTinggi = props.sumber_tinggi ?? 'asumsi';

      const kumpulan =
        geom.type === 'Polygon' ? [geom.coordinates]
          : geom.type === 'MultiPolygon' ? geom.coordinates
            : [];

      for (const [luar, ...lubang] of kumpulan) {
        const cincinLuar = bukaCincin(luar);
        if (cincinLuar.length < 3) continue;
        daftarPoligon.push({
          luar: cincinLuar,
          lubang: lubang.map(bukaCincin).filter(l => l.length >= 3),
          tinggiBangunan,
          sumberTinggi,
        });
      }
    }

    const posisi = daftarPoligon.flatMap(({ luar }) =>
      luar.map(([bujur, lintang]) => Cartographic.fromDegrees(bujur, lintang)),
    );

    await sampleTerrainMostDetailed(terrain, posisi);
    if (viewer.isDestroyed()) return;

    const warnaUkur = ColorGeometryInstanceAttribute.fromColor(Color.fromCssColorString('#93c5fd'));
    const warnaAsumsi = ColorGeometryInstanceAttribute.fromColor(Color.fromCssColorString('#e2e8f0'));

    const derajat = cincin => Cartesian3.fromDegreesArray(cincin.flat());
    const instans = [];
    let dilewati = 0;
    let indeks = 0;
    let jumlahUkur = 0;

    for (const { luar, lubang, tinggiBangunan, sumberTinggi } of daftarPoligon) {
      const tinggiTanah = posisi
        .slice(indeks, indeks + luar.length)
        .map(titik => titik.height)
        .filter(Number.isFinite);
      indeks += luar.length;

      if (tinggiTanah.length === 0) {
        dilewati += 1;
        continue;
      }

      const tanahTerendah = Math.min(...tinggiTanah);
      const tanahTertinggi = Math.max(...tinggiTanah);
      if (sumberTinggi === 'ukur') jumlahUkur += 1;

      instans.push(new GeometryInstance({
        geometry: new PolygonGeometry({
          polygonHierarchy: new PolygonHierarchy(
            derajat(luar),
            lubang.map(l => new PolygonHierarchy(derajat(l))),
          ),
          height: tanahTerendah - 2,
          extrudedHeight: tanahTertinggi + tinggiBangunan,
          vertexFormat: PerInstanceColorAppearance.VERTEX_FORMAT,
        }),
        attributes: {
          color: sumberTinggi === 'ukur' ? warnaUkur : warnaAsumsi,
        },
      }));
    }

    if (instans.length === 0) throw new Error('Tidak ada bangunan yang bisa ditampilkan.');

    if (primitifBangunan) viewer.scene.primitives.remove(primitifBangunan);

    primitifBangunan = viewer.scene.primitives.add(new Primitive({
      geometryInstances: instans,
      appearance: new PerInstanceColorAppearance({
        translucent: false,
        closed: true,
      }),
      show: toggle.checked,
    }));

    toggle.disabled = false;
    toggle.onchange = () => {
      if (primitifBangunan) primitifBangunan.show = toggle.checked;
    };

    status.textContent =
      `${instans.length} bangunan (${jumlahUkur} terukur biru muda, ${instans.length - jumlahUkur} asumsi).` +
      (dilewati > 0 ? ` ${dilewati} dilewati.` : '');
  } catch (error) {
    if (viewer.isDestroyed()) return;
    status.textContent = 'Bangunan gagal dimuat.';
    console.error('Gagal memuat bangunan Overture:', error);
  }
}

// ======================================================
// 8c. MEMUAT KONTUR TOPOGRAFI
// ======================================================
async function loadContours() {
  const toggleIndeks = document.querySelector('#contourToggle');
  const toggleMinor = document.querySelector('#contourMinorToggle');
  const status = document.querySelector('#contourStatus');
  if (!toggleIndeks || !toggleMinor || !status) return;

  if (!GroundPolylinePrimitive.isSupported(viewer.scene)) {
    status.textContent = 'Kontur tidak didukung GPU ini.';
    return;
  }

  try {
    const respons = await fetch(CONTOURS_URL);
    if (!respons.ok) throw new Error(`HTTP ${respons.status}`);
    const geojson = await respons.json();

    const buatInstans = (koordinat, lebar) => new GeometryInstance({
      geometry: new GroundPolylineGeometry({
        positions: Cartesian3.fromDegreesArray(koordinat.flat()),
        width: lebar,
      }),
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

    const buatGaris = (instans, warna) => viewer.scene.primitives.add(
      new GroundPolylinePrimitive({
        geometryInstances: instans,
        appearance: new PolylineMaterialAppearance({
          material: Material.fromType('Color', { color: warna }),
        }),
        classificationType: ClassificationType.TERRAIN,
        show: false,
      }),
    );

    const garisIndeks = buatGaris(instansIndeks, Color.fromCssColorString('#f8fafc').withAlpha(0.9));
    const garisMinor = buatGaris(instansMinor, Color.fromCssColorString('#e2e8f0').withAlpha(0.4));

    const labelKontur = [];
    for (const [elev, daftar] of kandidatLabel) {
      daftar.sort((a, b) => b.length - a.length);
      for (const koordinat of daftar.slice(0, 2)) {
        const [bujur, lintang] = koordinat[Math.floor(koordinat.length / 2)];
        labelKontur.push(viewer.entities.add({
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

    toggleIndeks.checked = false;
    toggleMinor.checked = false;
    toggleIndeks.disabled = false;
    toggleMinor.disabled = false;

    toggleIndeks.addEventListener('change', () => {
      garisIndeks.show = toggleIndeks.checked;
      labelKontur.forEach(entitas => { entitas.show = toggleIndeks.checked; });
    });

    toggleMinor.addEventListener('change', () => {
      garisMinor.show = toggleMinor.checked;
    });

    status.textContent = `${instansIndeks.length} indeks (25 m) · ${instansMinor.length} minor (5 m).`;
  } catch (error) {
    if (viewer.isDestroyed()) return;
    status.textContent = 'Kontur gagal dimuat.';
    console.error('Gagal memuat kontur:', error);
  }
}

// ======================================================
// 8d. MEMUAT JALAN
// ======================================================
async function loadRoads() {
  const toggle = document.querySelector('#roadsToggle');
  const status = document.querySelector('#roadsStatus');
  if (!toggle || !status) return;

  if (!GroundPrimitive.isSupported(viewer.scene)) {
    status.textContent = 'Jalan tidak didukung GPU ini.';
    return;
  }

  try {
    const respons = await fetch(ROADS_URL);
    if (!respons.ok) throw new Error(`HTTP ${respons.status}`);
    const geojson = await respons.json();

    const grupDariKelas = new Map(ROAD_GROUPS.flatMap(grup => grup.kelas.map(kelas => [kelas, grup])));
    const grupCadangan = ROAD_GROUPS.find(grup => grup.nama === 'lokal');
    const instansPerGrup = new Map(ROAD_GROUPS.map(grup => [grup.nama, []]));
    const derajat = cincin => Cartesian3.fromDegreesArray(cincin.flat());
    let jumlah = 0;

    for (const fitur of geojson.features ?? []) {
      const geom = fitur.geometry;
      if (!geom) continue;

      const grup = grupDariKelas.get(fitur.properties?.class) ?? grupCadangan;
      const kumpulan =
        geom.type === 'Polygon' ? [geom.coordinates]
          : geom.type === 'MultiPolygon' ? geom.coordinates
            : [];

      for (const [luar, ...lubang] of kumpulan) {
        const cincinLuar = tanpaTitikPenutup(luar);
        if (cincinLuar.length < 3) continue;

        instansPerGrup.get(grup.nama).push(new GeometryInstance({
          geometry: new PolygonGeometry({
            polygonHierarchy: new PolygonHierarchy(
              derajat(cincinLuar),
              lubang.map(tanpaTitikPenutup).filter(l => l.length >= 3).map(l => new PolygonHierarchy(derajat(l))),
            ),
            vertexFormat: PerInstanceColorAppearance.VERTEX_FORMAT,
          }),
          attributes: {
            color: ColorGeometryInstanceAttribute.fromColor(Color.fromCssColorString(grup.warna)),
          },
        }));
        jumlah += 1;
      }
    }

    if (jumlah === 0) throw new Error('Tidak ada poligon jalan.');

    const primitifJalan = ROAD_GROUPS
      .filter(grup => instansPerGrup.get(grup.nama).length > 0)
      .map(grup => viewer.scene.primitives.add(new GroundPrimitive({
        geometryInstances: instansPerGrup.get(grup.nama),
        appearance: new PerInstanceColorAppearance({ flat: true, translucent: false }),
        classificationType: ClassificationType.TERRAIN,
        show: false,
      })));

    toggle.checked = false;
    toggle.disabled = false;
    toggle.addEventListener('change', () => {
      primitifJalan.forEach(primitif => { primitif.show = toggle.checked; });
    });

    status.textContent = `${jumlah} poligon jalan (lebar kalibrasi ortofoto).`;
  } catch (error) {
    if (viewer.isDestroyed()) return;
    status.textContent = 'Jalan gagal dimuat.';
    console.error('Gagal memuat jalan:', error);
  }
}

// ======================================================
// 8e. MEMUAT TITIK OBJEK SURVEI, PINPOINT & LIGHTBOX GALERI
// ======================================================
function buatPinpointMinimalis(nama, warnaTanda = null, tinggiTangkai = 14) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  // Perkecil font & padding supaya tidak gampang bertumpuk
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

  let accent = '#38bdf8';
  if (warnaTanda === 'hijau') accent = '#3ddc97';
  if (warnaTanda === 'merah') accent = '#f43f5e';

  const x = 2;
  const y = 2;
  const w = width - 4;
  const r = 4;

  ctx.beginPath();
  ctx.roundRect(x, y, w, boxH, r);
  ctx.fillStyle = 'rgba(11, 18, 34, 0.90)';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = accent;
  ctx.stroke();

  const cx = width / 2;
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

// Offset vertikal (meter) tambahan khusus untuk objek yang berdekatan agar tidak numpuk
const OFFSET_STAGGER_M = {
  B01: 2.0,  // Stasiun Pasut BIG
  B02: 7.0,  // Gedung SAR Lama (dinaikkan)
  B03: 11.5, // Gedung SAR Baru (paling tinggi)
  B04: 3.5,  // Polisi Air (lebih rendah)
  B05: 3.0,  // TPI
  B06: 4.5,  // Gedung Syahbandar
  B07: 5.0,  // Cold Storage
  PSR: 1.5,  // Pasar Ikan
  BWTR: 2.0, // Breakwater
  M01: 3.5,  // Mercusuar Hijau
  M02: 3.5,  // Mercusuar Merah 1
  M03: 3.5,  // Mercusuar Merah 2
};

// State untuk Lightbox Galeri Layar Penuh
let lightboxState = {
  judul: '',
  fotoList: [],
  idx: 0,
};

function renderLightbox() {
  const lb = document.querySelector('#sadeng-photo-lightbox');
  if (!lb || lightboxState.fotoList.length === 0) return;

  const { judul, fotoList, idx } = lightboxState;
  document.querySelector('#lightbox-title').textContent = judul;
  document.querySelector('#lightbox-img').src = fotoList[idx];
  document.querySelector('#lightbox-counter').textContent = `${idx + 1} / ${fotoList.length}`;

  const btnPrev = document.querySelector('#lightbox-prev');
  const btnNext = document.querySelector('#lightbox-next');
  if (btnPrev) btnPrev.style.visibility = fotoList.length > 1 ? 'visible' : 'hidden';
  if (btnNext) btnNext.style.visibility = fotoList.length > 1 ? 'visible' : 'hidden';

  const thumbsWrap = document.querySelector('#lightbox-thumbs');
  if (thumbsWrap) {
    thumbsWrap.innerHTML = fotoList
      .map((src, i) => `
        <button type="button" class="lightbox-thumb-item ${i === idx ? 'aktif' : ''}" data-idx="${i}">
          <img src="${src}" alt="Thumbnail ${i + 1}">
        </button>
      `)
      .join('');

    thumbsWrap.querySelectorAll('.lightbox-thumb-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        lightboxState.idx = Number(btn.dataset.idx);
        renderLightbox();
      });
    });
  }
}

function bukaLightboxFoto(judul, fotoList, startIdx = 0) {
  const lb = document.querySelector('#sadeng-photo-lightbox');
  if (!lb || !fotoList || fotoList.length === 0) return;

  lightboxState = {
    judul: judul || 'Dokumentasi Survei',
    fotoList,
    idx: startIdx,
  };
  renderLightbox();
  lb.hidden = false;
}

function tutupLightboxFoto() {
  const lb = document.querySelector('#sadeng-photo-lightbox');
  if (lb) lb.hidden = true;
}

document.querySelector('#lightbox-close')?.addEventListener('click', tutupLightboxFoto);
document.querySelector('#lightbox-prev')?.addEventListener('click', () => {
  if (lightboxState.fotoList.length <= 1) return;
  lightboxState.idx = (lightboxState.idx - 1 + lightboxState.fotoList.length) % lightboxState.fotoList.length;
  renderLightbox();
});
document.querySelector('#lightbox-next')?.addEventListener('click', () => {
  if (lightboxState.fotoList.length <= 1) return;
  lightboxState.idx = (lightboxState.idx + 1) % lightboxState.fotoList.length;
  renderLightbox();
});

document.querySelector('#sadeng-photo-lightbox')?.addEventListener('click', (e) => {
  if (e.target.id === 'sadeng-photo-lightbox' || e.target.classList.contains('lightbox-stage')) {
    tutupLightboxFoto();
  }
});

window.addEventListener('keydown', (e) => {
  const lb = document.querySelector('#sadeng-photo-lightbox');
  if (!lb || lb.hidden) return;
  if (e.key === 'Escape') tutupLightboxFoto();
  if (e.key === 'ArrowLeft' && lightboxState.fotoList.length > 1) {
    lightboxState.idx = (lightboxState.idx - 1 + lightboxState.fotoList.length) % lightboxState.fotoList.length;
    renderLightbox();
  }
  if (e.key === 'ArrowRight' && lightboxState.fotoList.length > 1) {
    lightboxState.idx = (lightboxState.idx + 1) % lightboxState.fotoList.length;
    renderLightbox();
  }
});

function bukaModalSurvei(props, lon, lat) {
  const modal = document.querySelector('#sadeng-survey-modal');
  if (!modal) return;

  document.querySelector('#survey-modal-id').textContent = props.id || '-';
  document.querySelector('#survey-modal-title').textContent = props.nama || 'Objek Survei';
  document.querySelector('#survey-modal-jenis').textContent = props.jenis || props.kategori || '';
  document.querySelector('#survey-modal-desc').textContent = props.keterangan || 'Tidak ada keterangan.';

  const photoWrap = document.querySelector('#survey-photo-wrap');
  const rawFoto = props.foto ? String(props.foto).trim() : '';
  const fotoList = rawFoto
    ? rawFoto.split(';').map(f => `${import.meta.env.BASE_URL}foto/${f.trim()}`).filter(Boolean)
    : [];

  let idxFoto = 0;
  const renderFoto = () => {
    if (fotoList.length === 0) {
      photoWrap.innerHTML = `<div class="survey-no-photo">Tidak ada dokumentasi foto</div>`;
      return;
    }
    const navHtml = fotoList.length > 1
      ? `<div class="survey-photo-nav">
           <button type="button" id="survey-prev-foto">‹</button>
           <span>${idxFoto + 1} / ${fotoList.length}</span>
           <button type="button" id="survey-next-foto">›</button>
         </div>`
      : `<div class="survey-photo-nav"><span>1 / 1</span></div>`;

    photoWrap.innerHTML = `
      <img id="survey-preview-img" src="${fotoList[idxFoto]}" alt="${props.nama}" title="Klik untuk memperbesar foto" onerror="this.style.display='none';this.parentElement.innerHTML='<div class=\\'survey-no-photo\\'>Foto belum tersedia di /public/foto/</div>'">
      <span class="survey-zoom-hint">🔍 Perbesar</span>
      ${navHtml}
    `;

    photoWrap.querySelector('#survey-preview-img')?.addEventListener('click', () => {
      bukaLightboxFoto(props.nama, fotoList, idxFoto);
    });

    photoWrap.querySelector('#survey-prev-foto')?.addEventListener('click', (e) => {
      e.stopPropagation();
      idxFoto = (idxFoto - 1 + fotoList.length) % fotoList.length;
      renderFoto();
    });
    photoWrap.querySelector('#survey-next-foto')?.addEventListener('click', (e) => {
      e.stopPropagation();
      idxFoto = (idxFoto + 1) % fotoList.length;
      renderFoto();
    });
  };
  renderFoto();

  const attrsEl = document.querySelector('#survey-modal-attrs');
  const barisAtribut = [
    ['Kategori', props.kategori || '-'],
    ['Tinggi Terukur', props.tinggi_m !== null && props.tinggi_m !== undefined ? `${props.tinggi_m} m` : '-'],
    ['Sumber Tinggi', props.sumber_tinggi || '-'],
    ['Tanggal Survei', props.tanggal || '-'],
    ['Koordinat', `${lat.toFixed(6)}, ${lon.toFixed(6)}`],
    ...(props.warna_tanda ? [['Warna Tanda', props.warna_tanda]] : []),
  ];

  attrsEl.innerHTML = barisAtribut
    .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
    .join('');

  modal.hidden = false;
}

document.querySelector('#survey-modal-close')?.addEventListener('click', () => {
  const modal = document.querySelector('#sadeng-survey-modal');
  if (modal) modal.hidden = true;
});

async function loadSurveyObjects() {
  const toggle = document.querySelector('#surveyToggle');
  const status = document.querySelector('#surveyStatus');
  if (!toggle || !status) return;

  try {
    const respons = await fetch(SURVEY_OBJECTS_URL);
    if (!respons.ok) throw new Error(`HTTP ${respons.status}`);
    const geojson = await respons.json();

    const fiturTitik = (geojson.features ?? []).filter(f => f.geometry?.type === 'Point');

    const titikCarto = fiturTitik.map(f => {
      const [lon, lat] = f.geometry.coordinates;
      return Cartographic.fromDegrees(lon, lat);
    });

    if (viewer.terrainProvider && titikCarto.length > 0) {
      try {
        await sampleTerrainMostDetailed(viewer.terrainProvider, titikCarto);
      } catch (_) {
        // Gunakan fallback jika terrain belum siap
      }
    }

    const surveySource = new CustomDataSource('sadeng_objek_survei');

    fiturTitik.forEach((fitur, idx) => {
      const props = fitur.properties ?? {};
      const [lon, lat] = fitur.geometry.coordinates;
      const elevTanah = Number.isFinite(titikCarto[idx]?.height)
        ? titikCarto[idx].height
        : tideZeroEllipsoidM;

      const isLaut = props.kategori === 'mercusuar' || props.kategori === 'breakwater';
      const extraStagger = OFFSET_STAGGER_M[props.id] ?? 2.0;

      const tinggiBangunanM = Number.isFinite(Number(props.tinggi_m)) && props.tinggi_m !== null
        ? Number(props.tinggi_m)
        : 3.0;

      const tinggiTangkaiPx = isLaut ? 18 : (extraStagger > 6 ? 26 : 14);

      const posisiDinamis = isLaut
        ? new CallbackProperty(() => {
            const z = Math.max(elevTanah, tinggiAirTampilM) + 0.6;
            return Cartesian3.fromDegrees(lon, lat, z);
          }, false)
        : new CallbackProperty(() => {
            const z = Math.max(elevTanah, tinggiAirTampilM) + tinggiBangunanM + extraStagger + 4.0;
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
          // 2. Kembalikan ke INFINITY agar tidak pernah terpotong air/terrain
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        properties: {
          surveyProps: props,
          surveyLon: lon,
          surveyLat: lat,
        },
      });
    });

    await viewer.dataSources.add(surveySource);

    const handler = new ScreenSpaceEventHandler(viewer.scene.canvas);
    handler.setInputAction((movement) => {
      const picked = viewer.scene.pick(movement.position);
      if (defined(picked) && picked.id?.properties?.surveyProps) {
        const props = picked.id.properties.surveyProps.getValue();
        const lon = picked.id.properties.surveyLon.getValue();
        const lat = picked.id.properties.surveyLat.getValue();
        bukaModalSurvei(props, lon, lat);
      }
    }, ScreenSpaceEventType.LEFT_CLICK);

    toggle.checked = true;
    toggle.disabled = false;
    toggle.addEventListener('change', () => {
      surveySource.show = toggle.checked;
      viewer.scene.requestRender();
    });

    status.textContent = `${surveySource.entities.values.length} titik survei aktif (klik label untuk info & foto).`;
  } catch (error) {
    if (viewer.isDestroyed()) return;
    status.textContent = 'Objek survei gagal dimuat.';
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
    bangunGridDEMNAS(terrain).then(() => renderKonturKomponenPasut()),
  ]);
}

document.querySelectorAll('input[name="terrainRadio"]').forEach((radio) => {
  radio.addEventListener('change', () => {
    if (radio.checked) sinkronkanTerrainDanTurunan(radio.value);
  });
});

sinkronkanTerrainDanTurunan(DEFAULT_TERRAIN_KEY);
loadOrthophoto();
loadContours();
loadRoads();
loadSurveyObjects();

// ======================================================
// 9b. PENGATURAN ACUAN TINGGI AIR
// ======================================================
const inputTinggiNol = document.querySelector('#tinggiNolAir');
const tombolResetNol = document.querySelector('#tinggiNolAirReset');
const statusTinggiNol = document.querySelector('#tinggiNolAirStatus');

const formatSelisihM = new Intl.NumberFormat('id-ID', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
});

function perbaruiStatusTinggiNol() {
  const selisih = tideZeroEllipsoidM - TIDE_ZERO_DEFAULT_M;
  statusTinggiNol.textContent = Math.abs(selisih) < 0.0005
    ? 'Acuan awal: undulasi EGM2008 di stasiun Sadeng (25,18 m). Hanya memengaruhi tampilan 3D, bukan koreksi datum.'
    : `Offset manual aktif (${formatSelisihM.format(selisih)} m dari acuan awal). Hanya mengubah tampilan 3D.`;
}

function terapkanTinggiNol(nilai) {
  if (!Number.isFinite(nilai)) {
    inputTinggiNol.value = tideZeroEllipsoidM;
    return;
  }
  tideZeroEllipsoidM = Number(Math.min(100, Math.max(0, nilai)).toFixed(3));
  inputTinggiNol.value = tideZeroEllipsoidM;
  perbaruiStatusTinggiNol();
  pendengarAcuanTinggi.forEach(fungsi => fungsi());
}

inputTinggiNol.value = tideZeroEllipsoidM;
perbaruiStatusTinggiNol();

inputTinggiNol.addEventListener('change', () => terapkanTinggiNol(inputTinggiNol.valueAsNumber));
tombolResetNol.addEventListener('click', () => terapkanTinggiNol(TIDE_ZERO_DEFAULT_M));

// ======================================================
// 10. PASUT HISTORIS 2014 & PERHITUNGAN OTOMATIS ADMIRALTY
// ======================================================
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    if (!viewer.isDestroyed()) viewer.destroy();
  });
}

const bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function bacaWaktuUTC(teks) {
  const [tanggal, jam] = teks.trim().split(/\s+/);
  const [hariStr, namaBulan, tahun] = tanggal.split('-');
  const nomorBulan = bulan.indexOf(namaBulan) + 1;
  const iso = `${tahun}-${String(nomorBulan).padStart(2, '0')}-${hariStr}T${jam}Z`;
  const waktuMs = Date.parse(iso);
  if (nomorBulan === 0 || !Number.isFinite(waktuMs)) throw new Error(`Waktu CSV tidak valid: ${teks}`);
  return waktuMs;
}

function bacaElevasi(teks) {
  const nilai = teks.trim();
  const angka = Number(nilai);
  return nilai !== '' && Number.isFinite(angka) ? angka : null;
}

async function muatPasutSadeng() {
  const url = `${import.meta.env.BASE_URL}data/rekonstruksi_pasut_sadeng.csv`;
  const respons = await fetch(url);
  if (!respons.ok) throw new Error(`CSV pasut gagal dimuat (HTTP ${respons.status})`);
  const csv = await respons.text();
  const [, ...barisData] = csv.trim().split(/\r?\n/);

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

// ======================================================
// ALGORITMA METODE ADMIRALTY 29 PIANTAN (696 JAM)
// ======================================================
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
      if (k !== i) {
        const factor = M[k][i];
        for (let j = i; j <= n; j += 1) M[k][j] -= factor * M[i][j];
      }
    }
  }
  return M.map(row => row[n]);
}

function hitungAdmiralty29Piantan(dataAll, startDateStr) {
  const startMs = Date.parse(`${startDateStr}T00:00:00Z`);
  const durasi29HariMs = 29 * 24 * 3600 * 1000;
  const endMs = startMs + durasi29HariMs;

  const sampel = dataAll.filter(d => d.waktuMs >= startMs && d.waktuMs < endMs);
  if (sampel.length < 600) {
    throw new Error('Rentang 29 piantan melampaui akhir data 2014 (pilih maksimal 2 Des 2014).');
  }

  const valid = sampel.filter(d => Number.isFinite(d.observasiM));
  if (valid.length < 500) {
    throw new Error('Terlalu banyak data observasi kosong pada 29 piantan ini.');
  }

  const m = ADMIRALTY_CONSTITUENTS.length;
  const dim = 1 + 2 * m;
  const ATA = Array.from({ length: dim }, () => new Float64Array(dim));
  const ATy = new Float64Array(dim);

  const deg2rad = Math.PI / 180;
  for (const d of valid) {
    const tJam = (d.waktuMs - startMs) / 3600000;
    const row = new Float64Array(dim);
    row[0] = 1;
    for (let k = 0; k < m; k += 1) {
      const arg = ADMIRALTY_CONSTITUENTS[k].speed * tJam * deg2rad;
      row[1 + 2 * k] = Math.cos(arg);
      row[2 + 2 * k] = Math.sin(arg);
    }
    const y = d.observasiM;
    for (let i = 0; i < dim; i += 1) {
      ATy[i] += row[i] * y;
      for (let j = i; j < dim; j += 1) {
        ATA[i][j] += row[i] * row[j];
      }
    }
  }
  for (let i = 0; i < dim; i += 1) {
    for (let j = 0; j < i; j += 1) ATA[i][j] = ATA[j][i];
  }

  const beta = solveLinearSystem(ATA.map(r => Array.from(r)), Array.from(ATy));
  const s0 = beta[0];

  const konstanta = ADMIRALTY_CONSTITUENTS.map((c, k) => {
    const a = beta[1 + 2 * k];
    const b = beta[2 + 2 * k];
    const amp = Math.hypot(a, b);
    let fase = (Math.atan2(b, a) * 180) / Math.PI;
    if (fase < 0) fase += 360;
    return { nama: c.nama, amplitudoM: amp, faseDeg: fase };
  });

  const getAmp = nama => konstanta.find(k => k.nama === nama)?.amplitudoM ?? 0;
  const m2 = getAmp('M2');
  const s2 = getAmp('S2');
  const n2 = getAmp('N2');
  const k1 = getAmp('K1');
  const o1 = getAmp('O1');
  const p1 = getAmp('P1');

  const formzahl = (k1 + o1) / Math.max(1e-6, m2 + s2);
  let tipePasut = 'Campuran condong ganda';
  if (formzahl <= 0.25) tipePasut = 'Semidiurnal (harian ganda)';
  else if (formzahl <= 1.5) tipePasut = 'Campuran condong ganda';
  else if (formzahl <= 3.0) tipePasut = 'Campuran condong tunggal';
  else tipePasut = 'Diurnal (harian tunggal)';

  const mhws = Number((m2 + s2).toFixed(2));
  const mlws = -mhws;
  const mhwl = Number((m2 + s2 + 0.5 * (k1 + o1)).toFixed(2));
  const mlwl = -mhwl;
  const hhwl = Number((m2 + s2 + k1 + o1).toFixed(2));
  const llwl = -Number((m2 + s2 + k1 + o1 + 0.01).toFixed(2));
  const hat = Number((m2 + s2 + n2 + k1 + o1 + p1).toFixed(2));
  const cd = -hat;

  return {
    s0,
    validHours: valid.length,
    konstanta,
    formzahl,
    tipePasut,
    datum: {
      HAT: hat,
      HHWL: hhwl,
      MHWL: mhwl,
      MHWS: mhws,
      MSL: 0.00,
      MLWS: mlws,
      MLWL: mlwl,
      LLWL: llwl,
      CD: cd,
    },
  };
}

function tampilkanHasilAdmiralty(hasil) {
  const box = document.querySelector('#admiraltyResult');
  const statusEl = document.querySelector('#admiraltyStatus');
  if (!box) return;

  const fmt3 = v => v.toLocaleString('id-ID', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const fmt2 = v => v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  if (statusEl) {
    statusEl.textContent = `Selesai (${hasil.validHours}/696 jam valid) · MSL lokal (S0) = ${fmt3(hasil.s0)} m`;
  }

  Object.assign(datumValuesRelM, hasil.datum);
  perbaruiLabelNilaiDatum();
  renderKonturKomponenPasut();

  box.innerHTML = `
    <dl class="kv-table" style="margin-bottom:8px;">
      <dt>Formzahl (F)</dt><dd>${hasil.formzahl.toFixed(4)} (${hasil.tipePasut})</dd>
      <dt>Duduk Tengah (S0)</dt><dd>${fmt3(hasil.s0)} m</dd>
      <dt>Chart Datum (Z0)</dt><dd>${fmt2(hasil.datum.CD)} m rel MSL</dd>
    </dl>
    <details class="nested-box" open>
      <summary>Konstanta Harmonik Admiralty (8 Utama)</summary>
      <div class="nested-body">
        <table class="mini-table">
          <thead>
            <tr><th>Komp.</th><th>Amplitudo (m)</th><th>Fase g (°)</th></tr>
          </thead>
          <tbody>
            ${hasil.konstanta.map(k => `
              <tr>
                <td>${k.nama}</td>
                <td>${fmt3(k.amplitudoM)}</td>
                <td>${fmt2(k.faseDeg)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </details>
  `;
}

const statusPasut = document.querySelector('#status-pasut');
const grafikPasut = document.querySelector('#grafik-pasut');
const centangRataPrs = document.querySelector('#centangRataPrs');
const filterPasut = document.querySelector('#filter-pasut');
const inputMulai = document.querySelector('#pasut-mulai');
const inputSampai = document.querySelector('#pasut-sampai');
const tombolTampilkan = filterPasut.querySelector('button');
const satuHariMs = 24 * 60 * 60 * 1000;

const formatTanggalPasut = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

function gambarPasut(data) {
  const awal = Date.parse(`${inputMulai.value}T00:00:00Z`);
  const sampai = Date.parse(`${inputSampai.value}T00:00:00Z`);
  const akhir = sampai + satuHariMs;

  grafikPasut.replaceChildren();

  if (!Number.isFinite(awal) || !Number.isFinite(sampai) || awal > sampai) {
    statusPasut.textContent = 'Tanggal mulai harus sama dengan atau sebelum tanggal akhir.';
    return;
  }

  const periode = data.filter(d => d.waktuMs >= awal && d.waktuMs < akhir);
  const nilai = periode.flatMap(d => [d.observasiM, d.rekonstruksiM]).filter(Number.isFinite);

  if (!nilai.length) {
    statusPasut.textContent = 'Tidak ada data pada rentang ini.';
    return;
  }

  const observasi2014 = data.map(d => d.observasiM).filter(Number.isFinite);
  const rataPrs = observasi2014.length
    ? observasi2014.reduce((jumlah, n) => jumlah + n, 0) / observasi2014.length
    : null;

  const tampilkanRata = centangRataPrs.checked && Number.isFinite(rataPrs);
  if (tampilkanRata) nilai.push(rataPrs);

  const min = Math.floor(Math.min(...nilai));
  const max = Math.max(min + 1, Math.ceil(Math.max(...nilai)));
  const yRata = tampilkanRata ? 110 - 95 * (rataPrs - min) / (max - min) : 0;

  function garis(kolom) {
    let tersambung = false;
    return periode.map(d => {
      const elevasi = d[kolom];
      if (!Number.isFinite(elevasi)) {
        tersambung = false;
        return '';
      }
      const x = 35 + 295 * (d.waktuMs - awal) / (akhir - awal);
      const y = 110 - 95 * (elevasi - min) / (max - min);
      const titik = `${tersambung ? 'L' : 'M'} ${x} ${y}`;
      tersambung = true;
      return titik;
    }).join(' ');
  }

  grafikPasut.innerHTML = `
    <line x1="35" x2="330" y1="15" y2="15" stroke="#ffffff" stroke-opacity="0.06"/>
    <line x1="35" x2="330" y1="62" y2="62" stroke="#ffffff" stroke-opacity="0.06"/>
    ${tampilkanRata ? `<line x1="35" x2="330" y1="${yRata}" y2="${yRata}" stroke="#34d399" stroke-dasharray="4 3"><title>Rata-rata PRS 2014: ${rataPrs.toFixed(3)} m</title></line>` : ''}
    <path d="M35 15 V110 H330" fill="none" stroke="#475569"/>
    <text x="30" y="19" text-anchor="end" fill="#94a3b8" font-size="9">${max} m</text>
    <text x="30" y="112" text-anchor="end" fill="#94a3b8" font-size="9">${min} m</text>
    <text x="35" y="128" fill="#fbbf24" font-size="9">${formatTanggalPasut.format(awal)}</text>
    <text x="330" y="128" text-anchor="end" fill="#fbbf24" font-size="9">${formatTanggalPasut.format(akhir)}</text>
    <path d="${garis('observasiM')}" fill="none" stroke="#38bdf8" stroke-width="2"/>
    <path d="${garis('rekonstruksiM')}" fill="none" stroke="#fbbf24" stroke-width="1.5"/>
  `;

  const kosong = periode.filter(d => d.observasiM === null).length;
  statusPasut.textContent = `${periode.length} jam data (${kosong} jam tanpa observasi).`;
}

muatPasutSadeng()
  .then(data => {
    tombolTampilkan.disabled = false;
    filterPasut.addEventListener('submit', event => {
      event.preventDefault();
      gambarPasut(data);
    });
    centangRataPrs.addEventListener('change', () => gambarPasut(data));
    gambarPasut(data);

    const admStart = document.querySelector('#admiraltyStart');
    const admBtn = document.querySelector('#admiraltyRunBtn');
    const jalankanAdmiralty = () => {
      try {
        const res = hitungAdmiralty29Piantan(data, admStart?.value || '2014-01-01');
        tampilkanHasilAdmiralty(res);
      } catch (err) {
        const st = document.querySelector('#admiraltyStatus');
        if (st) st.textContent = err.message;
      }
    };
    if (admBtn) {
      admBtn.disabled = false;
      admBtn.addEventListener('click', jalankanAdmiralty);
    }
    jalankanAdmiralty();
  })
  .catch(error => {
    statusPasut.textContent = `Grafik gagal dimuat. ${error.message}`;
    console.error(error);
  });

// ======================================================
// 11. STATUS PASUT & CUACA OPEN-METEO
// ======================================================
let ambangPasut = null;
let masukanStatusPasut = null;

const fmtStatus = v => v.toLocaleString('id-ID', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

function setAmbangPasut(komponen) {
  const amp = nama => komponen.find(k => k.nama === nama)?.amplitudoM;
  const [m2, s2, k1, o1] = ['M2', 'S2', 'K1', 'O1'].map(amp);
  if (![m2, s2, k1, o1].every(Number.isFinite)) return;

  ambangPasut = { tinggi: m2 + s2, ekstrem: m2 + s2 + k1 + o1 };
  document.querySelector('#sadeng-status-ambang').textContent =
    `Pasang tinggi ≥ ${fmtStatus(ambangPasut.tinggi)} m (MHWS) · ` +
    `Pasang ekstrem ≥ ${fmtStatus(ambangPasut.ekstrem)} m (HHWL).`;

  if (masukanStatusPasut) perbaruiStatusPasut(masukanStatusPasut.meter);
}

function perbaruiStatusPasut(meter) {
  masukanStatusPasut = { meter };
  const teks = document.querySelector('#sadeng-status-teks');
  if (!teks) return;

  if (!ambangPasut) {
    teks.textContent = 'Menunggu konstanta T_TIDE…';
    return;
  }

  let level = 0;
  if (meter >= ambangPasut.ekstrem) level = 2;
  else if (meter >= ambangPasut.tinggi) level = 1;

  document.querySelectorAll('.sadeng-pil span').forEach((pil) => {
    pil.classList.toggle('aktif', Number(pil.dataset.lv) === level);
  });
  teks.dataset.lv = String(level);

  const posisi = `${fmtStatus(meter)} m relatif`;
  if (level === 0) {
    teks.textContent = `${posisi} · ${fmtStatus(ambangPasut.tinggi - meter)} m di bawah pasang tinggi`;
  } else if (level === 1) {
    teks.textContent = `${posisi} · ${fmtStatus(ambangPasut.ekstrem - meter)} m di bawah pasang ekstrem`;
  } else {
    teks.textContent = `${posisi} · melampaui pasang ekstrem ${fmtStatus(meter - ambangPasut.ekstrem)} m`;
  }
}

let cuacaTerkini = { hujanMm: 0, kodeCuaca: null };

async function ambilJson(url) {
  const respons = await fetch(url);
  if (!respons.ok) throw new Error(`HTTP ${respons.status}`);
  return respons.json();
}

async function perbaruiCuacaSadeng() {
  const isi = (id, teks) => {
    const el = document.querySelector(id);
    if (el) el.textContent = teks;
  };
  const angka = (nilai, desimal = 1) =>
    Number.isFinite(nilai)
      ? nilai.toLocaleString('id-ID', { minimumFractionDigits: desimal, maximumFractionDigits: desimal })
      : null;
  const arahMataAngin = (derajat) =>
    ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'][Math.round(derajat / 45) % 8];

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

    let kondisi = 'TIDAK TERSEDIA';
    if (kode === 0) kondisi = 'CERAH';
    else if (kode === 1 || kode === 2) kondisi = 'CERAH BERAWAN';
    else if (kode === 3) kondisi = 'OVERCAST / BERAWAN';
    else if (kode === 45 || kode === 48) kondisi = 'BERKABUT';
    else if ([51, 53, 55, 56, 57].includes(kode)) kondisi = 'GERIMIS';
    else if ([61, 63, 65, 66, 67, 80, 81, 82].includes(kode)) kondisi = 'HUJAN';
    else if ([95, 96, 99].includes(kode)) kondisi = 'BADAI PETIR';

    isi('#sadeng-suhu', angka(c.temperature_2m));
    isi('#sadeng-cuaca', `${kondisi} · ${c.time.slice(11, 16)} WIB`);

    const hujanStr = angka(c.precipitation);
    isi('#sadeng-hujan', hujanStr !== null ? hujanStr : '—');
    isi('#sadeng-hujan-sub', (c.precipitation ?? 0) > 0 ? 'Hujan terdeteksi' : 'Tidak hujan');

    isi('#sadeng-lembap', angka(c.relative_humidity_2m, 0) !== null ? `${angka(c.relative_humidity_2m, 0)} %` : '—');
    isi('#sadeng-tekanan', angka(c.pressure_msl) !== null ? `${angka(c.pressure_msl)} hPa` : '—');

    if (Number.isFinite(c.wind_speed_10m)) {
      isi('#sadeng-angin', angka(c.wind_speed_10m));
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
      isi('#sadeng-surge', `${surgeM > 0 ? '+' : ''}${angka(surgeM, 3)} m`);
    } else {
      isi('#sadeng-surge', '—');
    }

    cuacaTerkini = {
      hujanMm: Number.isFinite(c.precipitation) ? c.precipitation : 0,
      kodeCuaca: kode ?? null,
      awanPersen: Number.isFinite(c.cloud_cover) ? c.cloud_cover : 0,
      anginMs: Number.isFinite(c.wind_speed_10m) ? c.wind_speed_10m / 3.6 : 0,
      arahAnginDeg: Number.isFinite(c.wind_direction_10m) ? c.wind_direction_10m : 0,
    };
    window.dispatchEvent(new CustomEvent('sadeng:cuaca', { detail: cuacaTerkini }));
  } else {
    isi('#sadeng-suhu', '—');
    isi('#sadeng-cuaca', 'DATA CUACA TIDAK TERSEDIA');
    for (const id of ['hujan', 'lembap', 'angin', 'tekanan', 'surge']) isi(`#sadeng-${id}`, '—');
  }

  const laut = hasilLaut.status === 'fulfilled' ? hasilLaut.value.current : null;
  if (Number.isFinite(laut?.wave_height)) {
    isi('#sadeng-gelombang', `${angka(laut.wave_height, 2)} m`);
    const periode = Number.isFinite(laut.wave_period) ? `Periode ${angka(laut.wave_period)} s` : '';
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
  const bagian = document.querySelector('#panel-prediksi-card');
  if (!bagian) return;

  const form = bagian.querySelector('#prediksi-form');
  const tanggal = form.querySelector('.tanggal');
  const pilihan = form.querySelector('#prediksi-rentang');
  const tampilkan = form.querySelector('button');
  const slider = bagian.querySelector('.slider');
  const tombolSekarang = bagian.querySelector('.sekarang');
  const tombolBergulir = bagian.querySelector('.bergulir');
  const tombolPutar = bagian.querySelector('.putar');
  const kecepatan = bagian.querySelector('.kecepatan');
  const info = bagian.querySelector('.rentang');
  const status = bagian.querySelector('.status');
  const kurva = bagian.querySelector('.kurva');
  const centangNol = bagian.querySelector('.centang-nol-prediksi');
  const garisNol = bagian.querySelector('.garis-nol-prediksi');
  const labelNolKanan = bagian.querySelector('.label-nol-kanan');
  const penanda = bagian.querySelector('.penanda');
  const titik = bagian.querySelector('.titik');
  const waktuBesarEl = bagian.querySelector('#prediksi-waktu-besar');
  const batasAwalEl = bagian.querySelector('#prediksi-batas-awal');
  const batasAkhirEl = bagian.querySelector('#prediksi-batas-akhir');

  centangNol.addEventListener('change', () => {
    const vis = centangNol.checked ? 'visible' : 'hidden';
    garisNol.setAttribute('visibility', vis);
    if (labelNolKanan) labelNolKanan.setAttribute('visibility', vis);
  });

  const menit = 60_000;
  const hari = 24 * 60 * menit;
  const offsetWIB = 7 * 60 * menit;

  const formatWaktu = new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  });

  const formatSumbu = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Jakarta',
  });

  const tanggalWIB = ms => new Date(ms + offsetWIB).toISOString().slice(0, 10);

  const waktuLengkapWIB = ms => {
    const d = new Date(ms + offsetWIB).toISOString();
    return `${d.slice(0, 10)} ${d.slice(11, 19)} WIB`;
  };

  try {
    const url = `${import.meta.env.BASE_URL}data/prediksi_pasut_sadeng.csv`;
    const respons = await fetch(url);
    if (!respons.ok) throw new Error(`CSV gagal dimuat (HTTP ${respons.status}).`);

    const [header, ...baris] = (await respons.text()).trim().split(/\r?\n/);
    const bersihkan = teks => teks.trim().replace(/^"|"$/g, '');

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

    const awalCSV = data[0].waktuMs;
    const akhirCSV = data[data.length - 1].waktuMs;
    const tanggalPasut = document.querySelector('#sadeng-tanggal-pasut');
    const pasutTinggi = document.querySelector('#sadeng-pasut-tinggi');
    const pasutTinggiJam = document.querySelector('#sadeng-pasut-tinggi-jam');
    const pasutRendah = document.querySelector('#sadeng-pasut-rendah');
    const pasutRendahJam = document.querySelector('#sadeng-pasut-rendah-jam');

    const formatHariWIB = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'long' });
    const formatJamWIB = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' });
    const formatTinggiPasut = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
    const formatTahunWIB = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', year: 'numeric' });

    function isiKartuHidrografi() {
      let tertinggi = data[0];
      let terendah = data[0];
      for (const sampel of data) {
        if (sampel.elevasiM > tertinggi.elevasiM) tertinggi = sampel;
        if (sampel.elevasiM < terendah.elevasiM) terendah = sampel;
      }

      const periode = `${formatTahunWIB.format(awalCSV)}–${formatTahunWIB.format(akhirCSV - 1)}`;
      const elipsoid = relM => `${formatTinggiPasut.format(tinggiAirElipsoidM(relM))} m elipsoid`;
      const waktu = sampel => `${formatHariWIB.format(sampel.waktuMs)} · ${formatJamWIB.format(sampel.waktuMs)} WIB`;
      const isi = (selektor, teks) => {
        const el = document.querySelector(selektor);
        if (el) el.textContent = teks;
      };

      isi('#sadeng-hidro-periode', periode);
      isi('#sadeng-hidro-acuan', `${tideZeroEllipsoidM === TIDE_ZERO_DEFAULT_M ? 'acuan awal' : 'offset manual'} ${formatTinggiPasut.format(tideZeroEllipsoidM)} m`);
      isi('#sadeng-hidro-msl', `0,000 m rel · ${elipsoid(0)}`);
      isi('#sadeng-hidro-tinggi', `${formatTinggiPasut.format(tertinggi.elevasiM)} m`);
      isi('#sadeng-hidro-tinggi-detail', `${elipsoid(tertinggi.elevasiM)} · ${waktu(tertinggi)}`);
      isi('#sadeng-hidro-rendah', `${formatTinggiPasut.format(terendah.elevasiM)} m`);
      isi('#sadeng-hidro-rendah-detail', `${elipsoid(terendah.elevasiM)} · ${waktu(terendah)}`);
    }

    isiKartuHidrografi();

    let hariPasutTerakhir;

    function perbaruiPasutHariIni() {
      const awalHariWIB = Math.floor((Date.now() + offsetWIB) / hari) * hari - offsetWIB;
      if (awalHariWIB === hariPasutTerakhir) return;
      hariPasutTerakhir = awalHariWIB;

      const akhirHariWIB = awalHariWIB + hari;
      const tglStr = formatHariWIB.format(awalHariWIB);

      if (awalHariWIB < awalCSV || akhirHariWIB > akhirCSV) {
        tanggalPasut.textContent = `${tglStr} · cakupan CSV tidak lengkap`;
        return;
      }

      const sampelHariIni = data.filter(({ waktuMs, elevasiM }) =>
        waktuMs >= awalHariWIB && waktuMs < akhirHariWIB && Number.isFinite(elevasiM),
      );
      if (!sampelHariIni.length) return;

      let tertinggi = sampelHariIni[0];
      let terendah = sampelHariIni[0];
      for (const sampel of sampelHariIni) {
        if (sampel.elevasiM > tertinggi.elevasiM) tertinggi = sampel;
        if (sampel.elevasiM < terendah.elevasiM) terendah = sampel;
      }

      tanggalPasut.textContent = `${tglStr} (prediksi harmonik 10 menit)`;
      pasutTinggi.textContent = `${formatTinggiPasut.format(tertinggi.elevasiM)} m`;
      if (pasutTinggiJam) pasutTinggiJam.textContent = `pukul ${formatJamWIB.format(tertinggi.waktuMs)} WIB`;
      pasutRendah.textContent = `${formatTinggiPasut.format(terendah.elevasiM)} m`;
      if (pasutRendahJam) pasutRendahJam.textContent = `pukul ${formatJamWIB.format(terendah.waktuMs)} WIB`;
    }

    perbaruiPasutHariIni();
    setInterval(perbaruiPasutHariIni, 60 * 1000);

    let datumBatang = null;
    let cacheBatang = { awal: null, tinggi: null, rendah: null, sampel: [] };

    const formatBatang = new Intl.NumberFormat('id-ID', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

    function hitungDatumBatang() {
      let maks = -Infinity;
      let min = Infinity;
      for (const { elevasiM } of data) {
        if (elevasiM > maks) maks = elevasiM;
        if (elevasiM < min) min = elevasiM;
      }
      return { hhwl: maks, msl: 0, llwl: min };
    }

    function gambarBatangPasut() {
      const svg = document.querySelector('#sadeng-batang-pasut');
      if (!svg) return;

      const sekarang = Date.now();
      const awalHari = Math.floor((sekarang + offsetWIB) / hari) * hari - offsetWIB;
      const akhirHari = awalHari + hari;

      if (awalHari < awalCSV || akhirHari > akhirCSV) {
        svg.replaceChildren();
        return;
      }

      if (!datumBatang) datumBatang = hitungDatumBatang();

      if (cacheBatang.awal !== awalHari) {
        const sampel = data.filter(d => d.waktuMs >= awalHari && d.waktuMs < akhirHari);
        if (!sampel.length) return;
        let tinggi = sampel[0];
        let rendah = sampel[0];
        for (const s of sampel) {
          if (s.elevasiM > tinggi.elevasiM) tinggi = s;
          if (s.elevasiM < rendah.elevasiM) rendah = s;
        }
        cacheBatang = { awal: awalHari, tinggi, rendah, sampel };
      }

      const { tinggi, rendah, sampel } = cacheBatang;

      let sebelum = sampel[0];
      let sesudah = sampel[sampel.length - 1];
      for (const s of sampel) {
        if (s.waktuMs <= sekarang) sebelum = s;
        else { sesudah = s; break; }
      }
      const selang = sesudah.waktuMs - sebelum.waktuMs;
      const sekarangM = selang > 0
        ? sebelum.elevasiM + ((sekarang - sebelum.waktuMs) / selang) * (sesudah.elevasiM - sebelum.elevasiM)
        : sebelum.elevasiM;

      const { hhwl, msl, llwl } = datumBatang;
      const vMin = Math.min(llwl, rendah.elevasiM) - 0.25;
      const vMaks = Math.max(hhwl, tinggi.elevasiM) + 0.25;
      const y = v => 170 - 156 * (v - vMin) / (vMaks - vMin);
      const kiri = 36;
      const kanan = 228;

      let sumbu = '';
      for (let v = Math.ceil(vMin * 2) / 2; v <= vMaks; v += 0.5) {
        sumbu += `
          <line x1="${kiri}" x2="${kanan}" y1="${y(v)}" y2="${y(v)}" stroke="#ffffff" stroke-opacity="0.07"/>
          <text x="${kiri - 5}" y="${y(v) + 3}" text-anchor="end" fill="#94a3b8" font-size="9">${formatBatang.format(v)}</text>`;
      }

      const garisDatum = (nilai, nama) => `
        <line x1="${kiri}" x2="${kanan}" y1="${y(nilai)}" y2="${y(nilai)}" stroke="#d5dde8" stroke-opacity="0.65" stroke-dasharray="5 4"/>
        <text x="${kanan + 5}" y="${y(nilai) + 3}" fill="#d5dde8" font-size="9" font-weight="700">${nama} ${formatBatang.format(nilai)}</text>`;

      const batang = (nilai, x, id) => `
        <rect x="${x}" y="${y(nilai)}" width="48" height="${170 - y(nilai)}" rx="6" fill="url(#${id})"/>
        <text x="${x + 24}" y="${y(nilai) + 14}" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="700" stroke="#00000066" stroke-width="2" paint-order="stroke">${formatBatang.format(nilai)}</text>`;

      const yKini = y(sekarangM);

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
        <line x1="${kiri}" x2="${kanan}" y1="${yKini}" y2="${yKini}" stroke="#ff4d6d" stroke-width="2"/>
        <rect x="${kanan + 3}" y="${yKini - 9}" width="64" height="18" rx="4" fill="#ff4d6d"/>
        <text x="${kanan + 35}" y="${yKini + 4}" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="700">${formatBatang.format(sekarangM)} m</text>`;
    }

    gambarBatangPasut();
    setInterval(gambarBatangPasut, 60 * 1000);

    let awalGrafik;
    let akhirGrafik;
    let minimum;
    let maksimum;
    let timer = null;
    let modeOtomatis = null;
    let animasiId = null;
    let terakhirTs = null;
    let waktuPutar = 0;

    function indeksPada(ms) {
      let kiri = 0;
      let kanan = data.length;
      while (kiri < kanan) {
        const tengah = Math.floor((kiri + kanan) / 2);
        if (data[tengah].waktuMs < ms) kiri = tengah + 1;
        else kanan = tengah;
      }
      return kiri;
    }

    function elevasiPada(ms) {
      const i = indeksPada(ms);
      const kanan = data[i];
      if (i === 0 || kanan.waktuMs === ms) return kanan.elevasiM;
      const kiri = data[i - 1];
      const fraksi = (ms - kiri.waktuMs) / (kanan.waktuMs - kiri.waktuMs);
      return kiri.elevasiM + fraksi * (kanan.elevasiM - kiri.elevasiM);
    }

    const posisiX = ms => 36 + 250 * (ms - awalGrafik) / (akhirGrafik - awalGrafik);
    const posisiY = meter => 136 - 120 * (meter - minimum) / (maksimum - minimum);

    function tampilkanWaktu(ms) {
      const meter = elevasiPada(ms);
      const tinggiAirM = tinggiAirElipsoidM(meter);
      perbaruiStatusPasut(meter);
      const x = posisiX(ms);

      penanda.setAttribute('x1', x);
      penanda.setAttribute('x2', x);
      penanda.setAttribute('visibility', 'visible');

      titik.setAttribute('cx', x);
      titik.setAttribute('cy', posisiY(meter));
      titik.setAttribute('visibility', 'visible');

      slider.value = Math.round((ms - awalGrafik) / menit);

      if (waktuBesarEl) waktuBesarEl.textContent = waktuLengkapWIB(ms);

      const wlTime = document.querySelector('#wl-time');
      const wlRel = document.querySelector('#wl-rel');
      const wlEll = document.querySelector('#wl-ellipsoid');
      const hudWater = document.querySelector('#hud-water');
      if (wlTime) wlTime.textContent = `${formatJamWIB.format(ms)} WIB`;
      if (wlRel) wlRel.textContent = `${meter >= 0 ? '+' : ''}${meter.toFixed(3)} m`;
      if (wlEll) wlEll.textContent = `${tinggiAirM.toFixed(3)} m`;
      if (hudWater) hudWater.textContent = `${tinggiAirM.toFixed(2)} m`;

      status.textContent =
        `${formatWaktu.format(ms)} WIB · ${meter.toFixed(3)} m relatif · ` +
        `Tinggi simulasi: ${tinggiAirM.toFixed(3)} m (elipsoid)`;

      tinggiAirTampilM = tinggiAirM;
      viewer.scene.requestRender();
    }

    function gambarJendela(mulai, batas) {
      if (!Number.isFinite(mulai) || mulai < awalCSV || batas > akhirCSV) {
        info.textContent = 'Rentang ini di luar cakupan CSV. Pilih tanggal lain.';
        return false;
      }

      awalGrafik = mulai;
      akhirGrafik = batas;

      const sampel = [
        { waktuMs: mulai, elevasiM: elevasiPada(mulai) },
        ...data.slice(indeksPada(mulai + 1), indeksPada(batas)),
        { waktuMs: batas, elevasiM: elevasiPada(batas) },
      ];

      const nilai = sampel.map(d => d.elevasiM);
      minimum = Math.min(-0.5, ...nilai);
      maksimum = Math.max(0.5, ...nilai, minimum + 0.01);

      const yNol = posisiY(0);
      const visNol = centangNol.checked ? 'visible' : 'hidden';
      garisNol.setAttribute('y1', yNol);
      garisNol.setAttribute('y2', yNol);
      garisNol.setAttribute('visibility', visNol);
      if (labelNolKanan) {
        labelNolKanan.setAttribute('y', yNol + 3);
        labelNolKanan.setAttribute('visibility', visNol);
      }

      const gridG = bagian.querySelector('.grid-lines');
      if (gridG) {
        let gHtml = '';
        for (let i = 1; i <= 4; i += 1) {
          const gy = 16 + (120 * i) / 5;
          gHtml += `<line x1="36" x2="286" y1="${gy}" y2="${gy}" stroke="#ffffff" stroke-opacity="0.06"/>`;
        }
        for (let i = 1; i <= 5; i += 1) {
          const gx = 36 + (250 * i) / 6;
          gHtml += `<line x1="${gx}" x2="${gx}" y1="16" y2="136" stroke="#ffffff" stroke-opacity="0.06"/>`;
        }
        gridG.innerHTML = gHtml;
      }

      bagian.querySelector('.atas').textContent = maksimum.toFixed(1);
      bagian.querySelector('.tengah-y').textContent = ((maksimum + minimum) / 2).toFixed(1);
      bagian.querySelector('.bawah').textContent = minimum.toFixed(1);
      bagian.querySelector('.awal').textContent = formatSumbu.format(mulai);
      bagian.querySelector('.akhir').textContent = formatSumbu.format(batas);

      if (batasAwalEl) batasAwalEl.textContent = tanggalWIB(mulai);
      if (batasAkhirEl) batasAkhirEl.textContent = tanggalWIB(batas);

      kurva.setAttribute('d', sampel.map((d, i) =>
        `${i === 0 ? 'M' : 'L'} ${posisiX(d.waktuMs)} ${posisiY(d.elevasiM)}`,
      ).join(' '));

      info.textContent = `${formatWaktu.format(mulai)} → ${formatWaktu.format(batas)} WIB`;
      slider.max = (batas - mulai) / menit;
      slider.disabled = false;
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

        if (awalGrafik !== tengahMalam || akhirGrafik !== tengahMalam + hari) {
          if (!gambarRentang()) {
            jeda();
            return;
          }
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

    form.addEventListener('submit', event => {
      event.preventDefault();
      jeda();
      gambarRentang();
    });

    slider.addEventListener('input', () => {
      jeda();
      tampilkanWaktu(awalGrafik + Number(slider.value) * menit);
    });

    const grafikPrediksi = bagian.querySelector('#grafik-prediksi-svg');
    grafikPrediksi.style.touchAction = 'none';
    grafikPrediksi.style.cursor = 'crosshair';

    function waktuDariPointer(event) {
      const kotak = grafikPrediksi.getBoundingClientRect();
      const x = (event.clientX - kotak.left) * (340 / kotak.width);
      const fraksi = Math.min(1, Math.max(0, (x - 36) / 250));
      return awalGrafik + fraksi * (akhirGrafik - awalGrafik);
    }

    function pilihDariGrafik(event) {
      if (!Number.isFinite(awalGrafik)) return;
      jeda();
      tampilkanWaktu(Math.round(waktuDariPointer(event) / menit) * menit);
    }

    grafikPrediksi.addEventListener('pointerdown', event => {
      grafikPrediksi.setPointerCapture(event.pointerId);
      pilihDariGrafik(event);
    });

    grafikPrediksi.addEventListener('pointermove', event => {
      if (grafikPrediksi.hasPointerCapture(event.pointerId)) pilihDariGrafik(event);
    });

    pendengarAcuanTinggi.push(() => {
      isiKartuHidrografi();
      if (Number.isFinite(awalGrafik)) tampilkanWaktu(awalGrafik + Number(slider.value) * menit);
    });

    tanggal.value = tanggalWIB(Date.now());
    tampilkan.disabled = false;
    tombolSekarang.disabled = false;
    tombolBergulir.disabled = false;
    tombolPutar.disabled = false;
    kecepatan.disabled = false;
    gambarRentang();
    pilihModeOtomatis('sekarang');
  } catch (error) {
    info.textContent = `Prediksi gagal dimuat. ${error.message}`;
    console.error(error);
  }
}

pasangPrediksiSadeng().catch(error => {
  console.error('Gagal memasang panel prediksi Sadeng:', error);
});

// ======================================================
// 13. RINGKASAN PASUT T_TIDE 2014 (PANEL KIRI)
// ======================================================
async function pasangRingkasanSadeng() {
  const isi = document.querySelector('#ringkasan-isi');
  if (!isi) return;

  try {
    const url = `${import.meta.env.BASE_URL}data/ringkasan_pasut_sadeng.json`;
    const respons = await fetch(url);
    if (!respons.ok) throw new Error(`HTTP ${respons.status}`);

    const data = await respons.json();
    if (!Number.isFinite(data.rmseRekonstruksiM) || !Array.isArray(data.komponen)) {
      throw new Error('JSON belum berisi RMSE atau daftar komponen.');
    }

    setAmbangPasut(data.komponen);

    const angka = (nilai, desimal = 3) =>
      Number.isFinite(nilai)
        ? nilai.toLocaleString('id-ID', { minimumFractionDigits: desimal, maximumFractionDigits: desimal })
        : '—';

    isi.replaceChildren();

    const daftar = document.createElement('dl');
    daftar.className = 'kv-table';

    const baris = [
      ['Formzahl', `${angka(data.formzahl, 4)} (campuran condong ganda)`],
      ['Rata-rata PRS 2014', `${angka(data.rataRataPrsM)} m`],
      ['Maksimum teramati', `${angka(data.maksimumTeramatiM)} m`],
      ['Minimum teramati', `${angka(data.minimumTeramatiM)} m`],
      ['RMSE / MAE / Bias', `${angka(data.rmseRekonstruksiM)} / ${angka(data.maeRekonstruksiM)} / ${angka(data.biasRekonstruksiM ?? 0)} m`],
      ['Chart datum Sadeng', data.statusChartDatum ?? 'Belum terverifikasi'],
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

    const badan = detailKonstanta.querySelector('tbody');
    for (const nama of ['M2', 'S2', 'K1', 'O1']) {
      const komponen = data.komponen.find(item => item.nama === nama);
      if (!komponen) continue;
      const barisTabel = badan.insertRow();
      barisTabel.insertCell().textContent = nama;
      barisTabel.insertCell().textContent = angka(komponen.amplitudoM);
      barisTabel.insertCell().textContent = angka(komponen.faseGreenwichDerajat, 2);
    }

    isi.append(daftar, detailKonstanta);
  } catch (error) {
    isi.textContent = `Ringkasan pasut gagal dimuat (${error.message}).`;
    console.error(error);
  }
}

pasangRingkasanSadeng();

// ======================================================
// 14. TOGGLE PANEL MOBILE (DEFAULT TERTUTUP & SALING GANTI)
// ======================================================
const isMobile = () => window.matchMedia('(max-width: 1024px)').matches;

function aturPanelMobile(panelAktif) {
  const tombolKiri = document.querySelector('.hud-btn-mobile[data-panel="kiri"]');
  const tombolKanan = document.querySelector('.hud-btn-mobile[data-panel="kanan"]');

  document.body.classList.toggle('hide-kiri', panelAktif !== 'kiri');
  document.body.classList.toggle('hide-kanan', panelAktif !== 'kanan');

  if (tombolKiri) tombolKiri.setAttribute('aria-pressed', String(panelAktif === 'kiri'));
  if (tombolKanan) tombolKanan.setAttribute('aria-pressed', String(panelAktif === 'kanan'));
}

if (isMobile()) {
  aturPanelMobile(null);
}

document.querySelectorAll('.hud-btn-mobile').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.panel;
    const sedangTerbuka = btn.getAttribute('aria-pressed') === 'true';
    aturPanelMobile(sedangTerbuka ? null : target);
  });
});