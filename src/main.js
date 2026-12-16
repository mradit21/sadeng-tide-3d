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
} from 'cesium';

// ======================================================
// 1. KONFIGURASI
// ======================================================
// Acuan awal: N EGM2008 di stasiun Sadeng (110,7980°; −8,1902°); muka laut
// rata-rata dianggap ≈ geoid. Pengguna dapat mengubahnya lewat panel
// "Acuan tinggi air" (offset manual, hanya memengaruhi tampilan 3D).
const TIDE_ZERO_DEFAULT_M = 25.18;
let tideZeroEllipsoidM = TIDE_ZERO_DEFAULT_M;

// Fungsi yang dipanggil ulang saat acuan tinggi berubah.
const pendengarAcuanTinggi = [];

function tinggiAirElipsoidM(prediksiRelM) {
  return tideZeroEllipsoidM + prediksiRelM;
}
const TERRAIN_ASSET_ID = 6110338;
const ORTHOPHOTO_ASSET_ID = 6110740;

// Bangunan Overture (footprint dipotong ke area ortofoto). Data tidak memuat
// tinggi, jadi semua bangunan memakai tinggi asumsi yang sama.
const BUILDINGS_URL =
  `${import.meta.env.BASE_URL}data/sadeng_buildings_ortofoto.geojson`;
const BUILDING_ASSUMED_HEIGHT_M = 5;

// Kontur topografi dari DEMNAS (interval 5 m, indeks tiap 25 m; tinggi di atas
// geoid EGM2008 ≈ MSL) dan jalan Overture (poligon berlebar asumsi per kelas).
const CONTOURS_URL =
  `${import.meta.env.BASE_URL}data/sadeng_kontur.geojson`;
const ROADS_URL =
  `${import.meta.env.BASE_URL}data/sadeng_jalan_lebar.geojson`;

// Urutan = urutan gambar: kelompok terakhir berada di atas.
const ROAD_GROUPS = [
  { nama: 'setapak', kelas: ['footway', 'path'], warna: '#d9cfb4' },
  { nama: 'tanah', kelas: ['track'], warna: '#a8855a' },
  {
    nama: 'lokal',
    kelas: ['tertiary', 'residential', 'unclassified', 'service'],
    warna: '#5b6068',
  },
  { nama: 'utama', kelas: ['trunk', 'primary', 'secondary'], warna: '#2f3136' },
];

// Buang titik penutup cincin GeoJSON (sama dengan titik pertama).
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
// 2. PANEL DASHBOARD
// ======================================================

document.querySelector('#app').innerHTML = `
  <div id="cesiumContainer"></div>

  <aside id="infoPanel">
    <header class="sadeng-header">
      <div class="sadeng-header-atas">
        <svg class="sadeng-logo" viewBox="0 0 48 48" fill="none"
             stroke="currentColor" stroke-width="2.5"
             stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="24" cy="24" r="21"/>
          <path d="M9 29q3.5-7 7 0t7 0t7 0t7 0"/>
          <path d="M24 21V11M20 15l4-4 4 4"/>
        </svg>
        <div class="sadeng-header-judul">
          <h1>Sadeng Tide 3D</h1>
          <p>Digital twin pasang surut &amp; model 3D Pelabuhan Sadeng, Gunungkidul</p>
        </div>
        <div class="sadeng-jam" aria-label="Waktu sekarang (WIB)">
          <strong id="sadeng-jam">--:--:--</strong>
          <small id="sadeng-tanggal"></small>
        </div>
      </div>
      <ul class="sadeng-status-list">
        <li class="status">Acuan tinggi belum diverifikasi</li>
        <li id="terrainStatus" role="status">Terrain belum dimuat.</li>
      </ul>
    </header>

    <details class="acc" open>
      <summary>Peta dasar &amp; ortofoto</summary>
      <div class="acc-body">
        <label for="basemapSelect">Peta dasar</label>
        <select id="basemapSelect">
          <option value="osm">OpenStreetMap</option>
          <option value="esri">Citra Esri</option>
        </select>
        <p id="basemapStatus" role="status"></p>

        <label>
          <input type="checkbox" id="orthoToggle" disabled>
          Tampilkan ortofoto
        </label>
        <label for="orthoOpacity">Kepekatan ortofoto</label>
        <input type="range" id="orthoOpacity" min="0" max="1" step="0.05"
               value="1" disabled>
        <p id="orthoStatus" role="status"></p>
      </div>
    </details>

    <details class="acc">
      <summary>Objek 3D &amp; kontur</summary>
      <div class="acc-body">
        <label>
          <input type="checkbox" id="buildingsToggle" disabled>
          Bangunan (Overture)
        </label>
        <p id="buildingsStatus" role="status"></p>

        <label>
          <input type="checkbox" id="contourToggle" disabled>
          Kontur (indeks 25 m)
        </label>
        <label>
          <input type="checkbox" id="contourMinorToggle" disabled>
          Kontur minor 5 m
        </label>
        <p id="contourStatus" role="status"></p>

        <label>
          <input type="checkbox" id="roadsToggle" disabled>
          Jalan
        </label>
        <p id="roadsStatus" role="status"></p>
      </div>
    </details>

    <details class="acc">
      <summary>Acuan tinggi air</summary>
      <div class="acc-body">
        <label for="tinggiNolAir">
          Tinggi nol prediksi (m, elipsoid WGS 84)
        </label>
        <input type="number" id="tinggiNolAir" name="tinggiNolAir"
               min="0" max="100" step="0.01">
        <button type="button" id="tinggiNolAirReset">
          Kembalikan ke acuan awal
        </button>
        <p id="tinggiNolAirStatus" role="status"></p>
      </div>
    </details>
        <details class="acc">
      <summary>Sudut kamera</summary>
      <div class="acc-body">
        <div class="kamera-grid">
          <button type="button" data-kamera="awal">Pelabuhan (miring)</button>
          <button type="button" data-kamera="atas">Dari atas</button>
          <button type="button" data-kamera="selatan">Dari laut (selatan)</button>
          <button type="button" data-kamera="utara">Dari darat (utara)</button>
          <button type="button" data-kamera="timur">Dari timur</button>
          <button type="button" data-kamera="barat">Dari barat</button>
          <button type="button" data-kamera="air">Sejajar permukaan air</button>
        </div>
        <p>Pusat pandang: stasiun pasut Sadeng. Setelah memilih, kamera tetap bisa digeser dan diputar bebas.</p>
      </div>
    </details>
        <details class="acc">
      <summary>Efek cuaca 3D</summary>
      <div class="acc-body">
        <label for="hujanMode">Hujan 3D</label>
        <select id="hujanMode">
          <option value="otomatis">Otomatis (data Open-Meteo)</option>
          <option value="mati">Mati</option>
          <option value="gerimis">Simulasi gerimis</option>
          <option value="hujan">Simulasi hujan</option>
          <option value="lebat">Simulasi lebat</option>
        </select>
        <p id="hujanStatus" role="status"></p>
      </div>
    </details>
`;

// Jam WIB di header panel.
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
// 4. PILIHAN BASEMAP
// ======================================================

const basemapSelect = document.querySelector('#basemapSelect');
const basemapStatus = document.querySelector('#basemapStatus');

let activeBasemap = viewer.imageryLayers.get(0);
let activeBasemapName = 'osm';

basemapSelect.addEventListener('change', async () => {
  const selected = basemapSelect.value;

  basemapSelect.disabled = true;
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

    // Basemap ditempatkan di bawah ortofoto.
    const newBasemap =
      viewer.imageryLayers.addImageryProvider(provider, 0);

    viewer.imageryLayers.remove(activeBasemap, true);

    activeBasemap = newBasemap;
    activeBasemapName = selected;

    basemapStatus.textContent = '';
  } catch (error) {
    if (viewer.isDestroyed()) return;

    basemapSelect.value = activeBasemapName;

    basemapStatus.textContent =
      'Gagal memuat basemap. Peta sebelumnya dipertahankan.';

    console.error('Gagal mengganti basemap:', error);
  } finally {
    if (!viewer.isDestroyed()) {
      basemapSelect.disabled = false;
    }
  }
});

// ======================================================
// 5. PENANDA STASIUN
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

// Tinggi air yang sedang ditampilkan (m, elipsoid). Dibaca tiap frame lewat
// CallbackProperty agar polygon tidak dibangun ulang secara asinkron saat
// tinggi berubah cepat (mis. ketika animasi diputar).
let tinggiAirTampilM = tinggiAirElipsoidM(0);

const permukaanAirSadeng = viewer.entities.add({
  name: 'Simulasi pasut Sadeng · acuan tinggi sementara',
  show: false,
  polygon: {
    hierarchy: Cartesian3.fromDegreesArray([
      110.76813440, -8.20749137, // Barat daya
      110.82465055, -8.20751993, // Tenggara
      110.82467490, -8.15181217, // Timur laut
      110.76816659, -8.15178380, // Barat laut
    ]),
    height: new CallbackProperty(() => tinggiAirTampilM, false),
    material: Color.DEEPSKYBLUE.withAlpha(0.35),
  },
});

// ======================================================
// 6. POSISI KAMERA AWAL
// ======================================================

