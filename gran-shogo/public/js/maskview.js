// 画面：Claude に渡す前の黒塗り（#mask）
// 図面の施主名・住所・電話・金額などを塗りつぶし、ページを画像にして新しい PDF を作る。
// すべてこのブラウザの中で行い、資料は外へ送らない。できた PDF だけを Claude Code や相談相手に渡す。
import { readPdf } from './core/readers.js';
import { findSensitive, writeImagePdf, safeCode } from './core/redact.js';

const KINDS = { scan: '手書きのスキャン', before: '打合せ前の版', after: '打合せ後の版', other: 'そのほかの資料' };
const VIEW_LONG = 1100;   // 画面で見る大きさ（長い辺の画素）
const OUT_LONG = 3300;    // 保存する大きさ（A3 を 200dpi くらい。書き込みの洗い出しは 1820 で見るので十分）
const SAVED = 'gran-mask-boxes'; // 前回の手で塗った位置（位置だけ。中身は残さない）

const st = { code: '', kind: 'scan', file: null, pages: [], busy: false, checked: false };
let ctx;

export function showMask(c) {
  ctx = c;
  const { app, phead, h } = c;
  app.innerHTML = `
    ${phead('Mask', 'Claude に渡す前の黒塗り', '図面を Claude Code などに見せる前に、施主名・住所・電話番号・金額を塗りつぶした PDF を作ります。塗る作業はこのブラウザの中だけで行い、元の図面はどこにも送りません。')}
    <section class="card section no-print">
      <div class="section-h"><span class="t">図面を入れる</span><span class="prog">1ファイルずつ</span></div>
      <div class="mode-body">
        <div class="mask-form">
          <label>物件の記号<input id="mask-code" class="search" value="${h(st.code)}" placeholder="hi・or など（英小文字）" maxlength="8" autocomplete="off"></label>
          <label>資料の種類<select id="mask-kind" class="pick">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${k === st.kind ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        </div>
        <label class="drop ${st.file ? 'filled' : ''}" id="mask-drop">
          <input type="file" id="mask-file" accept=".pdf,application/pdf">
          <span class="k">PDF</span>
          ${st.file ? `<span class="fname">${h(st.file.name)}</span><span>押すと選び直せます</span>` : '<b>塗りつぶす図面</b><span>PDF を1つ。ファイル名は保存する PDF には残りません</span>'}
        </label>
        <p class="lead mask-lead">文字の入った図面（CAD から出した PDF）は、名前・住所・電話・金額らしい所を自動で塗ります。<b>スキャンは文字が入っていないので自動では塗れません。</b>図面枠や手書きの名前を、ページの上をなぞって塗ってください。</p>
        <span class="small muted" id="mask-msg"></span>
      </div>
    </section>
    <div id="mask-pages"></div>`;
  app.querySelector('#mask-code').oninput = e => { st.code = e.target.value; renderFoot(); };
  app.querySelector('#mask-kind').onchange = e => { st.kind = e.target.value; renderFoot(); };
  c.bindDrop('#mask-drop', '#mask-file', files => load(files[0]));
  if (st.pages.length) renderPages();
}

async function load(file) {
  if (st.busy) return;
  st.busy = true; st.file = { name: file.name }; st.pages = []; st.checked = false;
  showMask(ctx);
  const msg = ctx.app.querySelector('#mask-msg');
  try {
    msg.textContent = '図面を読んでいます…';
    const data = new Uint8Array(file.buf);
    const doc = await ctx.pdfjs.getDocument({ data: data.slice(), ...ctx.PDF_OPTS }).promise;
    const text = await readPdf(ctx.pdfjs, data.slice(), ctx.PDF_OPTS);
    for (let n = 1; n <= doc.numPages; n++) {
      msg.textContent = `ページを用意しています（${n}/${doc.numPages}）`;
      const page = await doc.getPage(n);
      const vp1 = page.getViewport({ scale: 1 });
      const canvas = await draw(page, VIEW_LONG / Math.max(vp1.width, vp1.height));
      const chunks = text.pages[n - 1]?.chunks || [];
      const auto = findSensitive(chunks).map(b => toRatio(b, vp1));
      st.pages.push({ n, w: vp1.width, h: vp1.height, canvas, hasText: chunks.length > 0, boxes: auto.map(b => ({ ...b, auto: true })) });
      page.cleanup?.();
    }
    st.doc = doc;
    msg.textContent = '';
  } catch (e) {
    console.error(e); st.file = null; st.pages = [];
    msg.textContent = 'この PDF は読めませんでした：' + e.message;
  }
  st.busy = false;
  renderPages();
}

