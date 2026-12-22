const DATA_UJI_AKURASI = [
  { waktu: '12.00', dhMsl: 3.2094, dhNol: 3.906, offset: 0.697, palem: 1.305, pred: 0.435, predNol: 1.132, selisih: 0.173 },
  { waktu: '12.30', dhMsl: 3.2094, dhNol: 3.906, offset: 0.697, palem: 1.153, pred: 0.340, predNol: 1.037, selisih: 0.116 },
  { waktu: '13.00', dhMsl: 3.2094, dhNol: 3.906, offset: 0.697, palem: 1.000, pred: 0.229, predNol: 0.926, selisih: 0.074 },
  { waktu: '13.30', dhMsl: 3.2094, dhNol: 3.906, offset: 0.697, palem: 0.857, pred: 0.111, predNol: 0.808, selisih: 0.049 },
  { waktu: '14.00', dhMsl: 3.2094, dhNol: 3.906, offset: 0.697, palem: 0.761, pred: -0.004, predNol: 0.693, selisih: 0.068 },
  { waktu: '14.30', dhMsl: 3.2094, dhNol: 3.906, offset: 0.697, palem: 0.650, pred: -0.107, predNol: 0.590, selisih: 0.060 },
  { waktu: '15.00', dhMsl: 3.2094, dhNol: 3.906, offset: 0.697, palem: 0.600, pred: -0.188, predNol: 0.509, selisih: 0.091 },
];

const SUM_SELISIH_LABEL = '0,631';

function hitungRmse() {
  const sumSq = DATA_UJI_AKURASI.reduce((acc, d) => acc + d.selisih * d.selisih, 0);
  return Math.sqrt(sumSq / DATA_UJI_AKURASI.length);
}

function fmtAngka(nilai, desimal = 3) {
  return nilai.toFixed(desimal).replace('.', ',');
}

function buatSvgGrafik() {
  const W = 720;
  const H = 320;
  const padL = 62;
  const padR = 28;
  const padT = 28;
  const padB = 52;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const yMin = 0.40;
  const yMax = 1.45;
  const yTicks = [0.40, 0.60, 0.80, 1.00, 1.20, 1.40];

  const xPos = (i) => padL + (i / (DATA_UJI_AKURASI.length - 1)) * plotW;
  const yPos = (v) => padT + ((yMax - v) / (yMax - yMin)) * plotH;

  const gridY = yTicks.map((t) => {
    const y = yPos(t).toFixed(1);
    return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" class="uji-svg-grid" />`
      + `<text x="${padL - 10}" y="${(yPos(t) + 4).toFixed(1)}" text-anchor="end" class="uji-svg-tick">${fmtAngka(t, 2)}</text>`;
  }).join('');

  const gridX = DATA_UJI_AKURASI.map((d, i) => {
    const x = xPos(i).toFixed(1);
    return `<line x1="${x}" y1="${padT}" x2="${x}" y2="${H - padB}" class="uji-svg-grid" />`
      + `<text x="${x}" y="${H - padB + 20}" text-anchor="middle" class="uji-svg-tick">${d.waktu}</text>`;
  }).join('');

  const palemPts = DATA_UJI_AKURASI.map((d, i) => `${xPos(i).toFixed(1)},${yPos(d.palem).toFixed(1)}`).join(' ');
  const predPts = DATA_UJI_AKURASI.map((d, i) => `${xPos(i).toFixed(1)},${yPos(d.predNol).toFixed(1)}`).join(' ');

  const palemDots = DATA_UJI_AKURASI.map((d, i) => {
    const x = xPos(i).toFixed(1);
    const y = yPos(d.palem).toFixed(1);
    return `<circle cx="${x}" cy="${y}" r="4.5" class="uji-dot-palem"><title>Palem A · ${d.waktu} WIB: ${fmtAngka(d.palem)} m</title></circle>`
      + `<text x="${x}" y="${(yPos(d.palem) - 10).toFixed(1)}" text-anchor="middle" class="uji-val-palem">${fmtAngka(d.palem)}</text>`;
  }).join('');

  const predDots = DATA_UJI_AKURASI.map((d, i) => {
    const x = xPos(i).toFixed(1);
    const y = yPos(d.predNol).toFixed(1);
    return `<circle cx="${x}" cy="${y}" r="4.5" class="uji-dot-pred"><title>Prediksi pada NolPalemA · ${d.waktu} WIB: ${fmtAngka(d.predNol)} m (MSL: ${fmtAngka(d.pred)} m)</title></circle>`
      + `<text x="${x}" y="${(yPos(d.predNol) + 17).toFixed(1)}" text-anchor="middle" class="uji-val-pred">${fmtAngka(d.predNol)}</text>`;
  }).join('');

  const midY = (padT + plotH / 2).toFixed(1);
  const midX = (padL + plotW / 2).toFixed(1);

  return `
    <svg viewBox="0 0 ${W} ${H}" class="uji-svg" role="img" aria-label="Grafik perbandingan elevasi air Palem A dan Prediksi pada NolPalemA pukul 12.00 hingga 15.00 WIB">
      ${gridY}
      ${gridX}
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" class="uji-svg-axis" />
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" class="uji-svg-axis" />
      <text x="16" y="${midY}" text-anchor="middle" class="uji-svg-label" transform="rotate(-90 16 ${midY})">Elevasi Air pada NolPalemA (m)</text>
      <text x="${midX}" y="${H - 10}" text-anchor="middle" class="uji-svg-label">Waktu Pengamatan (WIB)</text>
      <polyline points="${palemPts}" class="uji-line-palem" />
      <polyline points="${predPts}" class="uji-line-pred" />
      ${palemDots}
      ${predDots}
    </svg>
  `;
}

