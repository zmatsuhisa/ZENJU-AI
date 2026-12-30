// 作風（5種）。お手本6枚から実測した色と塗り方をデータにしたもの
// mat: 材料ごとの塗り方（paint.js の指示の並び） / floor: 床の材料 / zone: 部屋の種類ごとの床の上書き

const EN = '"Architects Daughter"', JA = '"Yomogi"';

const F = (col, a = 1) => ({ t: 'fill', col, a });

/** 方眼フリーハンド：薄い方眼の上に、炭色のべた壁＋黄緑の木＋青緑の水 */
const hougan = {
  id: 'hougan', name: '方眼フリーハンド', note: '方眼紙に、濃い壁と黄緑の木',
  paper: '#fdfdfb', ink: '#23282b', dark: '#2f3634', pen: 23, wob: 1, font: { en: EN, ja: JA }, lang: 'en',
  grid: { pitch: 910, col: '#8b8d8f', a: 0.55, w: 7 },
  wall: { mode: 'solid', col: '#39423f', rough: 9, edge: '#1d2422', edgeW: 15 },
  shadow: { col: '#a7a9ab', a: 0.62, dx: 62, dy: 58 },
  leaf: ['#e3efc0', '#c0dc74', '#a2c44c', '#7fa339'], tree: 'double',
  mat: {
    table: [F('#e9e2bb'), { t: 'bands', w: 95, cols: ['#ddd49f', '#e8e0b6', '#cfc489', '#e4dbad'], a: 0.7, gap: 6 }, { t: 'hatch', pitch: 88, w: 9, col: '#6d6a45', a: 0.75, brk: 0.12 }, { t: 'grain', kind: 'marker', a: 0.6 }],
    board: [F('#e6deb2'), { t: 'bands', w: 100, cols: ['#d8ce96', '#e3daa9', '#c9bd80'], a: 0.7 }, { t: 'hatch', pitch: 92, w: 9, col: '#67633f', a: 0.7, brk: 0.12 }],
    shelf: [F('#e9e2bb'), { t: 'bands', w: 95, cols: ['#ddd49f', '#cfc489', '#e4dbad'], a: 0.75, gap: 5 }, { t: 'hatch', pitch: 86, w: 9, col: '#67633f', a: 0.7, brk: 0.1 }],
    counter: [{ t: 'blots', cols: ['#eef0ef'], a: 0.6, k: 2 }],
    chair: [F('#c4c6c7'), { t: 'streak', col: '#aeb1b3', a: 0.6, k: 14, w: [20, 60], len: [120, 300] }],
    sofa: [F('#e4e5e5')], seat: [F('#bfc2c3'), { t: 'streak', col: '#a9adaf', a: 0.5, k: 10, w: [30, 80], len: [200, 500] }], cushion: null,
    rug: [{ t: 'blots', cols: ['#d9dadb', '#cfd1d2'], a: 0.75, k: 9, r: [120, 300] }],
    sheet: null, blanket: [{ t: 'streak', col: '#e6e8e8', a: 0.9, k: 4, w: [60, 140], len: [600, 1400] }],
    ceramic: null, stove: null, box: null, stone: [F('#c3c4c4'), { t: 'streak', col: '#a9abab', a: 0.6, k: 10, w: [20, 50], len: [80, 200] }],
    water: [F('#7fbfc0'), { t: 'streak', col: '#4c9fa3', a: 0.7, k: 16, w: [25, 80], len: [120, 380], o: 'x' }, { t: 'gleam', a: 0.65, w: 60 }],
    bathwater: [F('#8cc6c6'), { t: 'streak', col: '#4a9ca1', a: 0.75, k: 10, w: [40, 130], len: [250, 800] }, { t: 'blots', cols: ['#ffffff'], a: 0.85, k: 5, r: [60, 170] }],
    pick: [F('#8cc6c6')],
  },
  floor: {
    wood: [{ t: 'hatch', pitch: 82, w: 8, col: '#a8abad', a: 0.75, brk: 0.32, o: 'h' }, { t: 'blots', cols: ['#eceded', '#e4e6e6'], a: 0.5, k: 0.5, r: [200, 520] }],
    vinyl: null, bath: null, plain: null, void: null, stairs: null,
    tile: [{ t: 'blots', cols: ['#e9e7e2', '#dedcd7'], a: 0.6, k: 1.3, r: [220, 620] }, { t: 'dots', col: '#5b5f60', k: 7, r: [5, 10], a: 0.8 }],
    concrete: [{ t: 'blots', cols: ['#e9e7e2', '#dcdad6'], a: 0.65, k: 1.3, r: [250, 700] }, { t: 'dots', col: '#5b5f60', k: 7, r: [5, 10], a: 0.8 }],
    carpet: [{ t: 'dots', col: '#8a8d8e', k: 40, r: [5, 9], a: 0.7 }],
    tatami: [F('#e2ebc3'), { t: 'blots', cols: ['#d2dfa6', '#cbd99a', '#eaf0d3'], a: 0.6, k: 2, r: [250, 700] }, { t: 'grid', pitch: 910, w: 13, col: '#39423f', brk: 0.05 }],
    deck: [F('#e6deb6'), { t: 'bands', w: 150, cols: ['#ddd3a2', '#e9e2bd', '#d0c48c', '#e3d9ac'], a: 0.75, gap: 8 }, { t: 'grain', kind: 'marker', a: 0.8 }, { t: 'hatch', pitch: 150, w: 14, col: '#3a3d33', a: 0.9, brk: 0.12, over: 20 }],
    grass: [{ t: 'blots', cols: ['#dbe9b3', '#c7dd8c'], a: 0.6, k: 1.2, r: [150, 420] }, { t: 'dots', col: '#3d4443', k: 8, r: [5, 9], a: 0.7 }],
  },
  zone: { kitchen: 'wood', closet: 'plain', wc: 'plain', utility: 'plain', sanitary: 'plain', pantry: 'wood', wic: 'wood' },
  car: [{ body: null, glass: [F('#3b4245'), { t: 'gleam', a: 0.18, w: 60 }] }],
  site: { ground: [{ t: 'dots', col: '#5b5f60', k: 0.9, r: [5, 11], a: 0.75 }], joint: '#a9c56c', road: '#b9bbbd', hedge: ['#dbe9b3', '#c0dc74', '#a2c44c'], line: '#33383a' },
};