async function draw(page, scale) {
  const vp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: g, viewport: vp }).promise;
  return canvas;
}

// 位置は用紙に対する割合（0〜1）で持つ。画面の大きさと保存の大きさが違っても同じ所を塗れる
const toRatio = (b, vp) => ({ x: b.x / vp.width, y: b.y / vp.height, w: b.w / vp.width, h: b.h / vp.height, why: b.why });

function renderPages() {
  const box = ctx.app.querySelector('#mask-pages');
  if (!box) return;
  if (!st.pages.length) { box.innerHTML = ''; return; }
  const { h } = ctx;
  const autoN = st.pages.reduce((s, p) => s + p.boxes.filter(b => b.auto).length, 0);
  const noText = st.pages.filter(p => !p.hasText).length;
  box.innerHTML = `
    <section class="card section no-print">
      <div class="section-h"><span class="t">塗る所を確かめる</span><span class="prog">${st.pages.length}ページ</span></div>
      <div class="mode-body">
        <p class="lead">自動で塗った所：${autoN}か所${noText ? `　／　<b>文字の入っていないページ（スキャン）：${noText}ページ（手で塗ってください）</b>` : ''}</p>
        <p class="small muted">ページの上をなぞると塗る所が増えます。塗った所を押すと外せます。</p>
        <div class="actions">
          <button class="btn btn-sm" id="mask-copy" type="button">1ページ目の手で塗った所を全ページに</button>
          <button class="btn btn-sm" id="mask-recall" type="button" ${localStorage.getItem(SAVED) ? '' : 'disabled'}>前回の手で塗った位置を使う</button>
        </div>
        <div class="mask-grid">${st.pages.map((p, i) => `
          <figure class="mask-page" data-i="${i}">
            <div class="mask-stage" style="aspect-ratio:${p.canvas.width}/${p.canvas.height}"></div>
            <figcaption>${p.n}ページ${p.hasText ? '' : '　<span class="chip chip-orange">スキャン・手で塗る</span>'}　塗る所 <span class="num" data-cnt="${i}">${p.boxes.length}</span></figcaption>
          </figure>`).join('')}</div>
      </div>
    </section>
    <section class="card section no-print" id="mask-foot"></section>`;
  box.querySelectorAll('.mask-page').forEach(fig => {
    const p = st.pages[+fig.dataset.i];
    const stage = fig.querySelector('.mask-stage');
    stage.append(p.canvas);
    p.canvas.className = 'mask-canvas';
    drawBoxes(stage, p);
    bindDraw(stage, p, +fig.dataset.i);
  });
  box.querySelector('#mask-copy').onclick = () => {
    const mine = st.pages[0].boxes.filter(b => !b.auto);
    if (!mine.length) return ctx.toast('1ページ目に手で塗った所がありません');
    st.pages.slice(1).forEach(p => p.boxes.push(...mine.map(b => ({ ...b }))));
    st.checked = false; renderPages();
  };
  box.querySelector('#mask-recall').onclick = () => {
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem(SAVED) || '[]'); } catch {}
    st.pages.forEach(p => p.boxes.push(...saved.map(b => ({ ...b, auto: false }))));
    st.checked = false; renderPages();
  };
  renderFoot();
}

function drawBoxes(stage, p) {
  stage.querySelectorAll('.mask-box').forEach(e => e.remove());
  p.boxes.forEach((b, j) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'mask-box' + (b.auto ? ' auto' : '');
    el.title = (b.auto ? `自動（${b.why}）` : '手で塗った所') + '：押すと外す';
    el.setAttribute('aria-label', el.title);
    Object.assign(el.style, { left: b.x * 100 + '%', top: b.y * 100 + '%', width: b.w * 100 + '%', height: b.h * 100 + '%' });
    el.onclick = e => { e.stopPropagation(); p.boxes.splice(j, 1); st.checked = false; drawBoxes(stage, p); count(p); };
    stage.append(el);
  });
}

function count(p) {
  const i = st.pages.indexOf(p);
  const el = ctx.app.querySelector(`[data-cnt="${i}"]`);
  if (el) el.textContent = p.boxes.length;
  renderFoot();
}

