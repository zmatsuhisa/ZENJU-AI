// 立面図の作風：空・地面の描き方と、仕上げの色あい（tone）ごとの塗り方。styles.js の5つの作風と同じ名前でそろえる
import { noise } from './pen.js';
import { paint } from './paint.js';

const F = (col, a = 1) => ({ t: 'fill', col, a });
const R4 = (x0, y0, x1, y1) => [x0, y0, x1, y0, x1, y1, x0, y1];

/** ゆがんだだ円の輪 */
function oval(cx, cy, rx, ry, seed, bump = 0.06) { const p = []; for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2, q = 1 + bump * noise(seed + 9 + Math.cos(a) * 2.2) + bump * 0.7 * noise(seed + 50 + Math.sin(a) * 3) + bump * 0.22 * noise(seed + i * 0.9); p.push(cx + Math.cos(a) * rx * q, cy + Math.sin(a) * ry * q); } return p; }

/** 高さの線・山なみ（色えんぴつの立面でよく使う、うすい線） */
function levels(h, st, box, b, V, a = 0.42) {
  const ys = [b.y0]; const wall = V.faces.filter((f) => f.kind === 'wall').sort((p, q) => q.area - p.area)[0]; if (wall) ys.push(wall.box.y0, (wall.box.y0 + V.gl) / 2 + 200); ys.push(V.gl - 560);
  h.ink(st.ink, () => { for (const y of ys) for (const [x0, x1] of [[box.x0 + 250, b.x0 - 120], [b.x1 + 120, box.x1 - 250]]) for (let x = x0; x < x1;) { const L = h.rand(300, 1500); h.line([x, y, Math.min(x1, x + L), y + h.rand(-5, 5)], { w: 9, dry: 0.45 }); x += L + h.rand(60, 420); } }, a);
}
function ridges(h, st, box, b, V) {
  const H = V.gl - b.y0;
  h.ink(st.ink, () => { for (const [x0, x1, k] of [[box.x0 + 300, b.x0 - 100, 0.5], [b.x1 + 100, box.x1 - 200, 0.56]]) for (const f of [1, 0.84]) { const p = []; let x = x0 + (f < 1 ? h.rand(0, 700) : 0), y = V.gl - H * k * f; const e = f < 1 ? x0 + (x1 - x0) * 0.55 : x1; while (x < e) { p.push(x, y); x += h.rand(140, 520); y += h.rand(-190, 180); y = Math.min(V.gl - H * 0.36, Math.max(V.gl - H * 0.74, y)); } if (p.length > 4) h.line(p, { w: 17, wob: 1.6, tip: 0.6 }); } }, 0.92);
}