/** 色えんぴつ・マーカー：淡い黄の床板、水色の水まわり、立体感のある木 */
const enpitsu = {
  id: 'enpitsu', name: '色えんぴつマーカー', note: '淡い黄の床板と、立体感のある木',
  paper: '#ffffff', ink: '#33363a', dark: '#3c3d42', pen: 21, wob: 1, font: { en: EN, ja: JA }, lang: 'en',
  grid: null,
  wall: { mode: 'solid', col: '#45474a', rough: 7, edge: '#1f2225', edgeW: 16, thin: 0.62 },
  shadow: { col: '#a4a2ad', a: 0.6, dx: 58, dy: 62 },
  leaf: ['#d9e8a0', '#b4cf74', '#86aa4e', '#4f7736'], tree: 'marker',
  mat: {
    table: [F('#a79fac'), { t: 'streak', col: '#8b8494', a: 0.55, k: 10, w: [40, 110], len: [250, 700] }, { t: 'gleam', a: 0.55, w: 120 }, { t: 'grain', kind: 'marker', a: 0.5 }],
    board: [F('#a47c55'), { t: 'streak', col: '#83603f', a: 0.55, k: 16, w: [12, 45], len: [250, 900] }, { t: 'streak', col: '#c39b72', a: 0.5, k: 10, w: [10, 35], len: [250, 800] }, { t: 'grain', kind: 'pencil', a: 0.5 }],
    shelf: [F('#ab845c'), { t: 'streak', col: '#83603f', a: 0.5, k: 18, w: [12, 45], len: [250, 900] }, { t: 'streak', col: '#c8a27a', a: 0.55, k: 12, w: [10, 35], len: [250, 800] }, { t: 'grain', kind: 'pencil', a: 0.55 }],
    counter: [F('#fbfbfa'), { t: 'streak', col: '#dfe3e7', a: 0.7, k: 5, w: [30, 90], len: [200, 700] }],
    chair: [F('#c69c67'), { t: 'streak', col: '#9f7747', a: 0.6, k: 26, w: [15, 45], len: [100, 300] }, { t: 'grain', kind: 'pencil', a: 0.5 }],
    sofa: [F('#d5d9df')], seat: [F('#e3e7ec'), { t: 'streak', col: '#bcc3cd', a: 0.6, k: 10, w: [30, 90], len: [200, 500] }, { t: 'light', k: 1, r: [200, 420], a: 0.8 }], cushion: [F('#7fa9ab'), { t: 'streak', col: '#44777d', a: 0.6, k: 50, w: [10, 26], len: [60, 180] }],
    rug: [F('#eceded', 0.9), { t: 'streak', col: '#d3d6d9', a: 0.6, k: 9, w: [25, 90], len: [250, 900] }, { t: 'grain', kind: 'pencil', a: 0.7 }],
    sheet: [F('#f8f9fa')], blanket: [F('#cfd9e2'), { t: 'streak', col: '#aebccb', a: 0.55, k: 7, w: [40, 120], len: [300, 1100] }, { t: 'light', k: 0.8, r: [350, 600], a: 0.75 }, { t: 'grain', kind: 'pencil', a: 0.4 }],
    ceramic: [F('#fbfcfd')], stove: [F('#f1f2f3')], box: [F('#d6d7de'), { t: 'streak', col: '#b9bac6', a: 0.6, k: 16, w: [30, 80], len: [150, 400] }], stone: [F('#cfd0d2')],
    water: [F('#bcdde4'), { t: 'streak', col: '#86bac8', a: 0.6, k: 18, w: [20, 60], len: [80, 260] }, { t: 'gleam', a: 0.6, w: 50 }],
    bathwater: [F('#c3e0e8'), { t: 'streak', col: '#8fbdca', a: 0.55, k: 8, w: [40, 120], len: [250, 700] }, { t: 'gleam', a: 0.7, w: 110 }],
  },
  floor: {
    wood: [F('#f6f3df'), { t: 'bands', w: 118, cols: ['#f3efd4', '#efe9c6', '#f8f6e8', '#e9e2b9', '#f2edcf', '#f5f2dc'], a: 0.95, o: 'v', end: 26, base: 1 }, { t: 'bands', w: 118, cols: ['#dccf96', '#d5c78a'], a: 0.5, skip: 0.86, o: 'v', end: 200, base: 1 }, { t: 'light', k: 0.24, r: [600, 1300], a: 0.85 }, { t: 'grain', kind: 'pencil', a: 0.55 }, { t: 'hatch', pitch: 118, w: 8, col: '#a99b62', a: 0.6, brk: 0.16, o: 'v', base: 1 }],
    vinyl: [F('#dcecf1'), { t: 'blots', cols: ['#c4dde6', '#b9d6e1'], a: 0.5, k: 1.4, r: [220, 560] }, { t: 'light', k: 0.7, r: [350, 700], a: 0.8 }, { t: 'grain', kind: 'pencil', a: 0.5 }],
    bath: [F('#d3e8ef'), { t: 'blots', cols: ['#b5d5e0'], a: 0.5, k: 1.6, r: [220, 520] }, { t: 'light', k: 0.7, r: [300, 600], a: 0.85 }, { t: 'grain', kind: 'pencil', a: 0.5 }],
    plain: null, void: null, stairs: [{ t: 'light', a: 0.1 }],
    tile: [F('#eeedf2'), { t: 'blots', cols: ['#dedde6'], a: 0.6, k: 0.8, r: [300, 700] }, { t: 'grid', pitch: 303, w: 9, col: '#8b8e96', a: 0.8, brk: 0.06 }],
    concrete: [F('#ebebee'), { t: 'blots', cols: ['#d8d8de', '#e2e2e7'], a: 0.6, k: 1, r: [300, 800] }, { t: 'light', k: 0.3, r: [500, 900], a: 0.7 }],
    carpet: [F('#ecebe8'), { t: 'grain', kind: 'pencil', a: 0.8 }],
    tatami: [F('#f0eec8'), { t: 'blots', cols: ['#d8dc92', '#e6e8b4', '#c9d07c'], a: 0.55, k: 2, r: [260, 620] }, { t: 'light', k: 0.5, r: [400, 800], a: 0.75 }, { t: 'grain', kind: 'pencil', a: 0.6 }, { t: 'grid', pitch: 910, w: 13, col: '#565a4a', a: 0.9, brk: 0.04 }],
    deck: [F('#a28263'), { t: 'bands', w: 150, cols: ['#97785a', '#ad8d6d', '#8a6c4f', '#b79878', '#9d7e60'], a: 0.85, end: 20 }, { t: 'streak', col: '#6f543b', a: 0.4, k: 7, w: [10, 30], len: [300, 1300] }, { t: 'light', k: 0.2, r: [500, 900], a: 0.35 }, { t: 'grain', kind: 'pencil', a: 0.45 }, { t: 'hatch', pitch: 150, w: 13, col: '#4b3a2b', a: 0.85, brk: 0.05 }],
    grass: [F('#e5efc6', 0.8), { t: 'blots', cols: ['#c5da90', '#a9c56c'], a: 0.55, k: 2, r: [120, 360] }, { t: 'grain', kind: 'pencil', a: 0.7 }],
  },
  zone: { kitchen: 'wood', wic: 'wood', pantry: 'wood' },
  car: [{ body: null, glass: [F('#2c2e35'), { t: 'gleam', a: 0.2, w: 40 }], gleam: true }],
  site: { ground: null, joint: '#93b46a', road: '#8e93a0', hedge: ['#cfe19a', '#a3c263', '#6f9244'], line: '#3a3d42', ent: '#d0342c' },
};

