// テスト用の道具。図面はすべて架空（scripts/make_sample.py で作った平屋と、ここで作る小さな図）。お客様の図面は使わない
import { readFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { run } from '../public/js/worker.js';

const at = (p) => new URL('../' + p, import.meta.url);
export const file = (p) => readFileSync(at(p));
export { pdfjs };
export const openPdf = (bytes) => pdfjs.getDocument({ data: new Uint8Array(bytes), cMapUrl: at('node_modules/pdfjs-dist/cmaps/').pathname, cMapPacked: true, standardFontDataUrl: at('node_modules/pdfjs-dist/standard_fonts/').pathname, verbosity: 0, isEvalSupported: false }).promise;

export const sheets = JSON.parse(file('public/sample/sample.json'));
let P = null, E = null;
/** 見本の平面図・立面図を読み取った結果（1回だけ計算する） */
export const samplePlan = () => (P ??= run({ kind: 'plan', sh: sheets[0], scale: 0 }));
export const sampleElev = () => (E ??= run({ kind: 'elev', sh: sheets[1], scale: 0 }));
export const byDir = (d) => sampleElev().views.find((v) => v.dir === d);

/** 描く命令だけを数える、見せかけの画用紙。数でない値（NaN など）が来たら bad に残す */
export function fakePaper() {
  const log = { n: 0, bad: [], colors: new Set(), text: [] };
  const create = (width, height) => {
    const own = { canvas: { width, height }, globalAlpha: 1, globalCompositeOperation: 'source-over', lineWidth: 1, fillStyle: '#000', strokeStyle: '#000', font: '10px sans-serif' }, stack = [];
    own.save = () => { log.n++; stack.push({ ...own }); }; own.restore = () => { log.n++; if (stack.length) Object.assign(own, stack.pop()); };
    const ctx = new Proxy(own, {
      get(t, k) {
        if (k in t) return t[k];
        if (k === 'createImageData' || k === 'getImageData') return (...a) => { const [w, h] = a.slice(-2); return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; };
        if (k === 'measureText') return (s) => ({ width: [...String(s)].length * 10 });
        if (k === 'createPattern' || k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ setTransform() {}, addColorStop() {} });
        return (...a) => { log.n++; if (k === 'fillText') log.text.push(a[0]); for (const v of a) if (typeof v === 'number' && !Number.isFinite(v)) log.bad.push(`${String(k)}(${a.join(',')})`); };
      },
      set(t, k, v) { t[k] = v; if (typeof v === 'number' && !Number.isFinite(v)) log.bad.push(`${String(k)}=${v}`); if ((k === 'fillStyle' || k === 'strokeStyle') && typeof v === 'string') { log.colors.add(v); if (/NaN|undefined/.test(v)) log.bad.push(`${k}=${v}`); } return true; },
    });
    return { width, height, getContext: () => ctx };
  };
  return { create, log, ctx: create(1000, 1000).getContext('2d') };
}

/** 線と字だけの、小さな PDF を作る（rotate：回して見せる設定） */
export function tinyPdf(content, { w = 400, h = 300, rotate = 0 } = {}) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', `<< /Type /Page /Parent 2 0 R /Rotate ${rotate} /MediaBox [0 0 ${w} ${h}] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>`, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let s = '%PDF-1.4\n'; const pos = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = s.length;
  s += `xref\n0 6\n0000000000 65535 f \n${pos.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return new TextEncoder().encode(s);
}
