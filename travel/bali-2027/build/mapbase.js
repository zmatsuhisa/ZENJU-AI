// 動画用の地図背景PNGとピン座標を書き出す: node mapbase.js
const fs = require('fs'); const path = require('path');
const { chromium } = require('playwright');
const { svgMap } = require('./map.js');
const P = {
  gifu: [136.76, 35.42], ngo: [136.81, 34.86], tpe: [121.23, 25.08], dps: [115.167, -8.748],
  smv: [115.160, -8.688], potato: [115.153, -8.680], ulu: [115.085, -8.829], jim: [115.162, -8.775],
  tirta: [115.315, -8.415], tegal: [115.279, -8.433], ubv: [115.247, -8.505], monkey: [115.259, -8.519], palace: [115.263, -8.507],
  tanahlot: [115.087, -8.621],
};
const maps = {
  flight: { keys: ['gifu', 'tpe', 'dps'], bbox: [100, -14, 146, 42], res: '50m' },
  day2: { keys: ['smv', 'ulu', 'jim'], bbox: [114.98, -8.90, 115.30, -8.62] },
  day3: { keys: ['smv', 'tirta', 'tegal', 'ubv'], bbox: [114.98, -8.78, 115.48, -8.36] },
  day5: { keys: ['ubv', 'tanahlot', 'dps'], bbox: [114.95, -8.84, 115.45, -8.42] },
};
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const out = {};
  for (const [k, m] of Object.entries(maps)) {
    const { svg, pts } = svgMap({ stops: m.keys.map(x => ({ lon: P[x][0], lat: P[x][1], label: x })), w: 1280, h: 720, bbox: m.bbox, res: m.res || '10m', bare: true, refs: true });
    await pg.setContent(`<html><head><link href="https://fonts.googleapis.com/css2?family=Zen+Maru+Gothic:wght@700&display=swap" rel="stylesheet"><style>body{margin:0}svg{display:block;width:1280px;height:720px}.ref{font:700 20px 'Zen Maru Gothic';fill:#3f7f74;text-anchor:middle;letter-spacing:.15em;opacity:.7}</style></head><body>${svg}</body></html>`, { waitUntil: 'networkidle' });
    await pg.evaluate(() => document.fonts.ready);
    await pg.screenshot({ path: path.join(__dirname, 'tmp2', `map_${k}.png`) });
    out[k] = Object.fromEntries(m.keys.map((x, i) => [x, pts[i]]));
  }
  fs.writeFileSync(path.join(__dirname, 'tmp2', 'mappts.json'), JSON.stringify(out));
  await b.close(); console.log(out);
})();