viewer.camera.setView({
  destination: Cartesian3.fromDegrees(
    longitude,
    latitude - 0.012,
    1800,
  ),
  orientation: {
    heading: CesiumMath.toRadians(0),
    pitch: CesiumMath.toRadians(-55),
    roll: 0,
  },
});

// ======================================================
// 6b. PRESET SUDUT KAMERA
// ======================================================
// heading: arah pandang kamera (0° = menghadap utara, jadi kamera di selatan).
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

  // Titik pusat: stasiun, pada ketinggian nol prediksi (≈ muka laut).
  const pusat = Cartesian3.fromDegrees(longitude, latitude, tideZeroEllipsoidM);

  viewer.camera.flyToBoundingSphere(new BoundingSphere(pusat, 1), {
    offset: new HeadingPitchRange(
      CesiumMath.toRadians(preset.heading),
      CesiumMath.toRadians(preset.pitch),
      preset.range,
    ),
    duration: 1.5,
  });

  // HP: tutup panel agar hasilnya langsung terlihat.
  if (layarSempit()) aturTampilan('kiri', false);
}

document.querySelectorAll('[data-kamera]').forEach((tombol) => {
  tombol.addEventListener('click', () => terbangKeKamera(tombol.dataset.kamera));
});

// ======================================================
// 6c. HUJAN 3D (partikel di ruang dunia, aktif hanya saat hujan)
// ======================================================
const HUJAN_MANUAL = { mati: 0, gerimis: 0.25, hujan: 0.55, lebat: 0.9 };

const mulus = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const layarKecil = () => window.matchMedia('(max-width: 1100px)').matches;

let intensitasHujan = 0;
let intensitasOtomatis = 0;
let keteranganCuaca = '';
let cuacaHujan = { awan: 0, anginMs: 0, arahDeg: 0 };
let terangScene = 1;

// Cuaca layar: peredup + hujan prosedural dalam SATU pass shader.
// Biaya per frame tetap (tidak ada partikel, tidak ada callback JS per tetes).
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

    // Satu lapis goresan: kolom acak, tiap kolom satu goresan yang jatuh.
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
      // Hujan terbawa ke arah berlawanan dengan asal angin; tanda mengikuti
      // posisi kamera (kanan layar positif).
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

// Intensitas 0–1 dari kode cuaca WMO dan curah hujan (mm).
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

  // Redupkan scene menurut tutupan awan dan hujan (tidak saat mode "Mati").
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
// 7. MEMUAT TERRAIN DEMNAS
// ======================================================

async function loadTerrain() {
  const status = document.querySelector('#terrainStatus');

  status.textContent = 'Memuat terrain DEMNAS…';

  try {
    const terrain = await CesiumTerrainProvider.fromIonAssetId(
      TERRAIN_ASSET_ID,
    );

    if (viewer.isDestroyed()) return;

    viewer.terrainProvider = terrain;

    status.textContent =
      'Terrain DEMNAS aktif — acuan tinggi masih sementara.';

    return terrain;
  } catch (error) {
    if (viewer.isDestroyed()) return;

    status.textContent =
      'Terrain gagal dimuat. Periksa token dan akses aset.';

    console.error('Gagal memuat terrain DEMNAS:', error);
  }
}

// ======================================================
// 8. MEMUAT ORTOFOTO DAN KONTROLNYA
// ======================================================

async function loadOrthophoto() {
  const toggle = document.querySelector('#orthoToggle');
  const opacity = document.querySelector('#orthoOpacity');
  const status = document.querySelector('#orthoStatus');

  if (!toggle || !opacity || !status) {
    console.error('Elemen kontrol ortofoto tidak ditemukan di template.');
    return;
  }

  status.textContent = 'Memuat foto udara…';

  try {
    const provider = await IonImageryProvider.fromAssetId(
      ORTHOPHOTO_ASSET_ID,
    );

    if (viewer.isDestroyed()) return;

    // Ortofoto ditambahkan di atas basemap.
    const orthoLayer =
      viewer.imageryLayers.addImageryProvider(provider);

    // Awalnya disembunyikan.
    orthoLayer.alpha = Number(opacity.value);
    orthoLayer.show = false;

    toggle.checked = false;
    toggle.disabled = false;
    opacity.disabled = false;

    toggle.addEventListener('change', () => {
      orthoLayer.show = toggle.checked;

      status.textContent = toggle.checked
        ? 'Foto udara ditampilkan.'
        : 'Foto udara disembunyikan.';
    });

    opacity.addEventListener('input', () => {
      orthoLayer.alpha = Number(opacity.value);
    });

    status.textContent =
      'Foto udara siap. Centang untuk menampilkan.';
  } catch (error) {
    if (viewer.isDestroyed()) return;

    status.textContent =
      'Foto udara gagal dimuat. Periksa Asset ID dan izin token.';

    console.error('Gagal memuat foto udara:', error);
  }
}

// ======================================================
// 8b. MEMUAT BANGUNAN OVERTURE (TINGGI ASUMSI)
// ======================================================

async function loadBuildings(terrain) {
  const toggle = document.querySelector('#buildingsToggle');
  const status = document.querySelector('#buildingsStatus');

  if (!toggle || !status) {
    console.error('Elemen kontrol bangunan tidak ditemukan di template.');
    return;
  }

  if (!terrain) {
    status.textContent = 'Bangunan tidak dimuat karena terrain belum tersedia.';
    return;
  }

  status.textContent = 'Memuat bangunan…';

  try {
    const respons = await fetch(BUILDINGS_URL);

    if (!respons.ok) {
      throw new Error(`HTTP ${respons.status}`);
    }

    const geojson = await respons.json();

    // Buang titik penutup cincin (sama dengan titik pertama).
    const bukaCincin = cincin => {
      const awal = cincin[0];
      const akhir = cincin[cincin.length - 1];
      const tertutup = awal[0] === akhir[0] && awal[1] === akhir[1];

      return tertutup ? cincin.slice(0, -1) : cincin;
    };

    // Setiap poligon: cincin luar + lubang. MultiPolygon dipecah.
    const daftarPoligon = [];

    for (const fitur of geojson.features ?? []) {
      const geom = fitur.geometry;

      if (!geom) continue;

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
        });
      }
    }

    // Tinggi tanah dibaca dari terrain di setiap titik sudut cincin luar.
    const posisi = daftarPoligon.flatMap(({ luar }) =>
      luar.map(([bujur, lintang]) => Cartographic.fromDegrees(bujur, lintang)),
    );

    await sampleTerrainMostDetailed(terrain, posisi);

    if (viewer.isDestroyed()) return;

    const warna = ColorGeometryInstanceAttribute.fromColor(
      Color.fromCssColorString('#e2e8f0'),
    );
    const derajat = cincin => Cartesian3.fromDegreesArray(cincin.flat());
    const instans = [];
    let dilewati = 0;
    let indeks = 0;

    for (const { luar, lubang } of daftarPoligon) {
      const tinggiTanah = posisi
        .slice(indeks, indeks + luar.length)
        .map(titik => titik.height)
        .filter(Number.isFinite);

      indeks += luar.length;

      if (tinggiTanah.length === 0) {
        dilewati += 1;
        continue;
      }

      // Dasar di titik tanah terendah agar tidak melayang; atap datar.
      const dasar = Math.min(...tinggiTanah);

      instans.push(new GeometryInstance({
        geometry: new PolygonGeometry({
          polygonHierarchy: new PolygonHierarchy(
            derajat(luar),
            lubang.map(l => new PolygonHierarchy(derajat(l))),
          ),
          height: dasar,
          extrudedHeight: dasar + BUILDING_ASSUMED_HEIGHT_M,
          vertexFormat: PerInstanceColorAppearance.VERTEX_FORMAT,
        }),
        attributes: { color: warna },
      }));
    }

    if (instans.length === 0) {
      throw new Error('Tidak ada bangunan yang bisa ditampilkan.');
    }

    const bangunan = viewer.scene.primitives.add(new Primitive({
      geometryInstances: instans,
      appearance: new PerInstanceColorAppearance({
        translucent: false,
        closed: true,
      }),
      show: false,
    }));

    toggle.checked = false;
    toggle.disabled = false;

    toggle.addEventListener('change', () => {
      bangunan.show = toggle.checked;
    });

    status.textContent =
      `${instans.length} bangunan siap. Tinggi asumsi ` +
      `${BUILDING_ASSUMED_HEIGHT_M} m, bukan hasil pengukuran.` +
      (dilewati > 0 ? ` ${dilewati} dilewati (tinggi tanah tidak tersedia).` : '');
  } catch (error) {
    if (viewer.isDestroyed()) return;

    status.textContent =
      'Bangunan gagal dimuat. Periksa file di public/data.';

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

  if (!toggleIndeks || !toggleMinor || !status) {
    console.error('Elemen kontrol kontur tidak ditemukan di template.');
    return;
  }

  if (!GroundPolylinePrimitive.isSupported(viewer.scene)) {
    status.textContent = 'Kontur tidak didukung oleh peramban atau GPU ini.';
    return;
  }

  status.textContent = 'Memuat kontur…';

  try {
    const respons = await fetch(CONTOURS_URL);

    if (!respons.ok) {
      throw new Error(`HTTP ${respons.status}`);
    }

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

    const garisIndeks = buatGaris(
      instansIndeks,
      Color.fromCssColorString('#f8fafc').withAlpha(0.9),
    );
    const garisMinor = buatGaris(
      instansMinor,
      Color.fromCssColorString('#e2e8f0').withAlpha(0.4),
    );

    // Label elevasi: dua garis terpanjang per tingkat kontur indeks.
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
      labelKontur.forEach(entitas => {
        entitas.show = toggleIndeks.checked;
      });
    });

    toggleMinor.addEventListener('change', () => {
      garisMinor.show = toggleMinor.checked;
    });

    status.textContent =
      `${instansIndeks.length} kontur indeks (25 m) dan ` +
      `${instansMinor.length} kontur minor (5 m). Tinggi di atas geoid ` +
      '(≈ MSL). Aktivasi pertama bisa memerlukan beberapa detik.';
  } catch (error) {
    if (viewer.isDestroyed()) return;

    status.textContent = 'Kontur gagal dimuat. Periksa file di public/data.';

    console.error('Gagal memuat kontur:', error);
  }
}

