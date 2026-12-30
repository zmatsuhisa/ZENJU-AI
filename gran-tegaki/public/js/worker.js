// 図面の読み取り（重い計算）。ふだんは裏で動かし、作れない環境では画面側からそのまま呼ぶ
import { analyzePlan } from './plan.js';
import { buildModel } from './model.js';
import { analyzeElevations } from './elev.js';
import { traceModel } from './trace.js';
import { readScale } from './walls.js';
import { clipSheet } from './pages.js';
import { makeBuilding } from './building.js';

/**
 * job: { kind:'plan'|'elev'|'trace', sh, scale, region, floor }
 *  立面図を枠で指定して読むとき：{ kind:'elev', sh, scale, frame:{x0,y0,x1,y1,dir} }（紙の pt）
 *  家の立体を作るとき：{ kind:'house', plans:[D…], views:[V…] }
 */
export function run({ kind, sh, scale, region, floor, frame, plans, views }) {
  if (kind === 'house') return makeBuilding(plans, views);
  const s = scale || readScale(sh.texts) || 0, S = clipSheet(sh, region);
  if (kind === 'trace') return traceModel(S, s || 50);
  if (kind === 'elev') { const E = analyzeElevations(S, { scale: scale || undefined, frame }); return { ok: E.ok, reason: E.reason, scale: E.scale, mm: E.mm, views: (E.views || []).filter((v) => v.faces.length) }; }
  const m = analyzePlan(S, { scale: s || undefined }); if (!m.ok) return { ok: false, reason: m.reason, scale: m.scale };
  const D = buildModel(m); delete D.texts; delete D.inB; if (floor) D.floorNo = floor;
  const named = D.rooms.filter((r) => r.label).length;
  return { ok: named >= 3 && D.walls.length > 0, reason: 'fewrooms', scale: D.scale, D };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = ({ data }) => { try { self.postMessage({ id: data.id, res: run(data.job) }); } catch (e) { self.postMessage({ id: data.id, err: String((e && e.message) || e) }); } };
  self.postMessage({ ready: true });
}
