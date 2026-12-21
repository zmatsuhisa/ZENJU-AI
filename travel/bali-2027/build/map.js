// 地図SVG生成。海岸線データ: Natural Earth (public domain) https://github.com/nvkelso/natural-earth-vector
const fs = require('fs');
const path = require('path');
const cache = {};
function land(res) {
  if (!cache[res]) cache[res] = JSON.parse(fs.readFileSync(path.join(__dirname, 'geo', `ne_${res}_land.geojson`), 'utf8'))
    .features.flatMap(f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates);
  return cache[res];
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 参考の地名（ピン以外に薄く表示）
const REF = [
  ['デンパサール', 115.216, -8.655], ['クタ', 115.170, -8.718], ['ヌサドゥア', 115.231, -8.800],
  ['サヌール', 115.262, -8.690], ['ウブド', 115.262, -8.497], ['キンタマーニ', 115.355, -8.250],
  ['タナロット', 115.087, -8.621], ['チャングー', 115.134, -8.650], ['ギャニャール', 115.327, -8.540],
  ['バリ島', 115.10, -8.35], ['ヌサペニダ島', 115.53, -8.76], ['ロンボク島', 116.25, -8.62],
  ['ジャワ島', 114.45, -8.15], ['日本', 137.5, 36.8], ['台湾', 121.0, 23.7], ['フィリピン', 122.5, 13.0],
  ['ボルネオ島', 114.2, 0.5], ['インドネシア', 113.0, -3.0], ['ジャワ島', 110.5, -7.3], ['中国', 113, 28], ['インドシナ', 104, 15],
];

function svgMap({ stops, legs = [], w = 700, h = 420, res = '10m', minSpan = 0.18, pad = 0.18, color = '#0b7a75', refs = true, bbox, bare = false }) {
  let [x0, y0, x1, y1] = bbox || [
    Math.min(...stops.map(s => s.lon)), Math.min(...stops.map(s => s.lat)),
    Math.max(...stops.map(s => s.lon)), Math.max(...stops.map(s => s.lat))];
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const k = Math.cos(cy * Math.PI / 180);
  let sw = Math.max((x1 - x0) * k, minSpan), sh = Math.max(y1 - y0, minSpan);
  if (!bbox) { sw *= 1 + pad * 2; sh *= 1 + pad * 2; }
  if (sw / sh < w / h) sw = sh * w / h; else sh = sw * h / w; // 縦横比を合わせる
  const lonW = sw / k;
  x0 = cx - lonW / 2; x1 = cx + lonW / 2; y0 = cy - sh / 2; y1 = cy + sh / 2;
  const P = (lon, lat) => [(lon - x0) / (x1 - x0) * w, (y1 - lat) / (y1 - y0) * h];
  // 海岸線
  let d = '';
  for (const poly of land(res)) {
    const ring = poly[0];
    let bx0 = 180, bx1 = -180, by0 = 90, by1 = -90;
    for (const [a, b] of ring) { if (a < bx0) bx0 = a; if (a > bx1) bx1 = a; if (b < by0) by0 = b; if (b > by1) by1 = b; }
    if (bx1 < x0 || bx0 > x1 || by1 < y0 || by0 > y1) continue;
    for (const r of poly) {
      let last = null, s = '';
      for (const [a, b] of r) {
        let [px, py] = P(a, b);
        px = Math.max(-20, Math.min(w + 20, px)); py = Math.max(-20, Math.min(h + 20, py));
        if (last && Math.abs(px - last[0]) < 0.6 && Math.abs(py - last[1]) < 0.6) continue;
        s += (s ? 'L' : 'M') + px.toFixed(1) + ' ' + py.toFixed(1); last = [px, py];
      }
      d += s + 'Z';
    }
  }
  // 方眼（距離感の目安）
  const km = 111 * k * (x1 - x0); // 横幅のkm
  const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find(n => n > km / 6) || 1000;
  const barW = nice / km * w;
  // ルート
  const legSvg = legs.map(l => {
    const a = P(l.from.lon, l.from.lat), b = P(l.to.lon, l.to.lat);
    const col = l.color || color;
    if (l.mode === 'flight' || l.mode === 'boat') {
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1];
      const c = [mx - dy * 0.18, my + dx * 0.18];
      return `<path d="M${a[0]} ${a[1]}Q${c[0]} ${c[1]} ${b[0]} ${b[1]}" fill="none" stroke="${col}" stroke-width="3" stroke-dasharray="8 6" stroke-linecap="round" marker-end="url(#ar)"/>`;
    }
    return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#fff" stroke-width="7" stroke-linecap="round"/><line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${col}" stroke-width="3.5" stroke-linecap="round" ${l.mode === 'walk' ? 'stroke-dasharray="2 6"' : ''} marker-end="url(#ar)"/>`;
  }).join('');
  // 参考地名
  const inView = (lon, lat, m = 0.04) => lon > x0 + (x1 - x0) * m && lon < x1 - (x1 - x0) * m && lat > y0 + (y1 - y0) * m && lat < y1 - (y1 - y0) * m;
  const refSvg = refs ? REF.filter(r => inView(r[1], r[2], 0.08) && !stops.some(s => Math.hypot(P(s.lon, s.lat)[0] - P(r[1], r[2])[0], P(s.lon, s.lat)[1] - P(r[1], r[2])[1]) < 60))
    .map(r => { const [px, py] = P(r[1], r[2]); return `<text x="${px}" y="${py}" class="ref">${esc(r[0])}</text>`; }).join('') : '';
  // ピン（ラベル位置は左右を自動で切り替え、重なりを少し避ける）
  if (bare) {
    const svg = `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><defs><pattern id="wv" width="24" height="12" patternUnits="userSpaceOnUse"><path d="M0 8q6-6 12 0t12 0" fill="none" stroke="#ffffff55" stroke-width="1"/></pattern></defs><rect width="${w}" height="${h}" fill="#7fd0d6"/><rect width="${w}" height="${h}" fill="url(#wv)"/><path d="${d}" fill="#fbf3dc" stroke="#5fae9e" stroke-width="2" fill-rule="evenodd"/>${refSvg}</svg>`;
    return { svg, pts: stops.map(s => P(s.lon, s.lat)) };
  }
  const placed = [];
  const pins = stops.map(s => P(s.lon, s.lat));
  const pinSvg = stops.map((s, si) => {
    const [px, py] = pins[si];
    const lw = [...s.label].length * 13 + 16;
    const cands = [];
    for (const dy of [0, -26, 26, -52, 52, -78, 78, -104, 104]) for (const side of [1, -1]) cands.push([side, dy]);
    const ok = ([side, dy]) => {
      const bx = side > 0 ? px + 18 : px - 18 - lw, by = py + dy;
      if (bx < 4 || bx + lw > w - 4 || by < 14 || by > h - 40) return false;
      if (placed.some(p => Math.abs(p.y - by) < 24 && bx < p.x + p.w + 4 && bx + lw + 4 > p.x)) return false;
      if (pins.some(([qx, qy]) => qx > bx - 14 && qx < bx + lw + 14 && Math.abs(qy - by) < 24)) return false;
      return true;
    };
    const [side, dy] = cands.find(ok) || [px + lw + 20 < w ? 1 : -1, 0];
    const bx = side > 0 ? px + 18 : px - 18 - lw, ly = py + dy;
    placed.push({ x: bx, y: ly, w: lw });
    const leader = dy ? `<line x1="${px}" y1="${py}" x2="${side > 0 ? bx : bx + lw}" y2="${ly}" stroke="#13201f" stroke-width="1.2"/>` : '';
    return { leader, label: `<rect x="${bx}" y="${ly - 11}" width="${lw}" height="22" rx="11" fill="#fff" stroke="#13201f33"/><text x="${bx + lw / 2}" y="${ly + 5}" class="lab" text-anchor="middle">${esc(s.label)}</text>`,
      pin: `<circle cx="${px}" cy="${py}" r="${s.n ? 13 : 7}" fill="${s.home ? '#f6a800' : color}" stroke="#fff" stroke-width="3"/>${s.n ? `<text x="${px}" y="${py + 5}" class="num" text-anchor="middle">${esc(s.n)}</text>` : ''}` };
  });
  const pinOut = pinSvg.map(p => p.leader).join('') + pinSvg.map(p => p.pin).join('') + pinSvg.map(p => p.label).join('');
  return `<svg class="map" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" role="img">
  <defs><marker id="ar" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${color}"/></marker>
  <pattern id="wv" width="24" height="12" patternUnits="userSpaceOnUse"><path d="M0 8q6-6 12 0t12 0" fill="none" stroke="#ffffff55" stroke-width="1"/></pattern></defs>
  <rect width="${w}" height="${h}" fill="#bfe3e6"/><rect width="${w}" height="${h}" fill="url(#wv)"/>
  <path d="${d}" fill="#f4efe1" stroke="#9fb9a8" stroke-width="1.2" fill-rule="evenodd"/>
  ${refSvg}${legSvg}${pinOut}
  <g transform="translate(${w - barW - 20},${h - 22})"><rect x="-8" y="-16" width="${barW + 16}" height="28" rx="6" fill="#ffffffcc"/><line x1="0" y1="0" x2="${barW}" y2="0" stroke="#13201f" stroke-width="3"/><text x="${barW / 2}" y="-4" class="sc" text-anchor="middle">${nice}km</text></g>
  <g transform="translate(${w - 30},34)"><circle r="16" fill="#ffffffcc"/><path d="M0 -12L6 6L0 2L-6 6z" fill="#13201f"/><text y="-17" class="sc" text-anchor="middle">N</text></g>
</svg>`;
}
module.exports = { svgMap };