/** 茶マーカー：焦げ茶の木、オリーブの畳、くすみ赤の布。濃いめで渋い */
const cha = {
  id: 'cha', name: '茶マーカー', note: '焦げ茶の木とオリーブの畳。渋い色',
  paper: '#f6f4f0', ink: '#332f2a', dark: '#2f2b27', pen: 20, wob: 1.1, font: { en: EN, ja: JA }, lang: 'ja',
  grid: null,
  wall: { mode: 'solid', col: '#55503f', rough: 8, edge: '#2b271f', edgeW: 15, thin: 0.72 },
  shadow: { col: '#a19ca6', a: 0.72, dx: -78, dy: -70 },
  leaf: ['#93a869', '#768f4f', '#556e38', '#3d5229'], tree: 'branch',
  mat: {
    table: [F('#96724f'), { t: 'bands', w: 60, cols: ['#7c5a3b', '#a9845e', '#8b6746', '#5f432b', '#b6926b'], a: 0.75, end: 10 }, { t: 'streak', col: '#4b3421', a: 0.55, k: 22, w: [6, 18], len: [200, 700] }],
    board: [F('#96724f'), { t: 'bands', w: 60, cols: ['#7c5a3b', '#a9845e', '#8b6746', '#5f432b', '#b6926b'], a: 0.75, end: 10 }, { t: 'streak', col: '#4b3421', a: 0.55, k: 22, w: [6, 18], len: [200, 700] }],
    shelf: [F('#efd9c3'), { t: 'bands', w: 70, cols: ['#e6cbb0', '#f3e2d0', '#dfc1a3'], a: 0.6 }],
    counter: [F('#fdfcfa')],
    chair: [F('#b9686a'), { t: 'streak', col: '#94474b', a: 0.45, k: 22, w: [15, 50], len: [100, 300] }],
    sofa: [F('#a9585b')], seat: [F('#bd7072'), { t: 'streak', col: '#a05357', a: 0.45, k: 9, w: [30, 90], len: [200, 500] }], cushion: null,
    rug: [F('#e9e4da', 0.9), { t: 'dots', col: '#a49b8b', k: 30, r: [5, 9], a: 0.7 }],
    sheet: [F('#fbf9f5')], blanket: [F('#b86a6b'), { t: 'streak', col: '#a05357', a: 0.45, k: 6, w: [50, 140], len: [300, 1200] }, { t: 'dots', col: '#6f3438', k: 8, r: [6, 11], a: 0.6 }],
    ceramic: [F('#fdfcfa')], stove: [F('#f4f1ea')], box: [F('#fbf9f5')], stone: [F('#cdc7bb')],
    water: [F('#6fa5a8'), { t: 'streak', col: '#437c82', a: 0.5, k: 16, w: [20, 70], len: [100, 300] }, { t: 'gleam', a: 0.35, w: 50 }],
    bathwater: [F('#6fa5a8'), { t: 'streak', col: '#437c82', a: 0.5, k: 8, w: [50, 140], len: [250, 800] }, { t: 'gleam', a: 0.35, w: 90 }],
  },
  floor: {
    wood: null, vinyl: null, plain: null, void: null, stairs: null, carpet: null,
    bath: [{ t: 'grid', pitch: 455, w: 9, col: '#837c6e', a: 0.6 }],
    tile: [{ t: 'dots', col: '#4d473d', k: 14, r: [6, 12], a: 0.75 }, { t: 'grid', pitch: 455, w: 10, col: '#6d675b', a: 0.75, brk: 0.04 }],
    concrete: [{ t: 'dots', col: '#4d473d', k: 14, r: [6, 12], a: 0.75 }],
    tatami: [F('#aeb267'), { t: 'bands', w: 455, cols: ['#a3a85a', '#b8bc75', '#a9ae62'], a: 0.55, o: 'v', end: 5 }, { t: 'streak', col: '#8d924a', a: 0.3, k: 5, w: [30, 110], len: [300, 900] }, { t: 'grid', pitch: 910, w: 13, col: '#3f3c2c', brk: 0.03 }],
    deck: [F('#a8835d'), { t: 'bands', w: 118, cols: ['#8f6a47', '#bd9872', '#9d7751', '#7a5839', '#c9a680'], a: 0.8, end: 12 }, { t: 'streak', col: '#4b3421', a: 0.6, k: 9, w: [7, 20], len: [300, 1500] }, { t: 'hatch', pitch: 118, w: 11, col: '#40301f', a: 0.85, brk: 0.04 }],
    grass: [F('#b0b46c'), { t: 'blots', cols: ['#9da35a', '#bcc07e'], a: 0.55, k: 2, r: [160, 460] }, { t: 'dots', col: '#4a4c26', k: 22, r: [6, 12], a: 0.8 }],
  },
  zone: { kitchen: 'plain', wic: 'plain', pantry: 'plain' },
  car: [{ body: [F('#a08a6d'), { t: 'streak', col: '#7d684d', a: 0.5, k: 7, w: [40, 130], len: [400, 1500] }], glass: [F('#6d5b45'), { t: 'gleam', a: 0.4, w: 60 }], roof: [F('#c0ab8d'), { t: 'dots', col: '#4b3f2e', k: 5, r: [6, 10], a: 0.6 }] }, { body: [F('#b05a5c'), { t: 'streak', col: '#8d3f43', a: 0.45, k: 7, w: [40, 130], len: [400, 1500] }], glass: [F('#6f3b3c'), { t: 'gleam', a: 0.4, w: 60 }], roof: [F('#c4787a')] }],
  site: { ground: null, joint: '#5c564b', road: '#a3968a', hedge: ['#b0b46c', '#8d9a55', '#556e38'], line: '#8a7a6b' },
};

