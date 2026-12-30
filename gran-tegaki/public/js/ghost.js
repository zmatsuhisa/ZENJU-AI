// 動かしている間だけ見せる、もの1つぶんの絵
import { Hand, makeTiles } from './pen.js';
import { drawObj } from './symbols.js';
import { drawElevObj } from './elevdraw.js';
import { drawPersObj } from './persdraw.js';
import { drawLabel, drawHedge } from './draw.js';
import { frameOf } from './scene.js';

/** @returns {{ canvas, x, y }} x,y は図の中の mm（画像の左上） */
export function ghost(q, o, st, k, create) {
  const f = frameOf(q, o), a = f.r * Math.PI / 180, W = Math.abs(f.w * Math.cos(a)) + Math.abs(f.h * Math.sin(a)) + 500, H = Math.abs(f.w * Math.sin(a)) + Math.abs(f.h * Math.cos(a)) + 500, x = f.cx - W / 2, y = f.cy - H / 2;
  const c = create(Math.max(2, Math.ceil(W * k)), Math.max(2, Math.ceil(H * k))), ctx = c.getContext('2d'), h = new Hand(ctx, { x0: x, y0: y, k, tiles: makeTiles(ctx, create) }, 5);
  h.pen = st.pen; h.wob = st.wob * (q.kind === 'plan' ? 1 : 0.8);
  if (q.kind === 'pers') drawPersObj(h, st, o, q.H, q.cam); else if (q.kind === 'elev') drawElevObj(h, st, o, q.V.gl); else if (!o.t) drawLabel(h.seed('l' + o.id), st, o); else if (o.t === 'hedge') drawHedge(h.seed('o' + o.id), st, o); else drawObj(h.seed('o' + o.id), st, o);
  return { canvas: c, x, y };
}