function bindDraw(stage, p) {
  let start = null, ghost = null;
  const at = e => { const r = stage.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };
  stage.addEventListener('pointerdown', e => {
    if (e.target.classList.contains('mask-box')) return;
    start = at(e); stage.setPointerCapture(e.pointerId);
    ghost = document.createElement('div'); ghost.className = 'mask-box ghost'; stage.append(ghost);
    e.preventDefault();
  });
  stage.addEventListener('pointermove', e => {
    if (!start) return;
    const q = at(e);
    Object.assign(ghost.style, { left: Math.min(start.x, q.x) * 100 + '%', top: Math.min(start.y, q.y) * 100 + '%', width: Math.abs(q.x - start.x) * 100 + '%', height: Math.abs(q.y - start.y) * 100 + '%' });
  });
  const end = e => {
    if (!start) return;
    const q = at(e), b = { x: Math.min(start.x, q.x), y: Math.min(start.y, q.y), w: Math.abs(q.x - start.x), h: Math.abs(q.y - start.y), why: '手', auto: false };
    start = null; ghost?.remove(); ghost = null;
    if (b.w < 0.004 || b.h < 0.004) return; // 押しただけ
    p.boxes.push(b); st.checked = false;
    drawBoxes(stage, p); count(p);
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', () => { start = null; ghost?.remove(); ghost = null; });
}

function renderFoot() {
  const foot = ctx.app.querySelector('#mask-foot');
  if (!foot) return;
  const code = safeCode(st.code);
  const ready = code && st.checked && !st.busy;
  foot.innerHTML = `
    <div class="section-h"><span class="t">黒塗りの PDF を保存する</span></div>
    <div class="mode-body">
      <label class="mask-check"><input type="checkbox" id="mask-ok" ${st.checked ? 'checked' : ''}> 全ページを見て、施主名・住所・電話番号・金額・手書きの名前が残っていないことを確かめました</label>
      ${code ? '' : '<p class="small mask-warn">物件の記号を英小文字で入れてください（施主名はファイル名に使いません）</p>'}
      <div class="actions"><button class="btn-primary" id="mask-save" type="button" ${ready ? '' : 'disabled'}>黒塗りの PDF を保存</button>
        <span class="small muted">保存名：${code ? `${code}_${st.kind}_黒塗り.pdf` : '（記号を入れると決まります）'}</span></div>
      <p class="small muted">保存した PDF はページを画像にしたもので、元の文字データ・作った人・ファイル名は入りません。Claude Code に渡してよいのは、この PDF だけです。</p>
    </div>`;
  foot.querySelector('#mask-ok').onchange = e => { st.checked = e.target.checked; renderFoot(); };
  foot.querySelector('#mask-save').onclick = save;
}

async function save() {
  const code = safeCode(st.code);
  if (!code || !st.checked || st.busy) return;
  st.busy = true; renderFoot();
  const msg = ctx.app.querySelector('#mask-msg');
  try {
    const out = [];
    for (const p of st.pages) {
      ctx.toast(`保存用に描いています（${p.n}/${st.pages.length}）`, 60000);
      const page = await st.doc.getPage(p.n);
      const canvas = await draw(page, OUT_LONG / Math.max(p.w, p.h));
      const g = canvas.getContext('2d');
      g.fillStyle = '#000';
      for (const b of p.boxes) g.fillRect(Math.floor(b.x * canvas.width), Math.floor(b.y * canvas.height), Math.ceil(b.w * canvas.width) + 1, Math.ceil(b.h * canvas.height) + 1);
      const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.9));
      out.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), px: canvas.width, py: canvas.height, w: p.w, h: p.h });
      canvas.width = canvas.height = 0;
      page.cleanup?.();
    }
    const pdf = writeImagePdf(out);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
    a.download = `${code}_${st.kind}_黒塗り.pdf`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    // 手で塗った位置（1ページ目）だけ覚えておく。次の物件の図面枠に使える
    const mine = st.pages[0].boxes.filter(b => !b.auto).map(({ x, y, w, h }) => ({ x, y, w, h, why: '手' }));
    if (mine.length) localStorage.setItem(SAVED, JSON.stringify(mine));
    ctx.toast('黒塗りの PDF を保存しました');
  } catch (e) {
    console.error(e); msg.textContent = '保存できませんでした：' + e.message;
  }
  st.busy = false; renderFoot();
}
