import './style.css';
import 'cesium/Build/Cesium/Widgets/widgets.css';

import {
  Viewer,
  ImageryLayer,
  OpenStreetMapImageryProvider,
  ArcGisMapServerImageryProvider,
  Cartesian3,
  Color,
  Ion,
  CesiumTerrainProvider,
  IonImageryProvider,
  Math as CesiumMath,
  Cartographic,
  sampleTerrainMostDetailed,
} from 'cesium';

// ======================================================
// 1. KONFIGURASI
// ======================================================

const TIDE_ZERO_ELLIPSOID_M = 25.18; // Acuan sementara untuk simulasi

function tinggiAirElipsoidM(prediksiRelM) {
  return TIDE_ZERO_ELLIPSOID_M + prediksiRelM;
}
const TERRAIN_ASSET_ID = 6110338;
const ORTHOPHOTO_ASSET_ID = 6110740;

Ion.defaultAccessToken = import.meta.env.VITE_CESIUM_ION_TOKEN;

const longitude = 110.7979833;
const latitude = -8.1901944;

// ======================================================
// 2. PANEL DASHBOARD
// ======================================================

document.querySelector('#app').innerHTML = `
  <div id="cesiumContainer"></div>

  <aside id="infoPanel">
    <h1>Sadeng Tide 3D</h1>
    <p>Pelabuhan Sadeng, Gunungkidul</p>

    <p class="status">
      Acuan tinggi belum diverifikasi
    </p>

    <label for="basemapSelect">Peta dasar</label>

    <select id="basemapSelect">
      <option value="osm">OpenStreetMap</option>
      <option value="esri">Citra Esri</option>
    </select>

    <p id="basemapStatus" role="status"></p>

    <p id="terrainStatus" role="status">
      Terrain belum dimuat.
    </p>

    <hr>

    <label>
      <input type="checkbox" id="orthoToggle" disabled>
      Tampilkan ortofoto
    </label>

    <label for="orthoOpacity">Kepekatan ortofoto</label>

    <input
      type="range"
      id="orthoOpacity"
      min="0"
      max="1"
      step="0.05"
      value="1"
      disabled
    >

    <p id="orthoStatus" role="status">
      Foto udara belum dimuat.
    </p>
  </aside>
`;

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
    height: tinggiAirElipsoidM(0),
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
// 9. MENJALANKAN PEMUATAN DATA
// ======================================================

loadTerrain();
loadOrthophoto();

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
  <hr>
  <h3>Pasut Historis Sadeng · 2014</h3>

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
      <small>Open-Meteo · estimasi model cuaca</small>
    </section>

    <section class="sadeng-kartu">
      <h2>Prediksi pasut hari ini</h2>
      <p id="sadeng-tanggal-pasut">Memuat prediksi…</p>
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
      <h2>Peringatan sensor pasut</h2>
      <p class="sadeng-status-prs">Data PRS terkini tidak tersedia</p>
      <small>Deteksi spike menunggu observasi PRS terbaru.</small>
    </section>
  </aside>
`);

async function perbaruiCuacaSadeng() {
  const suhu = document.querySelector('#sadeng-suhu');
  const cuaca = document.querySelector('#sadeng-cuaca');

  try {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.search = new URLSearchParams({
      latitude: '-8.190194444',
      longitude: '110.7979833',
      current: 'temperature_2m,weather_code',
      timezone: 'Asia/Jakarta',
    });

    const respons = await fetch(url);
    if (!respons.ok) throw new Error(`HTTP ${respons.status}`);

    const { current } = await respons.json();
    if (!Number.isFinite(current?.temperature_2m)) {
      throw new Error('Suhu tidak tersedia');
    }

    const kode = current.weather_code;
    let kondisi = 'Kondisi tidak tersedia';
    if (kode === 0) kondisi = 'Cerah';
    else if (kode === 1 || kode === 2) kondisi = 'Cerah berawan';
    else if (kode === 3) kondisi = 'Berawan';
    else if (kode === 45 || kode === 48) kondisi = 'Berkabut';
    else if ([51, 53, 55, 56, 57].includes(kode)) kondisi = 'Gerimis';
    else if ([61, 63, 65, 66, 67, 80, 81, 82].includes(kode)) kondisi = 'Hujan';
    else if ([95, 96, 99].includes(kode)) kondisi = 'Badai petir';

    suhu.textContent = `${current.temperature_2m.toLocaleString('id-ID')} °C`;
    cuaca.textContent = `${kondisi} · ${current.time.slice(11, 16)} WIB`;
  } catch (error) {
    suhu.textContent = '—';
    cuaca.textContent = 'Data cuaca tidak tersedia.';
    console.warn('Gagal mengambil cuaca Sadeng:', error);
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
  bagian.innerHTML = `
    <hr>
    <h3>Prediksi Pasut Sadeng</h3>
    <p>Prediksi harmonik berbasis data 2014.
       Belum divalidasi dengan pengamatan terkini.</p>

    <form>
      <label>
        Tanggal acuan (WIB)
        <input class="tanggal" type="date" required>
      </label>
      <label>
        Rentang grafik
        <select>
          <option value="harian">Harian</option>
          <option value="belakang">7 hari ke belakang</option>
          <option value="depan">7 hari ke depan</option>
        </select>
      </label>
      <button type="submit" disabled>Tampilkan</button>
    </form>

    <p class="rentang" aria-live="polite">Memuat CSV prediksi…</p>