/** 淡彩：白い床に、にじむ緑と淡い色。寸法や日本語の字が似合う */
const tansai = {
  id: 'tansai', name: '淡彩', note: '白い床に、にじむ緑。やさしい水彩',
  paper: '#ffffff', ink: '#3b3b3b', dark: '#3f4246', pen: 19, wob: 1.05, font: { en: EN, ja: JA }, lang: 'ja',
  grid: null,
  wall: { mode: 'double', col: '#f0f0ee', rough: 5, edge: '#333333', edgeW: 22, thin: 0.6 },
  shadow: null,
  leaf: ['#b9dc98', '#8fc06c', '#5f9a48', '#3f7a33'], tree: 'wash',
  mat: {
    table: [F('#f6e6b4'), { t: 'blots', cols: ['#efd993'], a: 0.5, k: 3, r: [120, 320] }, { t: 'edge', col: '#cfae5e', a: 0.22, w: 28 }],
    board: [F('#f0d9a0'), { t: 'edge', col: '#b98f45', a: 0.28, w: 30 }],
    shelf: [F('#efdcae'), { t: 'edge', col: '#b99654', a: 0.25, w: 30 }, { t: 'hatch', pitch: 130, w: 8, col: '#9b7f4c', a: 0.6, brk: 0.1 }],
    counter: [F('#ecebec'), { t: 'edge', col: '#a7a7ab', a: 0.3, w: 34 }],
    chair: [F('#ecd9ad'), { t: 'edge', col: '#b99654', a: 0.3, w: 24 }],
    sofa: [F('#6f8fd0'), { t: 'edge', col: '#3d5ba0', a: 0.4, w: 40 }], seat: [F('#5d80c8'), { t: 'blots', cols: ['#4a6db8', '#86a3dc'], a: 0.5, k: 5, r: [100, 300] }], cushion: [F('#cfdcf4')],
    rug: [F('#f0ece2', 0.9), { t: 'edge', col: '#c9bfa9', a: 0.25, w: 40 }],
    sheet: [F('#ffffff')], blanket: [F('#dbe7c4'), { t: 'blots', cols: ['#c7d9a4', '#e9f0da'], a: 0.6, k: 2.5, r: [200, 500] }, { t: 'edge', col: '#9db56e', a: 0.25, w: 40 }],
    ceramic: [F('#ffffff')], stove: [F('#c9c9cd')], box: [F('#ffffff')], stone: [F('#dcdcdc'), { t: 'edge', col: '#9a9a9a', a: 0.3, w: 24 }],
    water: [F('#b6d9f1'), { t: 'blots', cols: ['#8fc3e6'], a: 0.6, k: 10, r: [60, 160] }, { t: 'edge', col: '#5b9fcf', a: 0.35, w: 26 }],
    bathwater: [F('#bcdcf2'), { t: 'blots', cols: ['#94c6e8', '#dceef9'], a: 0.6, k: 5, r: [120, 320] }, { t: 'edge', col: '#5b9fcf', a: 0.35, w: 40 }],
  },
  floor: {
    wood: null, vinyl: [F('#eef6fb', 0.9), { t: 'blots', cols: ['#dcecf6'], a: 0.6, k: 1.2, r: [250, 600] }], bath: [F('#e9f3fa'), { t: 'edge', col: '#a9cbe2', a: 0.3, w: 60 }], void: null, stairs: null, carpet: [F('#f5efe4')],
    plain: [F('#f6dcea'), { t: 'blots', cols: ['#f0c8dd', '#fae9f2'], a: 0.6, k: 3, r: [140, 380] }, { t: 'edge', col: '#d893b7', a: 0.28, w: 46 }],
    tile: [F('#ececec'), { t: 'blots', cols: ['#dedede', '#f5f5f5'], a: 0.6, k: 1.6, r: [250, 650] }, { t: 'edge', col: '#a3a3a3', a: 0.25, w: 60 }, { t: 'grid', pitch: 303, w: 8, col: '#8d8d8d', a: 0.7, brk: 0.08 }],
    concrete: [F('#ebebea'), { t: 'blots', cols: ['#dcdcdb', '#f5f5f4'], a: 0.6, k: 1.4, r: [280, 700] }, { t: 'edge', col: '#a3a3a3', a: 0.25, w: 60 }],
    tatami: [F('#d5ecac'), { t: 'blots', cols: ['#c0e08c', '#e4f3c6'], a: 0.6, k: 2, r: [250, 650] }, { t: 'edge', col: '#8dba4e', a: 0.3, w: 60 }, { t: 'grid', pitch: 910, w: 11, col: '#4a5a34', brk: 0.05 }],
    deck: [F('#efdcb4'), { t: 'blots', cols: ['#e4c98f', '#f6ead0'], a: 0.5, k: 1.4, r: [250, 600] }, { t: 'edge', col: '#b88f4a', a: 0.28, w: 60 }, { t: 'hatch', pitch: 150, w: 10, col: '#8a6b3b', a: 0.75, brk: 0.1 }],
    grass: [{ t: 'blots', cols: ['#cfe8ae', '#b9dc98', '#dff0c8'], a: 0.6, k: 1.6, r: [350, 900] }],
  },
  zone: { kitchen: 'plainwhite', wic: 'plain', pantry: 'plain', shoes: 'tile' },
  car: [{ body: null, glass: [F('#d5dde4')], roof: null }],
  site: { ground: null, joint: '#a9cf86', road: '#d7d7d9', hedge: ['#cfe8ae', '#a9d285', '#7cb45c'], line: '#555' },
};

