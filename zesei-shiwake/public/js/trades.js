// 業者さんと色の設定。最初の8つは、是正報告の凡例（手書きの色の丸）の色に合わせている。
// 設定画面で 名前・色・輪に出すか・並び を変えられる。保存先はこの端末のブラウザの中だけ。

export const DEFAULT_TRADES = [
  { id: 'cross', name: 'クロス屋さん', color: '#5b5ce0' },
  { id: 'denki', name: '電気屋さん', color: '#f3e23a' },
  { id: 'daiku', name: '大工さん', color: '#9a9a9a' },
  { id: 'suido', name: '水道屋さん', color: '#4fe0ef' },
  { id: 'clean', name: 'クリーニング', color: '#9450c0' },
  { id: 'sakan', name: '左官屋さん', color: '#5fd65a' },
  { id: 'toso', name: '塗装屋さん', color: '#a4544e' },
  { id: 'tategu', name: '建具屋さん', color: '#86a457' },
].map((t) => ({ ...t, wheel: true }));

export const DEFAULT_SETTINGS = {
  trades: DEFAULT_TRADES,
  fit: 'contain', // contain = 写真の全体を見せる / cover = 枠いっぱいに入れる
  dateMode: 'photo', // photo = 撮影した日 / fixed = 決めた日
  fixedDate: '', // YYYY-MM-DD
  legend: true, // PDFの下に色の見本を入れる
};

export const MAX_WHEEL = 12;
const KEY = 'zesei-shiwake.settings.v1';

export function cloneDefaults() {
  return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
}

// 保存されている設定を読む。壊れていたら最初の設定に戻す。
export function loadSettings(storage) {
  let raw = null;
  try { raw = storage && storage.getItem(KEY); } catch { raw = null; }
  if (!raw) return cloneDefaults();
  try {
    return normalizeSettings(JSON.parse(raw));
  } catch {
    return cloneDefaults();
  }
}

export function saveSettings(storage, settings) {
  try { storage && storage.setItem(KEY, JSON.stringify(settings)); return true; } catch { return false; }
}

export function normalizeSettings(s) {
  const d = cloneDefaults();
  const trades = Array.isArray(s && s.trades) ? s.trades
    .filter((t) => t && typeof t.name === 'string' && isColor(t.color))
    .map((t, i) => ({ id: String(t.id || `t${i}`), name: t.name.trim() || '名前なし', color: t.color.toLowerCase(), wheel: t.wheel !== false }))
    : d.trades;
  return {
    trades: trades.length ? trades : d.trades,
    fit: s && s.fit === 'cover' ? 'cover' : 'contain',
    dateMode: s && s.dateMode === 'fixed' ? 'fixed' : 'photo',
    fixedDate: s && /^\d{4}-\d{2}-\d{2}$/.test(s.fixedDate || '') ? s.fixedDate : '',
    legend: !(s && s.legend === false),
  };
}

export function isColor(c) {
  return typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);
}

// 輪に出す業者さん（多すぎると払い分けにくいので上限あり）
export function wheelTrades(settings) {
  return settings.trades.filter((t) => t.wheel).slice(0, MAX_WHEEL);
}

// 写真についている印（{id} か {name,color}）を、名前と色にする。
// 設定で色を変えたら、もう仕分けた写真にもその色が使われる。
export function resolveMark(mark, settings) {
  if (!mark) return null;
  if (mark.id) {
    const t = settings.trades.find((x) => x.id === mark.id);
    if (t) return { name: t.name, color: t.color };
    if (mark.name && mark.color) return { name: mark.name, color: mark.color };
    return null;
  }
  return { name: mark.name, color: mark.color };
}

// 明るい色の上には黒い字、暗い色の上には白い字
export function textColorOn(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#222222' : '#ffffff';
}
