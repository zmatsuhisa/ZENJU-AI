// 業者さんと色の設定。最初の11は「北欧」の配色（どの2色も見分けやすいよう、色の差 ΔE2000 を20以上にしてある）。
// 是正報告の凡例と同じ色の系統（クロス＝青、電気＝黄 …）で、建具屋さんだけ木の茶色にした。
// コーキング屋さん（墨色）・リペア屋さん（えんじ）・監督（深緑）はあとから足した。
// 設定画面で 名前・色・輪に出すか・並び を変えられる。保存先はこの端末のブラウザの中だけ。

// 補足でよく使う言葉（業者さんごと。設定で変えられる）
export const DEFAULT_NOTES = {
  cross: ['はがれ', '浮き', 'すき間', 'しわ', '継ぎ目', '汚れ', 'キズ'],
  denki: ['位置ずれ', '傾き', '不点灯', 'カバー浮き', '汚れ'],
  daiku: ['キズ', '凹み', 'すき間', '段差', '浮き', 'きしみ'],
  suido: ['水漏れ', 'ガタつき', 'コーキング切れ', '汚れ'],
  clean: ['汚れ', 'ほこり', '手あか', '拭き残し', 'シール跡'],
  sakan: ['ひび', '欠け', '段差', '汚れ'],
  toso: ['塗りむら', 'はみ出し', 'はがれ', '汚れ', 'タッチアップ'],
  tategu: ['建て付け', 'すき間', 'ガタつき', 'キズ', '調整'],
  caulk: ['切れ', '打ち忘れ', 'はみ出し', '汚れ', '色違い'],
  repair: ['キズ', '凹み', '欠け', '色違い'],
  kantoku: ['確認', '手配', '再検査', '説明', '写真待ち'],
};
export const COMMON_NOTES = ['キズ', '汚れ', 'すき間', '調整', '交換'];
export const notesOf = (t) => (t && Array.isArray(t.notes) ? t.notes : (t && DEFAULT_NOTES[t.id]) || COMMON_NOTES);
export const parseNotes = (s) => [...new Set(String(s || '').split(/[、,，\s]+/).map((x) => x.trim()).filter(Boolean))].slice(0, 20);

export const DEFAULT_TRADES = [
  { id: 'cross', name: 'クロス屋さん', color: '#3a62b0' },
  { id: 'denki', name: '電気屋さん', color: '#f0c04a' },
  { id: 'daiku', name: '大工さん', color: '#9a958c' },
  { id: 'suido', name: '水道屋さん', color: '#56bcc4' },
  { id: 'clean', name: 'クリーニング', color: '#c071b8' },
  { id: 'sakan', name: '左官屋さん', color: '#5fa16f' },
  { id: 'toso', name: '塗装屋さん', color: '#e06a4e' },
  { id: 'tategu', name: '建具屋さん', color: '#8a6447' },
  { id: 'caulk', name: 'コーキング屋さん', color: '#3b3f46' },
  { id: 'repair', name: 'リペア屋さん', color: '#a3324f' },
  { id: 'kantoku', name: '監督', color: '#14532d' },
].map((t) => ({ ...t, wheel: true, notes: DEFAULT_NOTES[t.id] }));

export const DEFAULT_SETTINGS = {
  trades: DEFAULT_TRADES,
  fit: 'contain', // contain = 写真の全体を見せる / cover = 枠いっぱいに入れる
  dateMode: 'photo', // photo = 撮影した日 / fixed = 決めた日
  fixedDate: '', // YYYY-MM-DD
  legend: true, // PDFの下に色の見本を入れる
  notesAfter: true, // 払ったあとに補足を入れる画面を出す
  planRotate: 'cw', // 場所を付ける画面で横長の図面を回す：cw 右 / ccw 左 / none 回さない
};

export const MAX_WHEEL = 12;
const KEY = 'zesei-shiwake.settings.v2';
// 設定の版。上がったときは、あとから足した最初の業者さんを、保存済みの設定にも足す
export const SETTINGS_VER = 4;
const ADDED = { 3: ['caulk', 'repair'], 4: ['kantoku'] };

export function cloneDefaults() {
  return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
}

// 保存されている設定を読む。壊れていたら最初の設定に戻す。
export function loadSettings(storage) {
  let raw = null;
  try { raw = storage && storage.getItem(KEY); } catch { raw = null; }
  if (!raw) return cloneDefaults();
  try {
    return normalizeSettings(upgrade(JSON.parse(raw)));
  } catch {
    return cloneDefaults();
  }
}

export function saveSettings(storage, settings) {
  try { storage && storage.setItem(KEY, JSON.stringify({ ...settings, ver: SETTINGS_VER })); return true; } catch { return false; }
}

// 前の版で保存した設定に、あとから足した業者さんを足す（自分で消した業者さんは、版を上げたあとは戻さない）
export function upgrade(s) {
  if (!s || !Array.isArray(s.trades)) return s;
  const from = Number(s.ver) || 2;
  const trades = s.trades.slice();
  for (let v = from + 1; v <= SETTINGS_VER; v++) {
    for (const id of ADDED[v] || []) {
      if (trades.some((t) => t && t.id === id)) continue;
      const t = DEFAULT_TRADES.find((x) => x.id === id);
      const onWheel = trades.filter((x) => x && x.wheel !== false).length;
      trades.push({ ...t, wheel: onWheel < MAX_WHEEL });
    }
  }
  return { ...s, trades };
}

export function normalizeSettings(s) {
  const d = cloneDefaults();
  const trades = Array.isArray(s && s.trades) ? s.trades
    .filter((t) => t && typeof t.name === 'string' && isColor(t.color))
    .map((t, i) => {
      const id = String(t.id || `t${i}`);
      const notes = Array.isArray(t.notes) ? t.notes.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()).slice(0, 20) : (DEFAULT_NOTES[id] || COMMON_NOTES);
      return { id, name: t.name.trim() || '名前なし', color: t.color.toLowerCase(), wheel: t.wheel !== false, notes };
    })
    : d.trades;
  return {
    trades: trades.length ? trades : d.trades,
    fit: s && s.fit === 'cover' ? 'cover' : 'contain',
    dateMode: s && s.dateMode === 'fixed' ? 'fixed' : 'photo',
    fixedDate: s && /^\d{4}-\d{2}-\d{2}$/.test(s.fixedDate || '') ? s.fixedDate : '',
    legend: !(s && s.legend === false),
    notesAfter: !(s && s.notesAfter === false),
    planRotate: s && ['cw', 'ccw', 'none'].includes(s.planRotate) ? s.planRotate : 'cw',
    ver: SETTINGS_VER,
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