<label>
  <input class="centang-nol-prediksi" type="checkbox" checked>
  Garis 0 m relatif
</label>
    <svg viewBox="0 0 340 140" width="100%" role="img"
         aria-label="Grafik prediksi elevasi relatif Sadeng">
      <path d="M45 12 V110 H330" fill="none" stroke="#94a3b8"/>
      <text class="atas" x="2" y="17" fill="white" font-size="9"></text>
      <text class="bawah" x="2" y="112" fill="white" font-size="9"></text>
      <text class="awal" x="45" y="128" fill="white" font-size="10"></text>
      <text class="akhir" x="330" y="128" text-anchor="end"
            fill="white" font-size="10"></text>
      <line class="garis-nol-prediksi" x1="45" x2="330"
      stroke="#34d399" stroke-dasharray="4 3" visibility="hidden"/>
            <path class="kurva" fill="none" stroke="#38bdf8" stroke-width="1.5"/>
      <line class="penanda" y1="12" y2="110" stroke="#fbbf24" visibility="hidden"/>
      <circle class="titik" r="3" fill="#fbbf24" visibility="hidden"/>
    </svg>

    <label>
      Pilih waktu (WIB)
      <input class="slider" type="range" min="0" step="1"
             value="0" style="width:100%" disabled>
    </label>
    <button class="sekarang" type="button" disabled>Sekarang</button>
    <button class="bergulir" type="button" disabled>7 hari dari sekarang</button>
    <p class="status" aria-live="polite"></p>
  `;
  panel.append(bagian);

  const form = bagian.querySelector('form');
  const tanggal = form.querySelector('.tanggal');
  const pilihan = form.querySelector('select');
  const tampilkan = form.querySelector('button');
  const slider = bagian.querySelector('.slider');
  const tombolSekarang = bagian.querySelector('.sekarang');
  const tombolBergulir = bagian.querySelector('.bergulir');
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
    let awalGrafik;
    let akhirGrafik;
    let minimum;
    let maksimum;
    let timer = null;
    let modeOtomatis = null;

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
      45 + 285 * (ms - awalGrafik) / (akhirGrafik - awalGrafik);

    const posisiY = meter =>
      110 - 98 * (meter - minimum) / (maksimum - minimum);

    function tampilkanWaktu(ms) {
  const meter = elevasiPada(ms);
  const tinggiAirM = tinggiAirElipsoidM(meter);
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
    `Tinggi simulasi: ${tinggiAirM.toFixed(3)} m (elipsoid, acuan sementara)`;

  permukaanAirSadeng.polygon.height = tinggiAirM;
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

    function jeda() {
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

    form.addEventListener('submit', event => {
      event.preventDefault();
      jeda();
      gambarRentang();
    });

    slider.addEventListener('input', () => {
      jeda();
      tampilkanWaktu(awalGrafik + Number(slider.value) * menit);
    });

    tombolSekarang.addEventListener('click', () => pilihModeOtomatis('harian'));
    tombolBergulir.addEventListener('click', () => pilihModeOtomatis('bergulir'));

    tanggal.value = tanggalWIB(Date.now());
    tampilkan.disabled = false;
    tombolSekarang.disabled = false;
    tombolBergulir.disabled = false;
    gambarRentang();
  } catch (error) {
    info.textContent = `Prediksi gagal dimuat. ${error.message}`;
    console.error(error);
  }
}

async function pasangPrediksiDanInformasiSadeng() {
  await pasangPrediksiSadeng();

  const judulPrediksi = [...document.querySelectorAll('h2, h3, h4')]
    .find(judul => judul.textContent.trim() === 'Prediksi Pasut Sadeng');

  const bagianPrediksi = judulPrediksi?.closest('section');

  if (!bagianPrediksi) {
    console.warn('Bagian Prediksi Pasut Sadeng tidak ditemukan.');
    return;
  }

  bagianPrediksi.insertAdjacentHTML('afterend', `
    <section class="sadeng-tools" aria-labelledby="sadeng-tools-title">
      <h2 id="sadeng-tools-title">Tools</h2>

      <details open>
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

      <details open>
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
  const judul = document.createElement('h3');
  const isi = document.createElement('div');

  judul.textContent = 'Ringkasan Pasut Sadeng · T_TIDE 2014';
  isi.textContent = 'Memuat ringkasan pasut…';
  bagian.append(document.createElement('hr'), judul, isi);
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