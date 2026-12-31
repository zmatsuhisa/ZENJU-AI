// 図面を読んだ結果（pdfread.js の interpret）と色の設定から、はじめの色と、塗るものの一覧を作る。
// 画面（app.js）と確認用のコマンド（scripts/check.mjs）の両方がこれを使う（同じ図面なら同じ塗りになる）。
import { NONE, colorHex, defaultColors, buildPaint, WALL_ORDER } from './core.js';
import { buildWallPaint } from './walls.js';
import { kisoRows, buildKisoPaint, kisoKey } from './kiso.js';
import { upperPaint } from './upper.js';

/** 2階の耐力壁の色の設定の名前（面材・筋かい） */
export const UPPER_KEYS = { men: 'up:2F', suji: 'up:2F:suji' };

/** 2階の耐力壁の設定の行（面材は茶、筋かいははじめは塗らない：現場の手書きに合わせる） */
export function upperRows(upper) {
  if (!upper) return [];
  const n = (kind) => upper.walls.filter((w) => w.kind === kind).length;
  return [
    { key: UPPER_KEYS.men, name: '2階の耐力壁（面材）の位置', n: n('men'), def: 'brown' },
    { key: UPPER_KEYS.suji, name: '2階の筋かいの位置', n: n('suji'), def: NONE },
  ].filter((r) => r.n);
}

/** 基礎の行（凡例のホールダウン・人通口、図面にある開口補強・梁符号・スラブ・独立基礎、基礎リストの鉄筋の本数） */
export function foundationRows(kiso) {
  if (!kiso) return [];
  const rows = kisoRows(kiso);
  // 鉄筋の本数は断面の見出しと同じ色で塗る。目立たせたいときのために、輪も付けられるようにしておく（はじめは付けない）
  const n = (kiso.lists || []).reduce((a, l) => a + l.rebars.filter((r) => !r.panel.unused).length, 0);
  if (n) rows.push({ key: kisoKey('rebar', ''), kind: 'rebar', text: '2-D13', name: '鉄筋の本数に輪を付ける（基礎リスト）', struck: false, n, def: NONE, ring: true });
  return rows;
}

/** はじめの色（保存してある色があれば、それを優先する） */
export function initialColors({ legend, walls, kiso, upper }, saved = {}) {
  const c = {};
  if (legend) Object.assign(c, defaultColors(legend.rows, saved));
  if (walls) Object.assign(c, defaultColors(walls.legend.rows, saved, WALL_ORDER));
  for (const r of [...upperRows(upper), ...foundationRows(kiso)]) {
    const sv = saved[r.key];
    c[r.key] = sv && (sv === NONE || colorHex(sv)) ? sv : (r.struck ? NONE : r.def);
  }
  return c;
}

/** 塗るものの一覧 */
export function paintAll({ legend, found, walls, kiso, upper, firstFloor }, colors) {
  const out = [];
  if (legend) out.push(...buildPaint(legend, found.marks, colors, { firstFloor }));
  if (walls) out.push(...buildWallPaint(walls.legend, walls.marks, colors, colorHex));
  if (upper) out.push(...upperPaint(upper, (kind) => colorHex(colors[UPPER_KEYS[kind]])));
  if (kiso) out.push(...buildKisoPaint(kiso, colors, colorHex));
  return out;
}