// ======================================================
// 8d. MEMUAT JALAN (POLIGON BERLEBAR)
// ======================================================

async function loadRoads() {
  const toggle = document.querySelector('#roadsToggle');
  const status = document.querySelector('#roadsStatus');

  if (!toggle || !status) {
    console.error('Elemen kontrol jalan tidak ditemukan di template.');
    return;
  }

  if (!GroundPrimitive.isSupported(viewer.scene)) {
    status.textContent = 'Jalan tidak didukung oleh peramban atau GPU ini.';
    return;
  }

  status.textContent = 'Memuat jalan…';

  try {
    const respons = await fetch(ROADS_URL);

    if (!respons.ok) {
      throw new Error(`HTTP ${respons.status}`);
    }

    const geojson = await respons.json();

    const grupDariKelas = new Map(
      ROAD_GROUPS.flatMap(grup => grup.kelas.map(kelas => [kelas, grup])),
    );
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
              lubang
                .map(tanpaTitikPenutup)
                .filter(l => l.length >= 3)
                .map(l => new PolygonHierarchy(derajat(l))),
            ),
            vertexFormat: PerInstanceColorAppearance.VERTEX_FORMAT,
          }),
          attributes: {
            color: ColorGeometryInstanceAttribute.fromColor(
              Color.fromCssColorString(grup.warna),
            ),
          },
        }));
        jumlah += 1;
      }
    }

    if (jumlah === 0) {
      throw new Error('Tidak ada poligon jalan yang bisa ditampilkan.');
    }

    // Satu primitive per kelompok, ditambahkan sesuai urutan ROAD_GROUPS.
    const primitifJalan = ROAD_GROUPS
      .filter(grup => instansPerGrup.get(grup.nama).length > 0)
      .map(grup => viewer.scene.primitives.add(new GroundPrimitive({
        geometryInstances: instansPerGrup.get(grup.nama),
        appearance: new PerInstanceColorAppearance({
          flat: true,
          translucent: false,
        }),
        classificationType: ClassificationType.TERRAIN,
        show: false,
      })));

    toggle.checked = false;
    toggle.disabled = false;

    toggle.addEventListener('change', () => {
      primitifJalan.forEach(primitif => {
        primitif.show = toggle.checked;
      });
    });

    status.textContent =
      `${jumlah} poligon jalan. Lebar per kelas adalah asumsi ` +
      '(dikalibrasi dari ortofoto), bukan lebar terukur.';
  } catch (error) {
    if (viewer.isDestroyed()) return;

    status.textContent = 'Jalan gagal dimuat. Periksa file di public/data.';

    console.error('Gagal memuat jalan:', error);
  }
}

// ======================================================
// 9. MENJALANKAN PEMUATAN DATA
// ======================================================

loadTerrain().then(terrain => loadBuildings(terrain));
loadOrthophoto();
loadContours();
loadRoads();

// ======================================================
// 9b. PENGATURAN ACUAN TINGGI AIR (OFFSET MANUAL)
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
    ? 'Acuan awal: undulasi EGM2008 di stasiun Sadeng (25,18 m).'
    : `Offset manual aktif (${formatSelisihM.format(selisih)} m dari acuan awal). ` +
      'Hanya mengubah tampilan 3D, bukan koreksi datum.';
}

function terapkanTinggiNol(nilai) {
  if (!Number.isFinite(nilai)) {
    // Isian kosong atau tidak valid: kembalikan nilai valid terakhir.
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

inputTinggiNol.addEventListener('change', () => {
  terapkanTinggiNol(inputTinggiNol.valueAsNumber);
});

tombolResetNol.addEventListener('click', () => {
  terapkanTinggiNol(TIDE_ZERO_DEFAULT_M);
});

// ======================================================
// 10. PEMBERSIHAN SAAT VITE MEMUAT ULANG KODE
// ======================================================

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    if (!viewer.isDestroyed()) {
      viewer.destroy();
    }
  });
}

