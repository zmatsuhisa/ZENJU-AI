// 読み取った線と字を、もとの図面のとおりに描く（見本の図面と、できあがりとの見比べ用）

/** s: 1pt の画素数, (ox, oy): 紙の左上の置き場所（画素） */
export function drawPlain(ctx, sh, s, ox = 0, oy = 0) {
  const css = (c) => `rgb(${c.map((v) => Math.round(v)).join(',')})`, path = (p) => { ctx.beginPath(); ctx.moveTo(p[0] * s + ox, p[1] * s + oy); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i] * s + ox, p[i + 1] * s + oy); };
  ctx.save(); ctx.lineJoin = 'round';
  for (const f of sh.fills) { path(f.p); ctx.fillStyle = css(f.c); ctx.fill('evenodd'); }
  for (const l of sh.lines) { path(l.p); ctx.strokeStyle = css(l.c); ctx.lineWidth = Math.max(0.6, l.lw * s); ctx.stroke(); }
  ctx.fillStyle = '#222'; ctx.textBaseline = 'alphabetic';
  for (const t of sh.texts) { ctx.save(); ctx.translate(t.x * s + ox, t.y * s + oy); ctx.rotate(t.a * Math.PI / 180); ctx.font = `${t.h * s}px "Zen Kaku Gothic New", sans-serif`; const w = ctx.measureText(t.s).width; if (w > 0 && t.w) ctx.scale(Math.min(1.3, t.w * s / w), 1); ctx.fillText(t.s, 0, 0); ctx.restore(); }
  ctx.restore();
}