export const ELEV = {
  // ------------------------------------------------------------ 色えんぴつマーカー
  enpitsu: {
    sky(h, st, box, b, V) {
      // たての線を重ねて、かたまりのむらを作る（1回で塗るので、重なっても四角い跡が出ない）
      const top = box.y0 + 40, low = V.gl - (V.gl - b.y0) * 0.3, W = box.x1 - box.x0, zone = [R4(box.x0, box.y0, box.x1, V.gl)], t0 = 31;
      const patch = (n, col, a, lo, w, L) => h.ink(col, () => { for (let i = 0; i < n; i++) { const x = box.x0 + W * h.r(), y = top + (low - top) * h.r(), d = noise(t0 + x / 1500) + 0.8 * noise(t0 + 77 + y / 900 + x / 2600) + 0.35 * noise(t0 + 200 + x / 420), side = Math.min(1, Math.min(x - box.x0, box.x1 - x) / 1500); if (d * side + (side - 1) * 0.6 < lo || y > low - 500 * (1 - side)) continue; const l = h.rand(L * 0.5, L); h.line([x, y - l / 2, x + h.rand(-40, 40), y, x + h.rand(-60, 60), y + l / 2], { w: h.rand(w * 0.5, w), wob: 2, tip: 0.5 }); } }, a);
      patch(3000, '#dcf3ec', 0.85, -0.16, 210, 640); patch(1700, '#c9ecdf', 0.5, 0.12, 130, 430); patch(900, '#b2e0d2', 0.38, 0.45, 80, 300);
      h.grain(zone, 'pencil', 0.95);
    },
    far(h, st, box, b, V) { levels(h, st, box, b, V); ridges(h, st, box, b, V); },
    ground(h, st, box, b, V) {
      const y = V.gl, x0 = box.x0 + 120, x1 = box.x1 - 120;
      h.fill([R4(x0, y + 210, x1, y + 760)], '#d9dadd', { a: 0.75, rough: 16 }); h.ink('#8f9196', () => h.hatch([R4(x0, y + 215, x1, y + 750)], { o: 'h', pitch: 58, w: 13, brk: 0.12 }), 0.75); h.grain([R4(x0, y + 200, x1, y + 770)], 'pencil', 0.9);
      h.ink('#33353a', () => { h.swipe(x0, y + 60, x1, y + 62, 120); h.swipe(x0 + 80, y + 150, x1 - 50, y + 148, 110); }, 0.95); h.grain([R4(x0, y, x1, y + 210)], 'marker', 0.5);
    },
    wall: {
      dark: [F('#6b6e73'), { t: 'streak', col: '#54575c', a: 0.5, k: 5, w: [40, 130], len: [400, 1700] }, { t: 'streak', col: '#85888d', a: 0.45, k: 4, w: [30, 110], len: [300, 1300] }, { t: 'grain', kind: 'pencil', a: 0.34 }],
      gray: [F('#a9abad'), { t: 'streak', col: '#939598', a: 0.5, k: 5, w: [40, 130], len: [400, 1700] }, { t: 'streak', col: '#bfc1c3', a: 0.5, k: 4, w: [30, 110], len: [300, 1300] }, { t: 'grain', kind: 'pencil', a: 0.42 }],
      light: [F('#d9dadb'), { t: 'streak', col: '#c6c8ca', a: 0.5, k: 4, w: [40, 130], len: [400, 1500] }, { t: 'grain', kind: 'pencil', a: 0.6 }],
      white: [F('#f7f8f8'), { t: 'streak', col: '#e2e5e7', a: 0.6, k: 3, w: [30, 110], len: [300, 1200] }, { t: 'grain', kind: 'pencil', a: 0.6 }],
      beige: [F('#e4d8c0'), { t: 'streak', col: '#d0c1a2', a: 0.5, k: 5, w: [40, 130], len: [400, 1600] }, { t: 'streak', col: '#f1e9d8', a: 0.5, k: 3, w: [30, 110], len: [300, 1200] }, { t: 'grain', kind: 'pencil', a: 0.5 }],
      brown: [F('#76604d'), { t: 'streak', col: '#5c4837', a: 0.55, k: 7, w: [30, 110], len: [400, 1500] }, { t: 'streak', col: '#927a65', a: 0.4, k: 4, w: [20, 80], len: [300, 1200] }, { t: 'grain', kind: 'pencil', a: 0.4 }],
      wood: [F('#b98d57'), { t: 'streak', col: '#93693a', a: 0.55, k: 16, w: [14, 60], len: [300, 1300] }, { t: 'streak', col: '#d8b078', a: 0.55, k: 11, w: [12, 45], len: [300, 1200] }, { t: 'grain', kind: 'pencil', a: 0.42 }],
      navy: [F('#6f8095'), { t: 'streak', col: '#58697e', a: 0.5, k: 5, w: [40, 130], len: [400, 1600] }, { t: 'grain', kind: 'pencil', a: 0.42 }],
      green: [F('#93a08a'), { t: 'streak', col: '#7b8a71', a: 0.5, k: 5, w: [40, 130], len: [400, 1600] }, { t: 'grain', kind: 'pencil', a: 0.42 }],
    },
    roof: {
      dark: [F('#595c62'), { t: 'streak', col: '#44474c', a: 0.5, k: 6, w: [40, 130], len: [300, 1300] }, { t: 'streak', col: '#74777d', a: 0.4, k: 4, w: [30, 90], len: [300, 1000] }, { t: 'grain', kind: 'pencil', a: 0.4 }],
      gray: [F('#9da0a4'), { t: 'streak', col: '#85888d', a: 0.5, k: 6, w: [40, 130], len: [300, 1300] }, { t: 'grain', kind: 'pencil', a: 0.45 }],
      brown: [F('#7b6655'), { t: 'streak', col: '#5f4c3d', a: 0.5, k: 6, w: [40, 130], len: [300, 1300] }, { t: 'grain', kind: 'pencil', a: 0.42 }],
    },
    band: { dark: [F('#46484d')], gray: [F('#7d8085')], white: [F('#eceeef')], beige: [F('#c9bc9f')], brown: [F('#5f4b3b')], wood: [F('#93693a')] },
    base: [F('#eceded'), { t: 'streak', col: '#d6d8da', a: 0.6, k: 4, w: [30, 90], len: [300, 1200] }, { t: 'grain', kind: 'pencil', a: 0.7 }],
    lines: { all: { col: '#4a4c51', pitch: 151.7, w: 11, a: 0.62, brk: 0.08 }, dark: { col: '#2f3135', pitch: 151.7, w: 13, a: 0.8, brk: 0.06 }, white: { col: '#a4a8ad', pitch: 151.7, w: 9, a: 0.6, brk: 0.2 }, light: { col: '#94989d', pitch: 151.7, w: 9, a: 0.6, brk: 0.15 }, beige: { col: '#8d7d60', pitch: 151.7, w: 9, a: 0.6, brk: 0.12 }, wood: { col: '#6a4a28', pitch: 113, w: 11, a: 0.75, brk: 0.06 } },
    joint: { all: { col: '#36383c', w: 0.62, a: 0.75 }, white: { col: '#7d8187', w: 0.55, a: 0.7 }, light: { col: '#6b6f74', w: 0.55, a: 0.7 }, dark: { col: '#25272a', w: 0.7, a: 0.85 } }, seam: { col: '#2b2d31', w: 0.62, a: 0.8 },
    shade: { col: '#3d3d47', a: 0.62 }, sill: '#4a4a52',
    glass: { frame: '#3f4146', spec: [F('#8f868d'), { t: 'streak', col: '#756c74', a: 0.6, k: 10, w: [40, 150], len: [400, 1500] }, { t: 'streak', col: '#ada5ab', a: 0.5, k: 6, w: [30, 110], len: [300, 1200] }, { t: 'grain', kind: 'pencil', a: 0.35 }, { t: 'gleam', a: 0.22, w: 130 }], top: '#4d454c', topA: 0.7 },
    door: { spec: [F('#8c6643'), { t: 'streak', col: '#6a4a2d', a: 0.6, k: 20, w: [14, 50], len: [300, 1400] }, { t: 'streak', col: '#ab845c', a: 0.5, k: 10, w: [10, 40], len: [300, 1200] }, { t: 'grain', kind: 'pencil', a: 0.35 }] },
    tree: 'branch', person: '#46464b',
  },

  // ------------------------------------------------------------ 方眼フリーハンド
  hougan: {
    sky(h, st, box, b, V) {
      const x0 = box.x0 + 700, x1 = box.x1 - 700, y0 = box.y0 + 350, y1 = V.gl - 900;
      h.ink('#e3e6e7', () => { for (let c = x0 - (y1 - y0); c < x1; c += h.rand(260, 420)) { const a = h.rand(0, 0.35), e = h.rand(0.62, 1); const X = (t) => c + (y1 - y0) * t, Y = (t) => y1 - (y1 - y0) * t; const t0 = Math.max(a, (x0 - c) / (y1 - y0)), t1 = Math.min(e, (x1 - c) / (y1 - y0)); if (t1 - t0 > 0.12) h.swipe(X(t0), Y(t0), X(t1), Y(t1), h.rand(120, 210)); } }, 0.75, 'multiply');
      h.ink('#5b5f60', () => { for (let i = 0; i < 60; i++) h.dot(h.rand(box.x0 + 200, box.x1 - 200), h.rand(box.y0 + 150, V.gl), h.rand(6, 13)); }, 0.8);
    },
    ground(h, st, box, b, V) {
      const y = V.gl, x0 = box.x0 + 200, x1 = box.x1 - 200;
      h.ink('#2a3330', () => h.swipe(x0, y + 26, x1, y + 28, 62)); h.ink('#c3c6c7', () => h.hatch([R4(x0, y + 90, x1, y + 640)], { o: 'h', pitch: 92, w: 16, brk: 0.42 }), 0.9); h.ink('#5b5f60', () => { for (let i = 0; i < 90; i++) h.dot(h.rand(x0, x1), h.rand(y + 90, y + 700), h.rand(6, 12)); }, 0.8);
    },
    wall: {
      dark: [F('#66706d'), { t: 'streak', col: '#525c59', a: 0.5, k: 4, w: [60, 200], len: [600, 2200] }, { t: 'grain', kind: 'marker', a: 0.45 }],
      gray: [F('#b9bfbd'), { t: 'streak', col: '#a5acaa', a: 0.5, k: 4, w: [60, 200], len: [600, 2200] }, { t: 'grain', kind: 'marker', a: 0.5 }],
      light: [F('#dfe2e1'), { t: 'streak', col: '#d0d4d3', a: 0.5, k: 3, w: [60, 200], len: [500, 1800] }],
      white: [F('#fdfdfb'), { t: 'blots', cols: ['#eef0ef'], a: 0.5, k: 0.4, r: [200, 500] }, { t: 'dots', col: '#5b5f60', k: 1.6, r: [5, 10], a: 0.7 }],
      beige: [F('#eee7c9'), { t: 'streak', col: '#ddd5ad', a: 0.5, k: 4, w: [60, 180], len: [500, 1800] }], brown: [F('#a8977a'), { t: 'streak', col: '#8f7e60', a: 0.5, k: 5, w: [50, 160], len: [500, 1800] }],
      wood: [F('#e6deb2'), { t: 'bands', w: 118, cols: ['#ddd3a2', '#e9e2bd', '#cdc186', '#e3d9ac'], a: 0.8, gap: 6 }, { t: 'grain', kind: 'marker', a: 0.6 }],
      navy: [F('#8d9aa3'), { t: 'streak', col: '#788690', a: 0.5, k: 4, w: [60, 200], len: [600, 2000] }], green: [F('#c3cfa4'), { t: 'streak', col: '#b0be8c', a: 0.5, k: 4, w: [60, 200], len: [600, 2000] }],
    },
    roof: { dark: [F('#414b48'), { t: 'streak', col: '#2f3835', a: 0.5, k: 4, w: [60, 180], len: [400, 1600] }, { t: 'grain', kind: 'marker', a: 0.4 }], gray: [F('#8f9896'), { t: 'streak', col: '#7b8583', a: 0.5, k: 4, w: [60, 180], len: [400, 1600] }, { t: 'grain', kind: 'marker', a: 0.5 }], brown: [F('#8d7c60')] },
    band: { dark: [F('#2f3835')], gray: [F('#66706d')], white: [F('#f1f2f1')], beige: [F('#d5cc9f')], brown: [F('#7d6c50')], wood: [F('#cdc186')] },
    base: [F('#eef0ef'), { t: 'dots', col: '#5b5f60', k: 14, r: [5, 10], a: 0.75 }],
    lines: { all: null, wood: { col: '#4d4a32', pitch: 118, w: 11, a: 0.8, brk: 0.1 } },
    joint: { all: { col: '#2b3230', w: 0.6, a: 0.75, dry: 0.22 }, dark: { col: '#1d2422', w: 0.7, a: 0.85, dry: 0.15 } }, seam: { col: '#1d2422', w: 0.6, a: 0.8 },
    shade: { col: '#7d8486', a: 0.62 }, sill: '#66706d',
    glass: { frame: '#ffffff', spec: [F('#8cc6c6'), { t: 'streak', col: '#57a5a9', a: 0.6, k: 9, w: [40, 140], len: [300, 1100] }, { t: 'gleam', a: 0.8, w: 130 }], top: '#2f6f73', topA: 0.45 },
    door: { spec: [F('#ddd49f'), { t: 'bands', w: 118, cols: ['#cfc489', '#e4dbad', '#c0b475'], a: 0.75, gap: 5 }] },
    tree: 'ring', hedge: ['#dbe9b3', '#c0dc74', '#a2c44c'], person: '#39423f', car: { glass: [F('#3b4245'), { t: 'gleam', a: 0.2, w: 60 }] },
  },

  // ------------------------------------------------------------ 茶マーカー
  cha: {
    sky(h, st, box, b, V) {
      const cx = (b.x0 + b.x1) / 2, W = (box.x1 - box.x0) * 0.42;
      for (const [n, col, a] of [[16, '#dbe4ec', 0.6], [10, '#c9d6e1', 0.5]]) h.ink(col, () => { for (let i = 0; i < n; i++) { const g = Math.floor(i / 4), x = cx + W * [-0.72, -0.2, 0.42, 0.8][g % 4] + h.rand(-700, 700); h.blob(x, box.y0 + 700 + h.rand(-260, 420), h.rand(120, 380), { flat: 0.5, bump: 0.6, a0: h.rand(-0.3, 0.3) }); } }, a, 'multiply');
      void V;
    },
    ground(h, st, box, b, V) {
      const y = V.gl, x0 = box.x0 + 200, x1 = box.x1 - 200;
      h.fill([R4(x0, y + 20, x1, y + 640)], '#ece7de', { a: 0.9, rough: 30 }); h.ink('#a49b8b', () => { for (let i = 0; i < 520; i++) h.dot(h.rand(x0, x1), h.rand(y + 40, y + 620), h.rand(6, 13)); }, 0.8);
      h.ink(st.ink, () => { h.line([x0, y + 8, x1, y + 10], { w: 34 }); h.line([x0 + 300, y + 650, x1 - 200, y + 640], { w: 15, dry: 0.2 }); for (let x = x0 + 900; x < x1; x += h.rand(1100, 2300)) h.line([x, y + 40, x - h.rand(200, 520), y + 640], { w: 13, dry: 0.15 }); });
    },
    wall: {
      dark: [F('#756d60'), { t: 'streak', col: '#5c5447', a: 0.5, k: 6, w: [40, 130], len: [400, 1800] }, { t: 'streak', col: '#8f8676', a: 0.4, k: 4, w: [30, 100], len: [400, 1500] }],
      gray: [F('#b3a998'), { t: 'streak', col: '#9c9180', a: 0.5, k: 6, w: [40, 130], len: [400, 1800] }, { t: 'streak', col: '#c6bdae', a: 0.45, k: 4, w: [30, 100], len: [400, 1500] }],
      light: [F('#d8d0c2'), { t: 'streak', col: '#c5bbaa', a: 0.45, k: 4, w: [40, 130], len: [400, 1600] }], white: [F('#f3efe7'), { t: 'streak', col: '#ddd5c7', a: 0.5, k: 3, w: [40, 130], len: [400, 1600] }],
      beige: [F('#d3c19d'), { t: 'streak', col: '#bda982', a: 0.5, k: 5, w: [40, 130], len: [400, 1600] }], brown: [F('#8d6f52'), { t: 'streak', col: '#6f5339', a: 0.55, k: 8, w: [20, 90], len: [400, 1600] }],
      wood: [F('#bb9669'), { t: 'bands', w: 100, cols: ['#a8835a', '#c9a77b', '#94714a', '#b8946a', '#d3b48b'], a: 0.75, end: 8 }, { t: 'streak', col: '#5f432b', a: 0.5, k: 12, w: [6, 18], len: [300, 1300] }],
      navy: [F('#7e8791'), { t: 'streak', col: '#67717c', a: 0.5, k: 5, w: [40, 130], len: [400, 1600] }], green: [F('#a3a67c'), { t: 'streak', col: '#8a8d62', a: 0.5, k: 5, w: [40, 130], len: [400, 1600] }],
    },
    roof: { dark: [F('#675e4d'), { t: 'streak', col: '#4d4537', a: 0.5, k: 6, w: [40, 130], len: [400, 1500] }, { t: 'streak', col: '#817764', a: 0.4, k: 4, w: [30, 90], len: [300, 1200] }], gray: [F('#9c9280'), { t: 'streak', col: '#857b69', a: 0.5, k: 6, w: [40, 130], len: [400, 1500] }], brown: [F('#7d654a'), { t: 'streak', col: '#5f4a33', a: 0.5, k: 6, w: [40, 130], len: [400, 1500] }] },
    band: { dark: [F('#4b4336')], gray: [F('#7d7363')], white: [F('#e6dfd2')], beige: [F('#b9a57f')], brown: [F('#5f4a33')], wood: [F('#94714a')] },
    base: [F('#e2dcd0'), { t: 'dots', col: '#6d6558', k: 30, r: [5, 11], a: 0.7 }],
    lines: { all: { col: '#574c3d', pitch: 151.7, w: 9, a: 0.6, brk: 0.12 }, wood: { col: '#4b3421', pitch: 100, w: 10, a: 0.8, brk: 0.05 }, white: { col: '#a3988a', pitch: 151.7, w: 8, a: 0.55, brk: 0.25 } },
    joint: { all: { col: '#3b3327', w: 0.62, a: 0.8 } }, seam: { col: '#332c22', w: 0.62, a: 0.8 },
    shade: { col: '#5d5466', a: 0.55 }, sill: '#5b5147',
    glass: { frame: '#8b6a48', spec: [F('#a6b6ba'), { t: 'streak', col: '#849aa1', a: 0.6, k: 8, w: [40, 150], len: [300, 1200] }, { t: 'gleam', a: 0.45, w: 110 }], top: '#4b4650', topA: 0.55 },
    door: { spec: [F('#a37c50'), { t: 'bands', w: 100, cols: ['#8f6a42', '#b58f63', '#7d5a37'], a: 0.75, end: 6 }, { t: 'streak', col: '#4b3421', a: 0.5, k: 16, w: [6, 18], len: [300, 1200] }] },
    tree: 'scribble', berry: '#c8602f', hedge: ['#b0b46c', '#8d9a55', '#556e38'], person: '#4a443c', car: { body: '#e3dccf', glass: [F('#6d6558'), { t: 'gleam', a: 0.35, w: 60 }] },
  },

  // ------------------------------------------------------------ 淡彩
  tansai: {
    sky(h, st, box, b, V) {
      const cx = (b.x0 + b.x1) / 2 + 100, W = (box.x1 - box.x0) * 0.47, top = box.y0 + 130, low = V.gl - (V.gl - b.y0) * 0.24, cy = (top + low) / 2, ry = (low - top) / 2;
      const O = [oval(cx, cy, W, ry, 3)];
      h.fill(O, '#a9d4f5', { a: 0.95, rough: 16 });
      paint(h, O, [{ t: 'blots', cols: ['#c5e2f9', '#94c7f0', '#b5daf7'], a: 0.55, k: 0.22, r: [700, 1700] }, { t: 'blots', cols: ['#d9edfb'], a: 0.5, k: 0.1, r: [500, 1100] }, { t: 'edge', col: '#6fb0e4', a: 0.26, w: 120 }]);
      h.grain(O, 'water', 0.55); h.grain(O, 'pencil', 0.22);
    },
    ground(h, st, box, b, V) {
      const y = V.gl, x0 = box.x0 + 500, x1 = box.x1 - 500, C = ['#b9dc98', '#9fce78', '#8cc062'];
      C.forEach((col, i) => h.ink(col, () => { for (let k = 0; k < 4 - i; k++) { const a = h.rand(0, 1500), e = h.rand(0, 1500), v = y + h.rand(40, 330); h.swipe(x0 + a, v, x1 - e, v + h.rand(-40, 40), h.rand(150, 330)); } }, 0.5, 'multiply'));
      h.grain([R4(x0, y - 100, x1, y + 600)], 'water', 0.6);
    },
    front(h, st, box, b, V) { // 玄関へのアプローチ
      const d = V.wins.find((w) => w.door) || (V.faces.find((f) => f.kind === 'recess') || {}).box; if (!d) return; const x = (d.x0 + d.x1) / 2, y = V.gl; const P = [[x - 620, y + 6, x + 620, y + 6, x + 1000, y + 560, x - 900, y + 580]]; h.fill(P, '#ffffff', { a: 0.75, rough: 20 }); h.fill(P, '#cfcccb', { a: 0.8, rough: 26 }); h.grain(P, 'water', 0.7);
    },
    wall: {
      dark: [F('#615e62'), { t: 'blots', cols: ['#4f4c50', '#77747a'], a: 0.45, k: 1.2, r: [250, 700] }, { t: 'streak', col: '#3f3c40', a: 0.35, k: 12, w: [8, 30], len: [300, 1400] }, { t: 'grain', kind: 'water', a: 0.35 }],
      gray: [F('#cdd0d0'), { t: 'blots', cols: ['#bfc3c4', '#dcdfde'], a: 0.5, k: 1, r: [300, 800] }, { t: 'edge', col: '#8f9496', a: 0.2, w: 60 }], light: [F('#ebecec'), { t: 'blots', cols: ['#dfe1e2', '#f7f7f7'], a: 0.5, k: 0.8, r: [300, 800] }],
      white: [F('#ffffff'), { t: 'streak', col: '#e4e4e3', a: 0.7, k: 1.6, w: [12, 46], len: [500, 1900] }], beige: [F('#f3e8d2'), { t: 'blots', cols: ['#eadbbd', '#faf4e7'], a: 0.5, k: 1, r: [300, 800] }, { t: 'edge', col: '#c9b182', a: 0.2, w: 60 }],
      brown: [F('#8b5f4b'), { t: 'streak', col: '#6b4231', a: 0.5, k: 14, w: [14, 60], len: [300, 1400] }, { t: 'grain', kind: 'water', a: 0.35 }], wood: [F('#c18e62'), { t: 'streak', col: '#9c6a41', a: 0.5, k: 14, w: [14, 60], len: [300, 1300] }, { t: 'streak', col: '#dcb48c', a: 0.5, k: 8, w: [12, 50], len: [300, 1200] }, { t: 'grain', kind: 'water', a: 0.4 }],
      navy: [F('#8ea3bf'), { t: 'blots', cols: ['#7b92b1', '#a5b7ce'], a: 0.5, k: 1, r: [300, 800] }], green: [F('#b7c9a3'), { t: 'blots', cols: ['#a5ba8d', '#c9d8b8'], a: 0.5, k: 1, r: [300, 800] }],
    },
    roof: { dark: [F('#7f8187'), { t: 'blots', cols: ['#6d6f76', '#95979d'], a: 0.5, k: 1.2, r: [250, 700] }, { t: 'grain', kind: 'water', a: 0.4 }], gray: [F('#d9dad6'), { t: 'blots', cols: ['#c9cac7', '#e7e8e4'], a: 0.5, k: 1.2, r: [250, 700] }], brown: [F('#a08672'), { t: 'blots', cols: ['#8c715d'], a: 0.5, k: 1.2, r: [250, 700] }] },
    band: { dark: [F('#56575c')], gray: [F('#a9acad')], white: [F('#f6f6f6')], beige: [F('#d9c7a3')], brown: [F('#6b4a3a')], wood: [F('#9c6a41')] },
    base: [F('#f0f0ee'), { t: 'edge', col: '#a9a9a6', a: 0.22, w: 50 }],
    lines: { all: { col: '#7f8284', pitch: 151.7, w: 7, a: 0.5, brk: 0.3 }, white: { col: '#b5b5b3', pitch: 151.7, w: 7, a: 0.6, brk: 0.42 }, dark: { col: '#2d2b2e', pitch: 151.7, w: 9, a: 0.55, brk: 0.15 }, wood: { col: '#6b4020', pitch: 105, w: 9, a: 0.65, brk: 0.1 }, brown: { col: '#4a2b1d', pitch: 105, w: 10, a: 0.65, brk: 0.08 } },
    joint: { all: { col: '#6d7072', w: 0.55, a: 0.6 }, dark: { col: '#262427', w: 0.6, a: 0.7 } }, seam: { col: '#55585c', w: 0.6, a: 0.7 },
    shade: { col: '#8f97b3', a: 0.5 }, sill: null,
    glass: { frame: '#4a4d52', spec: [F('#dcedf8'), { t: 'blots', cols: ['#c6e0f1', '#edf6fb'], a: 0.6, k: 1.6, r: [150, 420] }], reflect(h, p) { const W = p.x1 - p.x0, H = p.y1 - p.y0; if (H < 260 || W < 260) return; h.within([R4(p.x0, p.y0, p.x1, p.y1)], () => { h.ink('#a3c8e2', () => { for (const [u, v, s] of [[0.2, 0.92, 0.34], [0.52, 0.98, 0.26], [0.8, 1.02, 0.2]]) h.blob(p.x0 + W * u, p.y0 + H * v, Math.min(H, W * 2.4) * s, { flat: 0.42, a0: -0.98, bump: 0.12 }); }, 0.6); h.ink('#ffffff', () => h.swipe(p.x0 + W * 0.62, p.y1, p.x0 + W * 0.95, p.y0 + H * 0.12, W * 0.13), 0.6); }); }, top: '#7f97ad', topA: 0.35 },
    door: { spec: [F('#8d5a46'), { t: 'streak', col: '#6a3d2c', a: 0.5, k: 16, w: [14, 50], len: [300, 1300] }, { t: 'grain', kind: 'water', a: 0.35 }] },
    tree: 'wash', hedge: ['#cfe8ae', '#a9d285', '#7cb45c'], hedgeLine: null, person: '#6d7f8f', personA: 0.75, car: { body: '#ffffff', glass: [F('#c9dbe8'), { t: 'gleam', a: 0.6, w: 80 }] },
  },

  // ------------------------------------------------------------ グレー壁サインペン
  hai: {
    sky(h, st, box, b, V) {
      const x0 = box.x0 + 60, x1 = box.x1 - 60, y0 = box.y0 + 60, y1 = V.gl - (V.gl - b.y0) * 0.33, N = Math.ceil((y1 - y0) / 230), P = [];
      const L = [], Rr = []; for (let i = 0; i <= N; i++) { const y = y0 + (y1 - y0) * i / N, t = i / N; L.push(x0 + (i % 2 ? 60 : 0) + h.rand(0, 260) + (t > 0.7 ? (t - 0.7) * 1800 : 0), y); Rr.push([x1 - h.rand(0, 260) - (t > 0.6 ? (t - 0.6) * 2600 : 0), y]); }
      for (let i = 0; i < L.length; i += 2) P.push(L[i], L[i + 1]); for (const [x, y] of Rr.reverse()) P.push(x, y);
      h.fill([P], '#c4e8fc', { rough: 26 });
      h.within([P], () => { h.ink('#a6dbf8', () => { for (let y = y0; y < y1; y += h.rand(110, 210)) { let x = x0 - 100; while (x < x1) { const L2 = h.rand(1200, 5200); if (h.r() > 0.2) h.swipe(x, y, x + L2, y + h.rand(-60, 60), h.rand(90, 200)); x += L2 * h.rand(0.7, 1.15); } } }, 0.6); h.ink('#8ccff4', () => { for (let i = 0; i < 9; i++) { const x = h.rand(x0, x1), y = h.rand(y0, y1 - 300); h.swipe(x, y, x + h.rand(900, 2600), y + h.rand(-50, 50), h.rand(70, 150)); } }, 0.45); h.ink('#ffffff', () => { for (let i = 0; i < 12; i++) { const x = h.rand(x0, x1), y = h.rand(y0 + 300, y1); h.swipe(x, y, x + h.rand(900, 2800), y + h.rand(-70, 20), h.rand(18, 60)); } }, 0.9); });
    },
    ground(h, st, box, b, V) {
      const y = V.gl, x0 = box.x0 + 250, x1 = box.x1 - 250;
      h.ink('#e2e2e4', () => { h.swipe(x0, y + 130, x1, y + 120, 170); h.swipe(x0 + 500, y + 280, x1 - 700, y + 285, 130); }, 0.9); h.ink(st.ink, () => { h.line([x0, y + 6, x1, y + 10], { w: 27 }); h.line([x0 + 200, y + 390, x1 - 400, y + 370], { w: 15, dry: 0.15 }); });
    },
    wall: {
      dark: [F('#9a9a98'), { t: 'streak', col: '#868684', a: 0.5, k: 4, w: [50, 160], len: [500, 2000] }], gray: [F('#d3d3d2'), { t: 'streak', col: '#c3c3c2', a: 0.5, k: 3, w: [50, 160], len: [500, 2000] }], light: [F('#efefee')], white: [F('#ffffff')],
      beige: [F('#f5ead2'), { t: 'streak', col: '#ecdcb9', a: 0.5, k: 3, w: [50, 160], len: [500, 1800] }], brown: [F('#c08f58'), { t: 'streak', col: '#a5763f', a: 0.5, k: 8, w: [20, 80], len: [400, 1600] }], wood: [F('#e6b978'), { t: 'bands', w: 110, cols: ['#dba75f', '#ebc58c', '#d39c50', '#e6b978'], a: 0.7, end: 5 }],
      navy: [F('#a9b9d4')], green: [F('#cfe0b4')],
    },
    roof: { dark: [F('#7b7c7f'), { t: 'streak', col: '#68696c', a: 0.5, k: 4, w: [50, 150], len: [400, 1600] }], gray: [F('#bfc0c1'), { t: 'streak', col: '#aeafb0', a: 0.5, k: 4, w: [50, 150], len: [400, 1600] }], brown: [F('#a9835b')] },
    band: { dark: [F('#5f6063')], gray: [F('#a3a4a6')], white: [F('#ffffff')], beige: [F('#e6d3a9')], brown: [F('#8d6538')], wood: [F('#d39c50')] },
    base: [F('#f0f0f4'), { t: 'streak', col: '#dddde6', a: 0.7, k: 3, w: [40, 120], len: [300, 1200] }], step: [F('#e3e3e8')],
    lines: { all: { col: '#77787a', pitch: 227.5, w: 9, a: 0.6, brk: 0.18 }, white: null, light: null, dark: { col: '#4c4d4f', pitch: 151.7, w: 10, a: 0.7, brk: 0.08 }, wood: { col: '#7d5523', pitch: 110, w: 11, a: 0.8, brk: 0.04 } },
    joint: { all: { col: '#4c4d4f', w: 0.6, a: 0.75 }, white: { col: '#8d8e90', w: 0.5, a: 0.6 } }, seam: { col: '#3c3d3f', w: 0.6, a: 0.8 },
    shade: { col: '#b4b8d2', a: 0.75 }, sill: null,
    glass: { frame: '#ffffff', spec: [F('#f2f6fb'), { t: 'gleam', a: 0.75, w: 190, col: '#d8e3f1' }], top: '#b4bdd2', topA: 0.55 },
    door: { spec: [F('#dfab63'), { t: 'bands', w: 110, cols: ['#d39c50', '#e6b978', '#c98f42'], a: 0.7, end: 5 }] },
    tree: 'dots', hedge: ['#c5e36f', '#86cf52', '#4faf3f'], person: '#6f7277', car: { body: '#ffffff', glass: [F('#dfe5ee'), { t: 'gleam', a: 0.6, w: 80 }] },
  },
};