const bulan = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function bacaWaktuUTC(teks) {
  // Contoh dari MATLAB: 01-Jan-2014 00:00:00
  const [tanggal, jam] = teks.trim().split(/\s+/);
  const [hari, namaBulan, tahun] = tanggal.split('-');
  const nomorBulan = bulan.indexOf(namaBulan) + 1;
  const iso = `${tahun}-${String(nomorBulan).padStart(2, '0')}-${hari}T${jam}Z`;

  const waktuMs = Date.parse(iso);
  if (nomorBulan === 0 || !Number.isFinite(waktuMs)) {
    throw new Error(`Waktu CSV tidak valid: ${teks}`);
  }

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
  if (!respons.ok) {
    throw new Error(`CSV pasut gagal dimuat (HTTP ${respons.status})`);
  }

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

const panelPasut = document.querySelector('#infoPanel');
const bagianPasut = document.createElement('section');
bagianPasut.innerHTML = `
  <details class="acc">
  <summary>Pasut historis 2014</summary>
  <div class="acc-body">

<form id="filter-pasut">
  <label>
    Mulai (UTC)
    <input id="pasut-mulai" type="date" value="2014-01-01"
           min="2014-01-01" max="2014-12-31" required>
  </label>
  <br>
  <label>
    Sampai (UTC)
    <input id="pasut-sampai" type="date" value="2014-01-07"
           min="2014-01-01" max="2014-12-31" required>
  </label>
  <br>
  <button type="submit" disabled>Tampilkan</button>
</form>
  <p id="status-pasut">Memuat data pasut…</p>
  <svg id="grafik-pasut" viewBox="0 0 340 130" width="100%"
       role="img" aria-label="Grafik elevasi pasut Sadeng dalam meter">
  </svg>
  </div>
  </details>
`;
panelPasut.append(bagianPasut);

const statusPasut = bagianPasut.querySelector('#status-pasut');
const grafikPasut = bagianPasut.querySelector('#grafik-pasut');

const labelRataPrs = document.createElement('label');
const centangRataPrs = document.createElement('input');

centangRataPrs.type = 'checkbox';
centangRataPrs.checked = true;
labelRataPrs.append(centangRataPrs, ' Rata-rata PRS 2014');
grafikPasut.before(labelRataPrs);

const filterPasut = bagianPasut.querySelector('#filter-pasut');
const inputMulai = filterPasut.querySelector('#pasut-mulai');
const inputSampai = filterPasut.querySelector('#pasut-sampai');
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
  // Tanggal akhir ikut ditampilkan, sampai pukul 23.00 UTC.
  const akhir = sampai + satuHariMs;

  grafikPasut.replaceChildren();

  if (!Number.isFinite(awal) || !Number.isFinite(sampai) || awal > sampai) {
    statusPasut.textContent = 'Tanggal mulai harus sama dengan atau sebelum tanggal akhir.';
    return;
  }

  const periode = data.filter(d => d.waktuMs >= awal && d.waktuMs < akhir);
  const nilai = periode
    .flatMap(d => [d.observasiM, d.rekonstruksiM])
    .filter(Number.isFinite);

  if (!nilai.length) {
    statusPasut.textContent = 'Tidak ada data pada rentang ini.';
    return;
  }

  // Hitung dari seluruh observasi 2014, terlepas dari filter tanggal.
const observasi2014 = data.map(d => d.observasiM).filter(Number.isFinite);
const rataPrs = observasi2014.length
  ? observasi2014.reduce((jumlah, nilai) => jumlah + nilai, 0)
    / observasi2014.length
  : null;

const tampilkanRata = centangRataPrs.checked && Number.isFinite(rataPrs);
if (tampilkanRata) nilai.push(rataPrs);

const min = Math.floor(Math.min(...nilai));
const max = Math.max(min + 1, Math.ceil(Math.max(...nilai)));
const yRata = tampilkanRata ? 105 - 90 * (rataPrs - min) / (max - min) : 0;

  function garis(kolom) {
    let tersambung = false;

    return periode.map(d => {
      const elevasi = d[kolom];
      if (!Number.isFinite(elevasi)) {
        tersambung = false;
        return '';
      }

      const x = 35 + 295 * (d.waktuMs - awal) / (akhir - awal);
      const y = 105 - 90 * (elevasi - min) / (max - min);
      const titik = `${tersambung ? 'L' : 'M'} ${x} ${y}`;
      tersambung = true;
      return titik;
    }).join(' ');
  }

  grafikPasut.innerHTML = `
  ${tampilkanRata ? `
  <line x1="35" x2="330" y1="${yRata}" y2="${yRata}"
        stroke="#34d399" stroke-dasharray="4 3">
    <title>Rata-rata PRS 2014: ${rataPrs.toFixed(3)} m</title>
  </line>
` : ''}
    <path d="M35 15 V105 H330" fill="none" stroke="#94a3b8"/>
    <text x="3" y="20" fill="white" font-size="10">${max} m</text>
    <text x="3" y="108" fill="white" font-size="10">${min} m</text>
    <text x="35" y="123" fill="white" font-size="10">
      ${formatTanggalPasut.format(awal)}
    </text>
    <text x="330" y="123" text-anchor="end" fill="white" font-size="10">
      ${formatTanggalPasut.format(akhir)} 00.00
    </text>
    <path d="${garis('observasiM')}" fill="none" stroke="#60a5fa" stroke-width="2"/>
    <path d="${garis('rekonstruksiM')}" fill="none" stroke="#fbbf24" stroke-width="1.5"/>
  `;

  const kosong = periode.filter(d => d.observasiM === null).length;
  statusPasut.textContent =
    `Biru: PRS · Kuning: T_TIDE · ${periode.length} jam, ${kosong} tanpa observasi`;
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
  })
  .catch(error => {
    statusPasut.textContent = `Grafik gagal dimuat. ${error.message}`;
    console.error(error);
  });
     document.body.insertAdjacentHTML('beforeend', `
  <aside class="sadeng-panel-kanan" aria-label="Informasi harian Sadeng">
      <section class="sadeng-kartu">
      <h2>Cuaca Sadeng</h2>
      <strong id="sadeng-suhu">—</strong>
      <p id="sadeng-cuaca">Memuat cuaca…</p>
      <div class="sadeng-ekstrem">
        <div>
          <small>Hujan</small>
          <strong id="sadeng-hujan">—</strong>
        </div>
        <div>
          <small>Kelembapan</small>
          <strong id="sadeng-lembap">—</strong>
        </div>
        <div>
          <small>Angin</small>
          <strong id="sadeng-angin">—</strong>
          <small id="sadeng-angin-detail"></small>
        </div>
        <div>
          <small>Tekanan (MSL)</small>
          <strong id="sadeng-tekanan">—</strong>
        </div>
        <div>
          <small>Tinggi gelombang</small>
          <strong id="sadeng-gelombang">—</strong>
          <small id="sadeng-gelombang-detail"></small>
        </div>
        <div>
          <small>Barometric surge</small>
          <strong id="sadeng-surge">—</strong>
          <small>estimasi</small>
        </div>
      </div>
      <small id="sadeng-cuaca-sumber">Open-Meteo · estimasi model cuaca dan gelombang</small>
    </section>

    <section class="sadeng-kartu">
      <h2>Pasang surut harian</h2>
      <p id="sadeng-tanggal-pasut">Memuat prediksi…</p>
      <svg id="sadeng-batang-pasut" class="sadeng-batang" viewBox="0 0 300 190"
           role="img" aria-label="Grafik batang pasang tertinggi dan terendah hari ini"></svg>
      <div class="sadeng-legenda">
        <span><i style="background:#4cc9f0"></i>Pasang tertinggi hari ini</span>
        <span><i style="background:#ffd166"></i>Pasang terendah hari ini</span>
        <span><i style="background:#ff4d6d"></i>Elevasi air saat ini</span>
      </div>
      <div class="sadeng-ekstrem">
        <div>
          <small>▲ Tertinggi</small>
          <strong id="sadeng-pasut-tinggi">—</strong>
        </div>
        <div>
          <small>▼ Terendah</small>
          <strong id="sadeng-pasut-rendah">—</strong>
        </div>
      </div>
      <small>Prediksi harmonik berbasis data 2014 · meter relatif</small>
    </section>

    <section class="sadeng-kartu">
      <h2>Status pasut</h2>
      <div class="sadeng-pil" role="status" aria-live="polite">
        <span data-lv="0">NORMAL</span>
        <span data-lv="1">PASANG TINGGI</span>
        <span data-lv="2">PASANG EKSTREM</span>
      </div>
      <p id="sadeng-status-teks" class="sadeng-status-prs" data-lv="0">
        Menunggu waktu simulasi…
      </p>
      <small id="sadeng-status-ambang">Menunggu konstanta T_TIDE…</small>
    </section>
        <section class="sadeng-kartu">
      <h2>Hidrografi · prediksi</h2>
      <p>
        <small>MSL (nol prediksi)</small>
        <strong id="sadeng-hidro-msl">—</strong>
      </p>
      <div class="sadeng-ekstrem">
        <div>
          <small>▲ Tertinggi prediksi</small>
          <strong id="sadeng-hidro-tinggi">—</strong>
          <small id="sadeng-hidro-tinggi-detail"></small>
        </div>
        <div>
          <small>▼ Terendah prediksi</small>
          <strong id="sadeng-hidro-rendah">—</strong>
          <small id="sadeng-hidro-rendah-detail"></small>
        </div>
      </div>
      <p>
        <small>Chart Datum Sadeng</small>
        <strong>Belum terverifikasi</strong>
      </p>
      <small>
        Ekstrem dari prediksi harmonik <span id="sadeng-hidro-periode"></span>
           (sampel 10 menit), bukan HAT/LAT 18,6 tahun. Elevasi elipsoid
        memakai <span id="sadeng-hidro-acuan"></span>.
      </small>
    </section>
  </aside>
`);

// ======================================================
// STATUS PASUT (indikator prediksi astronomis, bukan peringatan resmi)
// Ambang dari konstanta T_TIDE: pasang tinggi ≈ MHWS (M2+S2),
// pasang ekstrem ≈ HHWL (M2+S2+K1+O1), meter relatif MSL.
// ======================================================
let ambangPasut = null;
let masukanStatusPasut = null;

const fmtStatus = v =>
  v.toLocaleString('id-ID', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

function setAmbangPasut(komponen) {
  const amp = nama => komponen.find(k => k.nama === nama)?.amplitudoM;
  const [m2, s2, k1, o1] = ['M2', 'S2', 'K1', 'O1'].map(amp);
  if (![m2, s2, k1, o1].every(Number.isFinite)) return;

  ambangPasut = { tinggi: m2 + s2, ekstrem: m2 + s2 + k1 + o1 };
  document.querySelector('#sadeng-status-ambang').textContent =
    `Pasang tinggi ≥ ${fmtStatus(ambangPasut.tinggi)} m (≈ MHWS); ` +
    `pasang ekstrem ≥ ${fmtStatus(ambangPasut.ekstrem)} m (≈ HHWL). ` +
    'Meter relatif MSL, dari konstanta T_TIDE 2014. Hanya prediksi ' +
    'astronomis: belum memuat surge, gelombang, atau observasi.';

  if (masukanStatusPasut) {
    perbaruiStatusPasut(masukanStatusPasut.meter);
  }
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
    teks.textContent =
      `${posisi} · ${fmtStatus(ambangPasut.tinggi - meter)} m di bawah ambang pasang tinggi`;
  } else if (level === 1) {
    teks.textContent =
      `${posisi} · ${fmtStatus(ambangPasut.ekstrem - meter)} m di bawah ambang pasang ekstrem`;
  } else {
    teks.textContent =
      `${posisi} · melampaui ambang pasang ekstrem sebesar ${fmtStatus(meter - ambangPasut.ekstrem)} m`;
  }
}