/** グレー壁サインペン：グレーのべた壁に、だいだいの木目と日本語の字 */
const hai = {
  id: 'hai', name: 'グレー壁サインペン', note: '白い床に、だいだいの木目ともくもくの木',
  paper: '#ffffff', ink: '#2f2f2f', dark: '#3a3a3c', pen: 19, wob: 0.9, font: { en: EN, ja: JA }, lang: 'ja',
  grid: null,
  wall: { mode: 'solid', col: '#8b8b87', rough: 6, edge: '#3a3a3a', edgeW: 17 },
  shadow: null,
  leaf: ['#c5e36f', '#86cf52', '#4faf3f', '#378a30'], tree: 'cloud',
  mat: {
    table: [F('#e9c998'), { t: 'bands', w: 80, cols: ['#dcb47a', '#ebcf9f', '#d3a868', '#e3c08a'], a: 0.75, end: 5 }, { t: 'hatch', pitch: 80, w: 9, col: '#7d5a2c', a: 0.8, brk: 0.05 }],
    board: [F('#d9ae76'), { t: 'streak', col: '#bd8c4f', a: 0.5, k: 16, w: [14, 50], len: [250, 900] }, { t: 'streak', col: '#ecd0a4', a: 0.6, k: 8, w: [12, 40], len: [250, 800] }],
    shelf: [F('#e6c491'), { t: 'bands', w: 85, cols: ['#dcb47a', '#ebcf9f', '#d3a868'], a: 0.7, end: 5 }, { t: 'hatch', pitch: 85, w: 10, col: '#6f4f25', a: 0.8, brk: 0.05 }],
    counter: [F('#ffffff'), { t: 'streak', col: '#e6e6e6', a: 0.8, k: 5, w: [30, 90], len: [200, 700] }],
    chair: [F('#ffffff'), { t: 'streak', col: '#dfdfe0', a: 0.8, k: 14, w: [20, 60], len: [100, 300] }],
    sofa: [F('#f3f3f1')], seat: [F('#fbfbfa')], cushion: [F('#f0a54a')],
    rug: [F('#f4f1ea', 0.9)],
    sheet: [F('#ffffff')], blanket: [F('#e7eef2'), { t: 'streak', col: '#cfdde5', a: 0.7, k: 6, w: [50, 130], len: [300, 1100] }],
    ceramic: [F('#ffffff')], stove: [F('#5c5d60')], box: [F('#ffffff')], stone: [F('#d5d5d3')],
    water: [F('#8fd0f2'), { t: 'streak', col: '#63b9e8', a: 0.5, k: 14, w: [20, 70], len: [100, 300] }],
    bathwater: [F('#8fd0f2'), { t: 'streak', col: '#63b9e8', a: 0.5, k: 7, w: [50, 140], len: [250, 800] }],
  },
  floor: {
    wood: null, vinyl: null, bath: null, plain: null, void: null, stairs: null, carpet: null,
    tile: [{ t: 'grid', pitch: 303, w: 12, col: '#4a4a4a', a: 0.95, brk: 0.03 }],
    concrete: [{ t: 'blots', cols: ['#ededec'], a: 0.7, k: 1, r: [300, 800] }, { t: 'dots', col: '#777', k: 10, r: [5, 10], a: 0.6 }],
    tatami: [{ t: 'light', a: 0.1 }, { t: 'edge', col: '#a9dc9b', a: 0.55, w: 95 }, { t: 'grid', pitch: 910, w: 16, col: '#4c8b49', brk: 0.02 }],
    deck: [F('#e6c491'), { t: 'bands', w: 120, cols: ['#dcb47a', '#ebcf9f', '#d3a868', '#e3c08a'], a: 0.75, end: 6 }, { t: 'hatch', pitch: 120, w: 13, col: '#5f431f', a: 0.9, brk: 0.03 }],
    grass: [{ t: 'blots', cols: ['#c5e36f', '#86cf52'], a: 0.7, k: 1.4, r: [40, 95] }],
  },
  zone: { kitchen: 'plain' },
  car: [{ body: [F('#c9c7c8'), { t: 'streak', col: '#aaa7a9', a: 0.5, k: 6, w: [60, 160], len: [500, 1600] }], glass: [F('#f4f6f9')], roof: [F('#aca9ab')] }, { body: [F('#f1e24e')], glass: [F('#f4f6f9')], roof: [F('#f5ea77')] }],
  site: { ground: null, joint: '#8fc06c', road: '#cfcfcf', hedge: ['#c5e36f', '#86cf52', '#4faf3f'], line: '#444' },
};

export const STYLES = [hougan, enpitsu, cha, tansai, hai];
export const styleOf = (id) => STYLES.find((s) => s.id === id) || STYLES[0];