function isiTabelHtml() {
  const rows = DATA_UJI_AKURASI.map((d) => `
    <tr>
      <td>${d.waktu}</td>
      <td>${fmtAngka(d.dhMsl, 4)}</td>
      <td>${fmtAngka(d.dhNol)}</td>
      <td>${fmtAngka(d.offset)}</td>
      <td>${fmtAngka(d.palem)}</td>
      <td>${fmtAngka(d.pred)}</td>
      <td>${fmtAngka(d.predNol)}</td>
      <td class="uji-neg">${fmtAngka(d.selisih)}</td>
    </tr>
  `).join('');

  return `
    <table class="uji-table" style="min-width:740px;">
      <thead>
        <tr>
          <th>Waktu</th>
          <th>ΔH TKG-MSLPrediksi (m)</th>
          <th>ΔH TKG-NolPalemA (m)</th>
          <th>Selisih MSLPrediksi-NolPalemA (m)</th>
          <th>Elevasi Air PalemA (m)</th>
          <th>Elevasi Air Prediksi (m)</th>
          <th>Elevasi Prediksi pada NolPalemA (m)</th>
          <th>Selisih (m)</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
      <tfoot>
        <tr>
          <td colspan="7">∑Selisih (m)</td>
          <td class="uji-sum">${SUM_SELISIH_LABEL}</td>
        </tr>
        <tr>
          <td colspan="7">RMSE = √(∑Selisih² / ${DATA_UJI_AKURASI.length}) (m)</td>
          <td class="uji-sum">${fmtAngka(hitungRmse(), 4)}</td>
        </tr>
      </tfoot>
    </table>
  `;
}

export function initUjiAkurasiModal() {
  const modal = document.getElementById('ujiAkurasiModal');
  if (!modal) return;

  const openTriggers = document.querySelectorAll('#btnBukaUjiAkurasi, [data-open-uji-akurasi]');
  const closeBtns = modal.querySelectorAll('[data-close-uji-akurasi]');
  const tabGrafik = modal.querySelector('[data-uji-tab="grafik"]');
  const tabTabel = modal.querySelector('[data-uji-tab="tabel"]');
  const viewGrafik = modal.querySelector('#ujiAkurasiViewGrafik');
  const viewTabel = modal.querySelector('#ujiAkurasiViewTabel');
  const chartWrap = modal.querySelector('#ujiAkurasiChartWrap');

  if (chartWrap) {
    chartWrap.innerHTML = buatSvgGrafik();
  }
  if (viewTabel) {
    viewTabel.innerHTML = isiTabelHtml();
  }

  function setMode(mode) {
    const isGrafik = mode === 'grafik';
    tabGrafik?.classList.toggle('aktif', isGrafik);
    tabTabel?.classList.toggle('aktif', !isGrafik);
    tabGrafik?.setAttribute('aria-selected', String(isGrafik));
    tabTabel?.setAttribute('aria-selected', String(!isGrafik));
    if (viewGrafik) viewGrafik.hidden = !isGrafik;
    if (viewTabel) viewTabel.hidden = isGrafik;
  }

  function bukaModal() {
    modal.hidden = false;
    setMode('grafik');
  }

  function tutupModal() {
    modal.hidden = true;
  }

  openTriggers.forEach((btn) => btn.addEventListener('click', bukaModal));
  closeBtns.forEach((btn) => btn.addEventListener('click', tutupModal));
  tabGrafik?.addEventListener('click', () => setMode('grafik'));
  tabTabel?.addEventListener('click', () => setMode('tabel'));

  modal.addEventListener('click', (e) => {
    if (e.target === modal) tutupModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) tutupModal();
  });
}