// Kondisi cuaca terkini; dipakai nanti untuk hujan 3D (langkah 4b).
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
      ? nilai.toLocaleString('id-ID', {
          minimumFractionDigits: desimal,
          maximumFractionDigits: desimal,
        })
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

  const [hasilCuaca, hasilLaut] = await Promise.allSettled([
    ambilJson(urlCuaca),
    ambilJson(urlLaut),
  ]);

  // ---- Cuaca atmosfer ----
  if (hasilCuaca.status === 'fulfilled'
      && Number.isFinite(hasilCuaca.value.current?.temperature_2m)) {
    const c = hasilCuaca.value.current;
    const kode = c.weather_code;

    let kondisi = 'Kondisi tidak tersedia';
    if (kode === 0) kondisi = 'Cerah';
    else if (kode === 1 || kode === 2) kondisi = 'Cerah berawan';
    else if (kode === 3) kondisi = 'Berawan';
    else if (kode === 45 || kode === 48) kondisi = 'Berkabut';
    else if ([51, 53, 55, 56, 57].includes(kode)) kondisi = 'Gerimis';
    else if ([61, 63, 65, 66, 67, 80, 81, 82].includes(kode)) kondisi = 'Hujan';
    else if ([95, 96, 99].includes(kode)) kondisi = 'Badai petir';

    isi('#sadeng-suhu', `${angka(c.temperature_2m)} °C`);
    isi('#sadeng-cuaca', `${kondisi} · ${c.time.slice(11, 16)} WIB`);
    isi('#sadeng-hujan', angka(c.precipitation) !== null ? `${angka(c.precipitation)} mm` : '—');
    isi('#sadeng-lembap', angka(c.relative_humidity_2m, 0) !== null ? `${angka(c.relative_humidity_2m, 0)} %` : '—');
    isi('#sadeng-tekanan', angka(c.pressure_msl) !== null ? `${angka(c.pressure_msl)} hPa` : '—');

    if (Number.isFinite(c.wind_speed_10m)) {
      isi('#sadeng-angin', `${angka(c.wind_speed_10m)} km/j`);
      const arah = Number.isFinite(c.wind_direction_10m)
        ? `dari ${arahMataAngin(c.wind_direction_10m)}` : '';
      const embusan = Number.isFinite(c.wind_gusts_10m)
        ? `embusan ${angka(c.wind_gusts_10m, 0)}` : '';
      isi('#sadeng-angin-detail', [arah, embusan].filter(Boolean).join(' · '));
    } else {
      isi('#sadeng-angin', '—');
      isi('#sadeng-angin-detail', '');
    }

    // Barometric surge (estimasi): ≈ +1 cm per 1 hPa di bawah 1013,25 hPa.
    if (Number.isFinite(c.pressure_msl)) {
      const surgeCm = 1013.25 - c.pressure_msl;
      isi('#sadeng-surge', `${surgeCm > 0 ? '+' : ''}${angka(surgeCm)} cm`);
    } else {
      isi('#sadeng-surge', '—');
    }

    cuacaTerkini = {
      hujanMm: Number.isFinite(c.precipitation) ? c.precipitation : 0,
      kodeCuaca: kode ?? null,
      awanPersen: Number.isFinite(c.cloud_cover) ? c.cloud_cover : 0,
      // Open-Meteo diminta dalam km/j; efek hujan memakai m/s.
      anginMs: Number.isFinite(c.wind_speed_10m) ? c.wind_speed_10m / 3.6 : 0,
      arahAnginDeg: Number.isFinite(c.wind_direction_10m) ? c.wind_direction_10m : 0,
    };
    window.dispatchEvent(new CustomEvent('sadeng:cuaca', { detail: cuacaTerkini }));
  } else {
    isi('#sadeng-suhu', '—');
    isi('#sadeng-cuaca', 'Data cuaca tidak tersedia.');
    for (const id of ['hujan', 'lembap', 'angin', 'tekanan', 'surge']) {
      isi(`#sadeng-${id}`, '—');
    }
    isi('#sadeng-angin-detail', '');
    console.warn('Gagal mengambil cuaca Sadeng:', hasilCuaca.reason);
  }

  // ---- Gelombang (marine API) ----
  const laut = hasilLaut.status === 'fulfilled' ? hasilLaut.value.current : null;
  if (Number.isFinite(laut?.wave_height)) {
    isi('#sadeng-gelombang', `${angka(laut.wave_height, 2)} m`);
    const periode = Number.isFinite(laut.wave_period)
      ? `periode ${angka(laut.wave_period)} s` : '';
    const arah = Number.isFinite(laut.wave_direction)
      ? `dari ${arahMataAngin(laut.wave_direction)}` : '';
    isi('#sadeng-gelombang-detail', [periode, arah].filter(Boolean).join(' · '));
  } else {
    isi('#sadeng-gelombang', '—');
    isi('#sadeng-gelombang-detail', 'tidak tersedia di titik ini');
    if (hasilLaut.status === 'rejected') {
      console.warn('Gagal mengambil data gelombang:', hasilLaut.reason);
    }
  }
}

perbaruiCuacaSadeng();
setInterval(perbaruiCuacaSadeng, 15 * 60 * 1000);
    async function pasangPrediksiSadeng() {
  const panel = document.querySelector('#infoPanel');
  if (!panel) {
    console.error('Panel #infoPanel tidak ditemukan.');
    return;
  }

  const bagian = document.createElement('section');
   bagian.className = 'sadeng-dock';
  bagian.setAttribute('aria-label', 'Kontrol waktu pasut');
  bagian.innerHTML = `
    <div class="sadeng-dock-kepala">
      <h3>Prediksi Pasut Sadeng</h3>

      <form class="sadeng-dock-filter">
        <label>
          Tanggal acuan (WIB)
          <input class="tanggal" id="prediksi-tanggal" name="prediksi-tanggal"
                 type="date" required>
        </label>
        <label>
          Rentang grafik
          <select id="prediksi-rentang" name="prediksi-rentang">
            <option value="harian">Harian</option>
            <option value="belakang">7 hari ke belakang</option>
            <option value="depan">7 hari ke depan</option>
          </select>
        </label>
        <button type="submit" disabled>Tampilkan</button>
      </form>
    </div>

    <p class="rentang" aria-live="polite">Memuat CSV prediksi…</p>

    <svg viewBox="0 0 700 140" role="img"
         aria-label="Grafik prediksi elevasi relatif Sadeng">
      <path d="M45 12 V110 H690" fill="none" stroke="#94a3b8"/>
      <text class="atas" x="2" y="17" fill="white" font-size="10"></text>
      <text class="bawah" x="2" y="112" fill="white" font-size="10"></text>
      <text class="awal" x="45" y="128" fill="white" font-size="10"></text>
      <text class="akhir" x="690" y="128" text-anchor="end"
            fill="white" font-size="10"></text>
      <line class="garis-nol-prediksi" x1="45" x2="690"
            stroke="#34d399" stroke-dasharray="4 3" visibility="hidden"/>
      <path class="kurva" fill="none" stroke="#38bdf8" stroke-width="1.5"/>
      <line class="penanda" y1="12" y2="110" stroke="#fbbf24" visibility="hidden"/>
      <circle class="titik" r="3" fill="#fbbf24" visibility="hidden"/>
    </svg>

    <div class="sadeng-dock-kontrol">
      <button class="putar" type="button" disabled aria-pressed="false">▶ Putar</button>
      <select class="kecepatan" aria-label="Kecepatan putar" disabled>
        <option value="3600000" selected>1 jam/dtk</option>
        <option value="10800000">3 jam/dtk</option>
        <option value="21600000">6 jam/dtk</option>
      </select>
      <button class="sekarang" type="button" disabled>Sekarang</button>
      <input class="slider" id="prediksi-slider" name="prediksi-slider"
             type="range" min="0" step="1" value="0" disabled
             aria-label="Pilih waktu (WIB)">
      <button class="bergulir" type="button" disabled>7 hari dari sekarang</button>
    </div>

    <label>
      <input class="centang-nol-prediksi" type="checkbox" checked>
      Garis 0 m relatif
    </label>
    <p class="status" aria-live="polite"></p>
  `;
  document.body.append(bagian);

  const barDock = document.createElement('div');
  barDock.className = 'dock-bar';
  barDock.innerHTML =
    '<span class="dock-grip" title="Seret untuk memindahkan · klik dua kali untuk mengembalikan">' +
    '⠿ Prediksi Pasut Sadeng</span>' +
    '<button type="button" class="dock-tutup" aria-label="Sembunyikan grafik">✕</button>';
  bagian.prepend(barDock);
  barDock.querySelector('.dock-tutup')
    .addEventListener('click', () => aturTampilan('grafik', false));
  aktifkanGeserDock(bagian, barDock);

  const form = bagian.querySelector('form');
  const tanggal = form.querySelector('.tanggal');
  const pilihan = form.querySelector('select');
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

centangNol.addEventListener('change', () => {
  garisNol.setAttribute('visibility', centangNol.checked ? 'visible' : 'hidden');
});
  const penanda = bagian.querySelector('.penanda');
  const titik = bagian.querySelector('.titik');

  const menit = 60_000;
  const hari = 24 * 60 * menit;
  const offsetWIB = 7 * 60 * menit;

  const formatWaktu = new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  });

  const formatSumbu = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Jakarta',
  });

  const tanggalWIB = ms =>
    new Date(ms + offsetWIB).toISOString().slice(0, 10);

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

    if (data.length < 2 || data.some((d, i) =>
      i > 0 && d.waktuMs <= data[i - 1].waktuMs
    )) {
      throw new Error('CSV perlu minimal dua sampel dengan waktu berurutan.');
    }

    const awalCSV = data[0].waktuMs;
    const akhirCSV = data[data.length - 1].waktuMs;
const tanggalPasut = document.querySelector('#sadeng-tanggal-pasut');
const pasutTinggi = document.querySelector('#sadeng-pasut-tinggi');
const pasutRendah = document.querySelector('#sadeng-pasut-rendah');

const formatHariWIB = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  dateStyle: 'long',
});

const formatJamWIB = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  hour: '2-digit',
  minute: '2-digit',
});

const formatTinggiPasut = new Intl.NumberFormat('id-ID', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

const formatTahunWIB = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
});

