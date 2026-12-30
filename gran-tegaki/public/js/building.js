// 平面図（1階・2階）と立面図（東西南北）から、斜めの外観に使う家の立体を作る
import { place, ORDER } from './place.js';
import { buildHouse } from './house.js';
import { dress } from './skin.js';
import { corners } from './persdraw.js';

/** 角の呼び名：南の面と東の面が見える角なら「南東」。方位が分からない図面は、平面図の上での向きで呼ぶ */
function cornerName(a, b, dirs) {
  const d = [dirs[a], dirs[b]], ns = d.find((v) => v === '南' || v === '北'), ew = d.find((v) => v === '東' || v === '西');
  return ns && ew ? ns + ew : { rb: '右下', bl: '左下', lt: '左上', tr: '右上' }[[a, b].sort((p, q) => 'rblt'.indexOf(p) - 'rblt'.indexOf(q)).join('')] || '右上';
}

/** 立面図のない側の方位を、ほかの側からおぎなう（平面図の上で 下→左→上→右 とまわると、南→西→北→東 とまわる） */
function allDirs(dirs) {
  const S = 'bltr', D = '南西北東', s = Object.keys(dirs).find((k) => dirs[k] && D.includes(dirs[k])); if (!s) return dirs;
  const o = {}, n = D.indexOf(dirs[s]) - S.indexOf(s) + 4; for (const k of S) o[k] = dirs[k] || D[(S.indexOf(k) + n) % 4]; return o;
}

/**
 * @returns {{ ok, reason, H, dirs, views, sides, guess }}
 *  H：描くための立体（persdraw.js に渡す）、views：4つの角 [{ az, name, sides:[面, 面], score }]（見せたい順ではなく時計回り）、best：はじめに見せる角の番号、sides：面 → 立面の番号、guess：立面図がなく、平面図から推し量った側の方位
 */
export function makeBuilding(plans, elevs) {
  const P = place(plans, elevs); if (!P.ok) return { ok: false, reason: P.reason || 'nofit' };
  const raw = buildHouse(P); if (!raw) return { ok: false, reason: 'noview' }; // となり合う2方向がそろっていない
  const h = dress(raw, P), dirs = {}, sides = {}; for (const s of ORDER) if (P.sides[s]) { dirs[s] = P.sides[s].V.dir; sides[s] = elevs.indexOf(P.sides[s].V); }
  if (!(h.score > 0.5) || h.walls.length < 4 || !h.roofs.length) return { ok: false, reason: 'shape', score: h.score };
  const H = {}; for (const k of ['roofs', 'edges', 'soffits', 'walls', 'lines', 'wins', 'slabs', 'box', 'look', 'base']) H[k] = h[k];
  const all = allDirs(dirs), look = (v) => v.score * [0.1, 0.4, 1][v.sides.filter((s) => s in sides).length]; // はじめに見せるのは、立面図のある2面が見える角
  const views = corners(H).map((c) => ({ ...c, name: cornerName(...c.sides, all) })); let best = 0; views.forEach((v, i) => { if (look(v) > look(views[best])) best = i; });
  return { ok: true, score: h.score, H, dirs, views, best, sides, guess: ORDER.filter((s) => !(s in sides)).map((s) => all[s] || '') };
}