function isiKartuHidrografi() {
  let tertinggi = data[0];
  let terendah = data[0];

  for (const sampel of data) {
    if (sampel.elevasiM > tertinggi.elevasiM) tertinggi = sampel;
    if (sampel.elevasiM < terendah.elevasiM) terendah = sampel;
  }

  // Titik terakhir CSV jatuh tepat pada 00.00 WIB tahun berikutnya,
  // sehingga dikurangi 1 ms agar tahun akhir tidak maju.
  const periode =
    `${formatTahunWIB.format(awalCSV)}–${formatTahunWIB.format(akhirCSV - 1)}`;

  const elipsoid = relM =>
    `${formatTinggiPasut.format(tinggiAirElipsoidM(relM))} m elipsoid`;
  const waktu = sampel =>
    `${formatHariWIB.format(sampel.waktuMs)} · ` +
    `${formatJamWIB.format(sampel.waktuMs)} WIB`;
  const isi = (selektor, teks) => {
    document.querySelector(selektor).textContent = teks;
  };

  isi('#sadeng-hidro-periode', periode);
    isi('#sadeng-hidro-acuan',
    `${tideZeroEllipsoidM === TIDE_ZERO_DEFAULT_M ? 'acuan awal' : 'offset manual'} ` +
    `${formatTinggiPasut.format(tideZeroEllipsoidM)} m`);
  isi('#sadeng-hidro-msl', `0,000 m relatif · ${elipsoid(0)}`);
  isi('#sadeng-hidro-tinggi', `${formatTinggiPasut.format(tertinggi.elevasiM)} m`);
  isi('#sadeng-hidro-tinggi-detail',
    `${elipsoid(tertinggi.elevasiM)} · ${waktu(tertinggi)}`);
  isi('#sadeng-hidro-rendah', `${formatTinggiPasut.format(terendah.elevasiM)} m`);
  isi('#sadeng-hidro-rendah-detail',
    `${elipsoid(terendah.elevasiM)} · ${waktu(terendah)}`);
}

isiKartuHidrografi();
const satuHariMs = 24 * 60 * 60 * 1000;
const offsetWibMs = 7 * 60 * 60 * 1000;
let hariPasutTerakhir;

function perbaruiPasutHariIni() {
  const awalHariWIB =
    Math.floor((Date.now() + offsetWibMs) / satuHariMs) * satuHariMs -
    offsetWibMs;

  if (awalHariWIB === hariPasutTerakhir) return;
  hariPasutTerakhir = awalHariWIB;

  const akhirHariWIB = awalHariWIB + satuHariMs;
  const tanggal = formatHariWIB.format(awalHariWIB);

  if (awalHariWIB < awalCSV || akhirHariWIB > akhirCSV) {
    tanggalPasut.textContent = `${tanggal} · cakupan CSV tidak lengkap`;
    pasutTinggi.textContent = '—';
    pasutRendah.textContent = '—';
    return;
  }

  const sampelHariIni = data.filter(({ waktuMs, elevasiM }) =>
    waktuMs >= awalHariWIB &&
    waktuMs < akhirHariWIB &&
    Number.isFinite(elevasiM)
  );

  if (!sampelHariIni.length) {
    tanggalPasut.textContent = `${tanggal} · prediksi tidak tersedia`;
    pasutTinggi.textContent = '—';
    pasutRendah.textContent = '—';
    return;
  }

  let tertinggi = sampelHariIni[0];
  let terendah = sampelHariIni[0];

  for (const sampel of sampelHariIni) {
    if (sampel.elevasiM > tertinggi.elevasiM) tertinggi = sampel;
    if (sampel.elevasiM < terendah.elevasiM) terendah = sampel;
  }

  const labelEkstrem = sampel =>
    `${formatTinggiPasut.format(sampel.elevasiM)} m · ` +
    `${formatJamWIB.format(sampel.waktuMs)} WIB`;

  tanggalPasut.textContent = `${tanggal} · sampel setiap 10 menit`;
  pasutTinggi.textContent = labelEkstrem(tertinggi);
  pasutRendah.textContent = labelEkstrem(terendah);
}

perbaruiPasutHariIni();
setInterval(perbaruiPasutHariIni, 60 * 1000);

// ===== Grafik batang "Pasang surut harian" =====
// Datum garis putus-putus diambil dari ekstrem seluruh prediksi CSV
// (meter relatif MSL). Ganti nilainya bila Anda punya HHWL/LLWL sendiri.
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
  const awalHari =
    Math.floor((sekarang + offsetWibMs) / satuHariMs) * satuHariMs - offsetWibMs;
  const akhirHari = awalHari + satuHariMs;

  if (awalHari < awalCSV || akhirHari > akhirCSV) {
    svg.replaceChildren();
    return;
  }

  if (!datumBatang) datumBatang = hitungDatumBatang();

  // Saring sampel hari ini hanya sekali per hari.
  if (cacheBatang.awal !== awalHari) {
    const sampel = data.filter(d => d.waktuMs >= awalHari && d.waktuMs < akhirHari);
    if (!sampel.length) {
      svg.replaceChildren();
      return;
    }
    let tinggi = sampel[0];
    let rendah = sampel[0];
    for (const s of sampel) {
      if (s.elevasiM > tinggi.elevasiM) tinggi = s;
      if (s.elevasiM < rendah.elevasiM) rendah = s;
    }
    cacheBatang = { awal: awalHari, tinggi, rendah, sampel };
  }

  const { tinggi, rendah, sampel } = cacheBatang;

  // Elevasi saat ini: interpolasi linear antara dua sampel terdekat.
  let sebelum = sampel[0];
  let sesudah = sampel[sampel.length - 1];
  for (const s of sampel) {
    if (s.waktuMs <= sekarang) sebelum = s;
    else { sesudah = s; break; }
  }
  const selang = sesudah.waktuMs - sebelum.waktuMs;
  const sekarangM = selang > 0
    ? sebelum.elevasiM +
      ((sekarang - sebelum.waktuMs) / selang) * (sesudah.elevasiM - sebelum.elevasiM)
    : sebelum.elevasiM;

  // Skala: area gambar x 36–232, y 14–176.
  const { hhwl, msl, llwl } = datumBatang;
  const vMin = Math.min(llwl, rendah.elevasiM) - 0.25;
  const vMaks = Math.max(hhwl, tinggi.elevasiM) + 0.25;
  const y = v => 176 - 162 * (v - vMin) / (vMaks - vMin);
  const kiri = 36;
  const kanan = 232;

  // Garis sumbu Y tiap 0,5 m.
  let sumbu = '';
  for (let v = Math.ceil(vMin * 2) / 2; v <= vMaks; v += 0.5) {
    sumbu += `
      <line x1="${kiri}" x2="${kanan}" y1="${y(v)}" y2="${y(v)}"
            stroke="#ffffff" stroke-opacity="0.07"/>
      <text x="${kiri - 5}" y="${y(v) + 3}" text-anchor="end"
            fill="#afc2d3" font-size="9">${formatBatang.format(v)}</text>`;
  }

  const garisDatum = (nilai, nama) => `
    <line x1="${kiri}" x2="${kanan}" y1="${y(nilai)}" y2="${y(nilai)}"
          stroke="#d5dde8" stroke-opacity="0.65" stroke-dasharray="5 4"/>
    <text x="${kanan + 5}" y="${y(nilai) + 3}" fill="#d5dde8"
          font-size="9" font-weight="700">${nama} ${formatBatang.format(nilai)}</text>`;

  const batang = (nilai, x, id) => `
    <rect x="${x}" y="${y(nilai)}" width="46" height="${176 - y(nilai)}" rx="7"
          fill="url(#${id})"/>
    <text x="${x + 23}" y="${y(nilai) + 14}" text-anchor="middle"
          fill="#ffffff" font-size="10" font-weight="700"
          stroke="#00000055" stroke-width="2" paint-order="stroke">
      ${formatBatang.format(nilai)}</text>`;

  const yKini = y(sekarangM);

  svg.innerHTML = `
    <defs>
      <linearGradient id="grad-tinggi" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#6fd6ff"/><stop offset="1" stop-color="#2563eb"/>
      </linearGradient>
      <linearGradient id="grad-rendah" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#ffe08a"/><stop offset="1" stop-color="#d99a00"/>
      </linearGradient>
    </defs>
    ${sumbu}
    ${batang(tinggi.elevasiM, 62, 'grad-tinggi')}
    ${batang(rendah.elevasiM, 140, 'grad-rendah')}
    ${garisDatum(hhwl, 'HHWL')}
    ${garisDatum(msl, 'MSL')}
    ${garisDatum(llwl, 'LLWL')}
    <line x1="${kiri}" x2="${kanan}" y1="${yKini}" y2="${yKini}"
          stroke="#ff4d6d" stroke-width="2"/>
    <rect x="${kanan + 2}" y="${yKini - 9}" width="64" height="18" rx="5"
          fill="#ff4d6d"/>
    <text x="${kanan + 34}" y="${yKini + 4}" text-anchor="middle"
          fill="#ffffff" font-size="10" font-weight="700">
      ${formatBatang.format(sekarangM)} m</text>`;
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

    // Cari sampel pertama pada atau setelah waktu yang diminta.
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

    const posisiX = ms =>
      45 + 645 * (ms - awalGrafik) / (akhirGrafik - awalGrafik);

    const posisiY = meter =>
      110 - 98 * (meter - minimum) / (maksimum - minimum);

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

  status.textContent =
    `${formatWaktu.format(ms)} WIB · ${meter.toFixed(3)} m relatif · ` +
       `Tinggi simulasi: ${tinggiAirM.toFixed(3)} m (elipsoid, ` +
    `${tideZeroEllipsoidM === TIDE_ZERO_DEFAULT_M ? 'acuan sementara' : 'offset manual'})`;

  tinggiAirTampilM = tinggiAirM;
  permukaanAirSadeng.show = true;
  viewer.scene.requestRender();
}

    function gambarJendela(mulai, batas) {
      if (!Number.isFinite(mulai) || mulai < awalCSV || batas > akhirCSV) {
        info.textContent = 'Rentang ini di luar cakupan CSV. Pilih tanggal lain.';
        return false;
      }

      awalGrafik = mulai;
      akhirGrafik = batas;

      // Ambil hanya sampel dalam jendela yang akan digambar.
      const sampel = [
        { waktuMs: mulai, elevasiM: elevasiPada(mulai) },
        ...data.slice(indeksPada(mulai + 1), indeksPada(batas)),
        { waktuMs: batas, elevasiM: elevasiPada(batas) },
      ];

      const nilai = sampel.map(d => d.elevasiM);
     minimum = Math.min(0, ...nilai);
maksimum = Math.max(0, ...nilai, minimum + 0.01);

const yNol = posisiY(0);
garisNol.setAttribute('y1', yNol);
garisNol.setAttribute('y2', yNol);
garisNol.setAttribute('visibility', centangNol.checked ? 'visible' : 'hidden');

      bagian.querySelector('.atas').textContent = `${maksimum.toFixed(2)} m`;
      bagian.querySelector('.bawah').textContent = `${minimum.toFixed(2)} m`;
      bagian.querySelector('.awal').textContent = formatSumbu.format(mulai);
      bagian.querySelector('.akhir').textContent = formatSumbu.format(batas);

      kurva.setAttribute('d', sampel.map((d, i) =>
        `${i === 0 ? 'M' : 'L'} ${posisiX(d.waktuMs)} ${posisiY(d.elevasiM)}`
      ).join(' '));

      info.textContent = `${formatWaktu.format(mulai)} → ${formatWaktu.format(batas)} WIB`;
      slider.max = (batas - mulai) / menit;
      slider.disabled = false;
      tampilkanWaktu(mulai);
      return true;
    }

    function gambarRentang() {
      const tengahMalam = Date.parse(`${tanggal.value}T00:00:00+07:00`);

      if (pilihan.value === 'belakang') {
        return gambarJendela(tengahMalam - 7 * hari, tengahMalam);
      }
      if (pilihan.value === 'depan') {
        return gambarJendela(tengahMalam + hari, tengahMalam + 8 * hari);
      }
      return gambarJendela(tengahMalam, tengahMalam + hari);
    }

    function hentikanPutar() {
      if (animasiId !== null) cancelAnimationFrame(animasiId);
      animasiId = null;
      terakhirTs = null;
      tombolPutar.textContent = '▶ Putar';
      tombolPutar.setAttribute('aria-pressed', 'false');
      status.setAttribute('aria-live', 'polite');
    }

    function langkahPutar(ts) {
      if (viewer.isDestroyed()) {
        hentikanPutar();
        return;
      }

      if (terakhirTs === null) terakhirTs = ts;
      // Batasi lompatan waktu (mis. setelah tab kembali aktif).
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
      tombolBergulir.textContent = '7 hari dari sekarang';
    }

    function perbaruiOtomatis() {
      const sekarang = Math.floor(Date.now() / menit) * menit;

      if (modeOtomatis === 'bergulir') {
        if (!gambarJendela(sekarang, sekarang + 7 * hari)) {
          jeda();
          info.textContent = 'CSV belum mencakup tujuh hari penuh dari sekarang.';
          return;
        }
        tombolBergulir.textContent = 'Jeda 7 hari';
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

      jeda(); // hentikan mode "Sekarang" / "7 hari" bila aktif
      const posisi = awalGrafik + Number(slider.value) * menit;
      waktuPutar = posisi >= akhirGrafik - menit ? awalGrafik : posisi;

      tombolPutar.textContent = '⏸ Jeda';
      tombolPutar.setAttribute('aria-pressed', 'true');
      status.setAttribute('aria-live', 'off'); // cegah pembaca layar membacakan tiap frame
      animasiId = requestAnimationFrame(langkahPutar);
    });

    // Mode otomatis: ikuti waktu nyata ("Sekarang") atau jendela 7 hari bergulir.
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
        // Klik atau geser pada grafik untuk memilih waktu.
    const grafikPrediksi = bagian.querySelector('svg');
    grafikPrediksi.style.touchAction = 'none';
    grafikPrediksi.style.cursor = 'crosshair';

    function waktuDariPointer(event) {
      const kotak = grafikPrediksi.getBoundingClientRect();
      // viewBox grafik: lebar 340; area kurva dari x = 45 sampai 330.
        const x = (event.clientX - kotak.left) * (700 / kotak.width);
      const fraksi = Math.min(1, Math.max(0, (x - 45) / 645));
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
      if (grafikPrediksi.hasPointerCapture(event.pointerId)) {
        pilihDariGrafik(event);
      }
    });

  
    // Acuan tinggi diubah di panel "Acuan tinggi air": gambar ulang air.
    pendengarAcuanTinggi.push(() => {
      isiKartuHidrografi();
      if (Number.isFinite(awalGrafik)) {
        tampilkanWaktu(awalGrafik + Number(slider.value) * menit);
      }
    });

    tanggal.value = tanggalWIB(Date.now());
    tampilkan.disabled = false;
    tombolSekarang.disabled = false;
    tombolBergulir.disabled = false;
    tombolPutar.disabled = false;
    kecepatan.disabled = false;
    gambarRentang();
  } catch (error) {
    info.textContent = `Prediksi gagal dimuat. ${error.message}`;
    console.error(error);
  }
}

async function pasangPrediksiDanInformasiSadeng() {
  await pasangPrediksiSadeng();

  const panelKiri = document.querySelector('#infoPanel');

  if (!panelKiri) {
    console.warn('Panel #infoPanel tidak ditemukan.');
    return;
  }

  panelKiri.insertAdjacentHTML('beforeend', `
    <section class="sadeng-tools" aria-labelledby="sadeng-tools-title">
      <h2 id="sadeng-tools-title">Tools</h2>

      <details>
        <summary>Tim</summary>
        <div class="sadeng-tools-body">
          <h3>Dibuat oleh</h3>
          <ul class="sadeng-team">
            <li>Muhammad Raditya <span>23/512779/TK/56354</span></li>
            <li>Primastuti Diah Kusuma <span>23/515459/TK/56671</span></li>
            <li>Nurul Farah Amira <span>23/516777/TK/56812</span></li>
            <li>Isabel Venaranda Yuriesya <span>23/522747/TK/57741</span></li>
            <li>Revando Dimas Hendry <span>23/522947/TK/57777</span></li>
          </ul>

          <h3>Dosen pembimbing</h3>
          <p>Ir. Abdul Basith, S.T., M.Si., Ph.D.</p>
        </div>
      </details>

      <details>
        <summary>Informasi</summary>
        <div class="sadeng-tools-body">
          <details>
            <summary>Data pasut</summary>
            <p>
              Observasi berasal dari sensor tekanan PRS stasiun Sadeng
              (kode IOC <code>sade</code>) tahun 2014, dengan interval
              pengolahan satu jam. Jam tanpa observasi dipertahankan
              sebagai data kosong. Grafik historis menggunakan UTC.
            </p>
            <p>
              <a href="https://www.ioc-sealevelmonitoring.org/station.php?code=sade"
                 target="_blank" rel="noopener noreferrer">Metadata stasiun IOC</a>
            </p>
          </details>

          <details>
            <summary>T_TIDE 2014 dan evaluasi</summary>
            <p>
              Konstanta harmonik diperoleh dari analisis observasi 2014.
              Formzahl dihitung dari amplitudo K1, O1, M2, dan S2.
              RMSE, MAE, dan bias pada ringkasan menilai rekonstruksi
              terhadap pasangan data 2014 yang tersedia.
            </p>
          </details>

          <details>
            <summary>Prediksi dan visualisasi air 3D</summary>
            <p>
              Grafik prediksi menggunakan WIB dan menampilkan tinggi relatif.
              Bidang air mengikuti waktu aktif pada grafik. Untuk simulasi,
              tinggi bidang air terhadap elipsoid WGS 84 dihitung sebagai
              25,18 m ditambah prediksi relatif.
            </p>
          </details>

          <details>
            <summary>Terrain dan acuan vertikal</summary>
            <p>
              Terrain berasal dari DEMNAS yang dikonversi ke tinggi elipsoid
              menggunakan undulasi EGM2008. Bidang air dibatasi oleh cakupan
              raster. Acuan simulasi 25,18 m masih bersifat sementara.
              Chart datum Sadeng dan ikatan nol PRS ke elipsoid belum diverifikasi.
            </p>
          </details>

          <details>
            <summary>Kontur dan jalan</summary>
            <p>
              Kontur dibuat dari DEMNAS dengan interval 5 m dan garis indeks
              tiap 25 m. Nilainya tinggi di atas geoid EGM2008 (≈ MSL),
              disederhanakan untuk tampilan web.
            </p>
            <p>
              Garis tengah jalan: © Overture Maps Foundation. Lebar poligon
              adalah asumsi per kelas jalan yang dikalibrasi dari ortofoto,
              bukan lebar terukur.
            </p>
          </details>

          <details>
            <summary>Bangunan (Overture Maps)</summary>
            <p>
              Bentuk bangunan: © Overture Maps Foundation, dipotong ke
              area ortofoto. Data di area ini tidak memuat tinggi atau
              jumlah lantai, sehingga semua bangunan ditampilkan dengan
              tinggi asumsi 5 m dari titik tanah terendahnya. Tinggi itu
              bukan hasil pengukuran.
            </p>
            <p>
              <a href="https://overturemaps.org"
                 target="_blank" rel="noopener noreferrer">Overture Maps Foundation</a>
            </p>
          </details>

          <details>
            <summary>Cakupan dan batas penggunaan</summary>
            <p>
              Prediksi harmonik menunjukkan variasi pasut berdasarkan
              data 2014 dan belum divalidasi dengan pengamatan terkini.
              Batas biru menunjukkan perpotongan bidang air simulasi
              dengan terrain. Tampilan ini digunakan untuk demonstrasi
              dan interpretasi visual pasut.
            </p>
          </details>
        </div>
      </details>
    </section>
  `);
}

pasangPrediksiDanInformasiSadeng().catch(error => {
  console.error('Gagal memasang panel prediksi atau informasi Sadeng:', error);
});

async function pasangRingkasanSadeng() {
  const panel = document.querySelector('#infoPanel');
  if (!panel) return;

  const bagian = document.createElement('section');
  const judul = document.createElement('summary');
  const isi = document.createElement('div');

  judul.textContent = 'Ringkasan Pasut Sadeng · T_TIDE 2014';
  isi.textContent = 'Memuat ringkasan pasut…';
  const detail = document.createElement('details');
  detail.className = 'acc';
  isi.className = 'acc-body';
  detail.append(judul, isi);
  bagian.append(detail);
  bagian.classList.add('ringkasan-pasut');

const bagianHistoris = panel.querySelector('#grafik-pasut')?.closest('section');

if (bagianHistoris?.parentElement === panel) {
  bagianHistoris.after(bagian);
} else {
  panel.append(bagian);
}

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
        ? nilai.toLocaleString('id-ID', {
            minimumFractionDigits: desimal,
            maximumFractionDigits: desimal,
          })
        : '—';

    isi.replaceChildren();

    const daftar = document.createElement('dl');
    const baris = [
      ['Formzahl', angka(data.formzahl, 5)],
      ['Tipe pasut', 'Campuran condong harian ganda'],
      ['RMSE rekonstruksi 2014', `${angka(data.rmseRekonstruksiM)} m`],
      ['MAE rekonstruksi 2014', `${angka(data.maeRekonstruksiM)} m`],
      ['Rata-rata PRS 2014', `${angka(data.rataRataPrsM)} m`],
      ['Maksimum teramati 2014', `${angka(data.maksimumTeramatiM)} m`],
      ['Minimum teramati 2014', `${angka(data.minimumTeramatiM)} m`],
      ['Chart datum Sadeng', data.statusChartDatum ?? 'Belum terverifikasi'],
    ];

    if (Number.isFinite(data.biasRekonstruksiM)) {
      baris.splice(4, 0, ['Bias (observasi − rekonstruksi)',
        `${angka(data.biasRekonstruksiM)} m`]);
    }

    for (const [label, nilai] of baris) {
      const nama = document.createElement('dt');
      const isiNilai = document.createElement('dd');
      nama.textContent = label;
      isiNilai.textContent = nilai;
      daftar.append(nama, isiNilai);
    }

    const tabel = document.createElement('table');
    tabel.innerHTML = `
      <thead>
        <tr><th>Komponen</th><th>Amplitudo (m)</th><th>Fase Greenwich (°)</th></tr>
      </thead>
      <tbody></tbody>
    `;

    const badan = tabel.querySelector('tbody');
    for (const nama of ['M2', 'S2', 'K1', 'O1']) {
      const komponen = data.komponen.find(item => item.nama === nama);
      if (!komponen) continue;

      const barisTabel = badan.insertRow();
      barisTabel.insertCell().textContent = nama;
      barisTabel.insertCell().textContent = angka(komponen.amplitudoM);
      barisTabel.insertCell().textContent = angka(komponen.faseGreenwichDerajat, 2);
    }

    isi.append(daftar, tabel);
  } catch (error) {
    isi.textContent = `Ringkasan pasut gagal dimuat (${error.message}).`;
    console.error(error);
  }
}

pasangRingkasanSadeng();

async function cekTinggiTerrainSadeng() {
  const titikUji = [
    { titik: 1, bujur: 110.78036825, lintang: -8.16867511, demnasM: 134.725 },
    { titik: 2, bujur: 110.79366514, lintang: -8.17676871, demnasM: 104.865 },
    { titik: 3, bujur: 110.80816071, lintang: -8.19377269, demnasM: 58.624 },
  ];

  const terrain = await CesiumTerrainProvider.fromIonAssetId(TERRAIN_ASSET_ID);
  const posisi = titikUji.map(({ bujur, lintang }) =>
    Cartographic.fromDegrees(bujur, lintang),
  );

  const sampel = await sampleTerrainMostDetailed(terrain, posisi);

  console.table(titikUji.map((titik, i) => {
    const tinggi = sampel[i].height;
    const tersedia = Number.isFinite(tinggi);

    return {
      ...titik,
      cesiumElipsoidM: tersedia ? Number(tinggi.toFixed(3)) : 'Tidak tersedia',
      selisihM: tersedia ? Number((tinggi - titik.demnasM).toFixed(3)) : '—',
    };
  }));
}

cekTinggiTerrainSadeng().catch(error => {
  console.error('Gagal membaca tinggi terrain Sadeng:', error);
});

// ======================================================
// TOMBOL TAMPILAN: sembunyikan/munculkan panel kiri, grafik, panel kanan
// ======================================================
const layarSempit = () => window.matchMedia('(max-width: 1100px)').matches;

function aturTampilan(nama, tampil, { simpan = true } = {}) {
  document.body.classList.toggle(`sembunyi-${nama}`, !tampil);
  document
    .querySelector(`#toolbar-tampilan [data-nama="${nama}"]`)
    ?.setAttribute('aria-pressed', String(tampil));

  // Layar sempit: buka satu panel, tutup yang lain agar tidak tabrakan.
  if (tampil && layarSempit()) {
    for (const lain of ['kiri', 'grafik', 'kanan']) {
      if (lain !== nama) aturTampilan(lain, false, { simpan: false });
    }
  }

  if (!simpan || layarSempit()) return;
  try {
    localStorage.setItem(`sadeng-tampil-${nama}`, tampil ? '1' : '0');
  } catch {
    // penyimpanan tidak tersedia: abaikan
  }
}

function aktifkanGeserDock(dock, pegangan) {
  let awal = null;

  pegangan.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const r = dock.getBoundingClientRect();
    awal = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    dock.style.left = `${r.left}px`;
    dock.style.top = `${r.top}px`;
    dock.style.bottom = 'auto';
    dock.style.transform = 'none';
    pegangan.setPointerCapture(e.pointerId);
    dock.classList.add('digeser');
  });

  pegangan.addEventListener('pointermove', (e) => {
    if (!awal) return;
    const x = Math.min(Math.max(e.clientX - awal.dx, 80 - dock.offsetWidth), innerWidth - 80);
    const y = Math.min(Math.max(e.clientY - awal.dy, 0), innerHeight - 40);
    dock.style.left = `${x}px`;
    dock.style.top = `${y}px`;
  });

  const selesai = () => {
    awal = null;
    dock.classList.remove('digeser');
  };
  pegangan.addEventListener('pointerup', selesai);
  pegangan.addEventListener('pointercancel', selesai);

  pegangan.addEventListener('dblclick', () => {
    dock.style.left = '';
    dock.style.top = '';
    dock.style.bottom = '';
    dock.style.transform = '';
  });
}

(function pasangToolbarTampilan() {
  const daftar = [
    { nama: 'kiri', ikon: '☰', label: 'Panel' },
    { nama: 'grafik', ikon: '📈', label: 'Grafik' },
    { nama: 'kanan', ikon: '🌦', label: 'Info' },
  ];

  const bar = document.createElement('div');
  bar.id = 'toolbar-tampilan';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Tampilkan atau sembunyikan panel');

  for (const { nama, ikon, label } of daftar) {
    const tombol = document.createElement('button');
    tombol.type = 'button';
    tombol.dataset.nama = nama;
    tombol.textContent = `${ikon} ${label}`;
    tombol.setAttribute('aria-pressed', 'true');
    tombol.addEventListener('click', () => {
      const tampil = tombol.getAttribute('aria-pressed') !== 'true';
      aturTampilan(nama, tampil);
    });
    bar.append(tombol);
  }
  document.body.append(bar);

     for (const { nama } of daftar) {
    // HP: awali dengan peta bersih; pengguna membuka panel lewat toolbar.
    if (layarSempit()) {
      aturTampilan(nama, false, { simpan: false });
      continue;
    }
    let tersimpan = null;
    try {
      tersimpan = localStorage.getItem(`sadeng-tampil-${nama}`);
    } catch {
      tersimpan = null;
    }
    aturTampilan(nama, tersimpan !== '0');
  }
})();