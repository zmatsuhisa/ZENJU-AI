// 資料照合の画面。#check（照合する）・#run-<id>（結果）・#item-<id>-<指摘>（詳細）・#history（記録）
// claude.ai の Artifact でも動くよう、画面の切り替えは「#英数字」だけで表す
import * as pdfjs from '../vendor/pdf.min.mjs';
import * as XLSX from '../vendor/xlsx.mjs';
import { readPdf, readXlsx } from './core/readers.js';
import { diffPdf, diffXlsx } from './core/diff.js';
import { crossCheck, guessRole, changesToFindings, ROLES } from './core/check.js';
import { escapeHtml as h } from './core/normalize.js';
import { renderPage, compose } from './overlay.js';
import { composeVector, TOL as VEC_TOL } from './vector.js';
import { showMarkup } from './markup/view.js';
import { loadCv } from './markup/engine.js';
import { printSheets, saveZip, today } from './sheets.js';
import './pagematch.js'; // globalThis.PageMatch（ページの対応づけ。単体の「図面差分チェック」と同じ部品）

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
const CV_SRC = new URL('../vendor/opencv.js', import.meta.url).href;
const PDF_OPTS = { cMapUrl: new URL('../vendor/cmaps/', import.meta.url).href, cMapPacked: true, standardFontDataUrl: new URL('../vendor/standard_fonts/', import.meta.url).href };

const $ = s => document.querySelector(s);
const app = $('#app');
const state = {
  config: { ai: false },
  pair: { old: null, new: null },     // 新旧比較の2ファイル { name, buf }
  multi: [],                          // 資料間の照合 [{ name, buf, kind, role }]
  useAi: false,
  session: {},                        // 今の画面で読み込んだ資料（重ね合わせ用。記録には残さない）
  run: null,                          // 表示中の照合結果
  view: load('view', 'card'), filter: 'all', q: '', sort: 'sev',
};

// ---------- 起動 ----------
// サーバー（server.js）があれば記録はサーバーへ。無ければ（claude.ai の Artifact など）このブラウザの中に残す
let LOCAL = false;
fetch('api/config')
  .then(r => (r.ok ? r.json() : Promise.reject(new Error('no server'))))
  .then(c => { if (!c || !c.version) throw new Error('no server'); state.config = c; })
  .catch(() => { LOCAL = true; state.config = { ai: false, local: true }; })
  .finally(route);
window.addEventListener('hashchange', route);

const api = {
  async list() {
    if (!LOCAL) return (await fetch('api/runs')).json();
    return localRuns().map(({ findings, ...r }) => ({ ...r, counts: countOf(findings, r.confirmed) }));
  },
  async get(id) {
    if (!LOCAL) { const r = await fetch('api/runs/' + id); if (!r.ok) throw new Error('記録が見つかりません'); return r.json(); }
    const r = localRuns().find(x => x.id === id);
    if (!r) throw new Error('記録が見つかりません（このブラウザに残っていません）');
    return structuredClone(r);
  },
  async save(run) {
    if (!LOCAL) {
      const r = await fetch('api/runs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(run) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || '記録できませんでした'); return j.id;
    }
    const id = Math.random().toString(16).slice(2, 10);
    const runs = localRuns();
    runs.unshift({ id, at: new Date().toISOString(), ...run, confirmed: {} });
    localSave(runs.slice(0, 50));
    return id;
  },
  async patch(id, body) {
    if (!LOCAL) {
      const r = await fetch(`api/runs/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || '保存できませんでした'); return j.confirmed;
    }
    const runs = localRuns(); const r = runs.find(x => x.id === id);
    if (!r) throw new Error('記録が見つかりません');
    if (body.confirmed) r.confirmed[body.findingId] = { at: new Date().toISOString(), note: String(body.note || '').slice(0, 500) };
    else delete r.confirmed[body.findingId];
    localSave(runs);
    return r.confirmed;
  },
};
const memRuns = [];
function localRuns() { try { const s = localStorage.getItem('gran-shogo:runs'); if (s) return JSON.parse(s); } catch { /* 使えない環境ではメモリだけ */ } return memRuns; }
function localSave(runs) { memRuns.splice(0, memRuns.length, ...runs); try { localStorage.setItem('gran-shogo:runs', JSON.stringify(runs)); } catch { /* 容量オーバーなど。メモリには残る */ } }
function countOf(findings = [], confirmed = {}) {
  const c = { ng: 0, check: 0, change: 0, done: 0, total: findings.length };
  for (const f of findings) {
    if (confirmed[f.id]) c.done++; else if (f.severity === 'ng') c.ng++; else if (f.severity === 'check') c.check++; else c.change++;
  }
  return c;
}

function route() {
  // #check / #markup / #result / #history / #run-<記録> / #item-<記録>-<指摘>
  const hash = location.hash || '#check';
  const m = hash.match(/^#(\w+)(?:-(\w+))?(?:-(\w+))?/) || [];
  const page = m[1] === 'check' ? '' : (m[1] || '');
  document.querySelectorAll('.nav a').forEach(a => {
    const on = a.dataset.nav === ({ '': 'check', run: 'result', result: 'result', item: 'result', history: 'history', markup: 'markup' }[page]);
    a.classList.toggle('active', on);
    on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  });
  $('#menu-button').hidden = !['run', 'result', 'item'].includes(page);
  if (page === 'run' && m[2]) return showRun(m[2]);
  if (page === 'item' && m[2] && m[3]) return showItem(m[2], m[3]);
  if (page === 'result') return state.run ? (location.hash = `#run-${state.run.id}`) : showLatest();
  if (page === 'history') return showHistory();
  if (page === 'markup') return showMarkup({ app, pdfjs, PDF_OPTS, cvSrc: CV_SRC, phead, h, toast, bindDrop });
  return showCheck();
}

// ---------- 照合する ----------
function showCheck() {
  const ai = state.config.ai;
  app.innerHTML = `
    ${phead('Check', '資料を照合する', '図面・仕様書（PDF）と建具表・見積（Excel）を読み込み、変更箇所と資料どうしの食い違いを探します。資料はこのPCの中で読み、外には送りません。')}
    <div class="modes">
      <section class="card section">
        <div class="section-h"><span class="t">新旧比較</span><span class="prog">同じ資料の変更前と変更後</span></div>
        <div class="mode-body">
          <p class="lead">平面図・仕様書・見積書などの「前の版」と「新しい版」を比べ、変わった文字・数量・金額・数式と、図面の線の違いを出します。</p>
          <div class="pair">
            ${dropBox('old', '変更前', state.pair.old)}
            <span class="arrow" aria-hidden="true">→</span>
            ${dropBox('new', '変更後', state.pair.new)}
          </div>
          <div class="actions"><button class="btn-primary" id="run-pair" type="button">変更箇所を探す</button><span class="small muted" id="pair-msg"></span></div>
        </div>
      </section>
      <section class="card section">
        <div class="section-h"><span class="t">資料間の照合</span><span class="prog">平面図 × 建具表、仕上表 × 見積 など</span></div>
        <div class="mode-body">
          <p class="lead">記号・品番（AW1、DL-1、AA-101 など）をそろえて、寸法・数量・品番の食い違いと、見積への記載漏れを探します。</p>
          <label class="drop" id="drop-multi">
            <input type="file" id="file-multi" multiple accept=".pdf,.xlsx,.xlsm,.xls,.xlsb,.csv">
            <b>資料をまとめて置く</b><span>PDF・Excel をここへドラッグ、または押して選ぶ</span>
          </label>
          <ul class="files" id="files">${state.multi.map(fileRow).join('')}</ul>
          <label class="opt"><input type="checkbox" id="use-ai" ${state.useAi && ai ? 'checked' : ''} ${ai ? '' : 'disabled'}>
            <span>AIでも照合する（仕様の反映漏れなど、記号だけでは分からない食い違い）
            <span class="muted">${ai ? '資料の文字を Anthropic社の Claude に送ります。施主名・金額を含む資料は社内の決まりを確認してから。1〜3分かかります。' : state.config.local ? 'AI照合は社内PCのサーバー版（start.bat）で使えます。この画面ではルール照合だけ動きます。' : 'AI照合は未設定です（サーバーの .env に ANTHROPIC_API_KEY を入れると使えます）。'}</span></span></label>
          <div class="actions"><button class="btn-primary" id="run-multi" type="button">食い違いを探す</button><span class="small muted" id="multi-msg"></span></div>
        </div>
      </section>
    </div>
    <p class="hint">はじめての方は <a href="#check" id="try-sample">架空のサンプル資料で試す</a>（平面図・建具表・仕上表・見積に、食い違いを4つ仕込んであります）</p>`;

  for (const side of ['old', 'new']) bindDrop(`#drop-${side}`, `#file-${side}`, files => { state.pair[side] = files[0]; showCheck(); });
  bindDrop('#drop-multi', '#file-multi', files => { addMulti(files); showCheck(); });
  $('#files').addEventListener('change', e => { const i = e.target.dataset.i; if (i != null) state.multi[i].role = e.target.value; });
  $('#files').addEventListener('click', e => { const i = e.target.closest('.x')?.dataset.i; if (i != null) { state.multi.splice(i, 1); showCheck(); } });
  $('#use-ai').addEventListener('change', e => { state.useAi = e.target.checked; });
  $('#run-pair').onclick = runPair;
  $('#run-multi').onclick = runMulti;
  $('#try-sample').onclick = e => { e.preventDefault(); loadSamples(); };
  setSync();
}

function dropBox(side, label, f) {
  return `<label class="drop ${f ? 'filled' : ''}" id="drop-${side}">
    <input type="file" id="file-${side}" accept=".pdf,.xlsx,.xlsm,.xls,.xlsb,.csv">
    <span class="k">${side === 'old' ? 'BEFORE' : 'AFTER'}</span>
    ${f ? `<span class="fname">${h(f.name)}</span><span>押すと選び直せます</span>` : `<b>${label}</b><span>PDF か Excel を置く</span>`}
  </label>`;
}

function fileRow(f, i) {
  const opts = Object.entries(ROLES).map(([v, t]) => `<option value="${v}" ${f.role === v ? 'selected' : ''}>${t}</option>`).join('');
  return `<li><span class="chip ${f.kind === 'pdf' ? 'chip-blue' : 'chip-green'}">${f.kind === 'pdf' ? 'PDF' : 'Excel'}</span>
    <span class="fn" title="${h(f.name)}">${h(f.name)}</span>
    <select data-i="${i}" aria-label="${h(f.name)} の種類">${opts}</select>
    <button class="x" type="button" data-i="${i}" aria-label="${h(f.name)} を外す">×</button></li>`;
}

function bindDrop(zoneSel, inputSel, onFiles) {
  const zone = $(zoneSel), input = $(inputSel);
  const take = async list => onFiles(await Promise.all([...list].map(async f => ({ name: f.name, buf: await f.arrayBuffer() }))));
  input.addEventListener('change', () => input.files.length && take(input.files));
  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('over'); if (e.dataTransfer.files.length) take(e.dataTransfer.files); });
}

const kindOf = name => (/\.pdf$/i.test(name) ? 'pdf' : 'excel');
function addMulti(files) {
  for (const f of files) {
    const kind = kindOf(f.name);
    const i = state.multi.findIndex(x => x.name === f.name);
    const item = { ...f, kind, role: guessRole(f.name, kind) };
    i >= 0 ? (state.multi[i] = item) : state.multi.push(item);
  }
}

// サンプル資料の配信名（どの環境でも通るよう英数字の名前で置く。server.js も同じ表を持つ）
const SAMPLES = {
  '平面図_旧.pdf': 'plan_old.pdf', '平面図_新.pdf': 'plan_new.pdf', '建具表.xlsx': 'tategu.xlsx',
  '仕上表.xlsx': 'shiage.xlsx', '見積_旧.xlsx': 'estimate_old.xlsx', '見積_新.xlsx': 'estimate_new.xlsx',
};

async function loadSamples() {
  const get = async n => {
    const r = await fetch('samples/' + SAMPLES[n]);
    if (!r.ok) throw new Error(n);
    return { name: n, buf: await r.arrayBuffer() };
  };
  try {
    const [o, n, t, s, e] = await Promise.all(['平面図_旧.pdf', '平面図_新.pdf', '建具表.xlsx', '仕上表.xlsx', '見積_新.xlsx'].map(get));
    state.pair = { old: o, new: n };
    state.multi = [];
    addMulti([n, t, s, e]);
    showCheck();
    toast('サンプル資料を置きました。「食い違いを探す」を押してください');
  } catch { toast('サンプル資料を読めませんでした'); }
}

async function parse(f) {
  const data = new Uint8Array(f.buf.slice(0));
  return kindOf(f.name) === 'pdf' ? readPdf(pdfjs, data, PDF_OPTS) : readXlsx(XLSX, data);
}

async function runPair() {
  const { old: a, new: b } = state.pair;
  const msg = $('#pair-msg');
  if (!a || !b) return (msg.textContent = '変更前と変更後の両方を置いてください');
  if (kindOf(a.name) !== kindOf(b.name)) return (msg.textContent = 'PDF どうし、Excel どうしで比べてください');
  const btn = $('#run-pair');
  busy(btn, true, '比べています');
  try {
    const [da, db] = await Promise.all([parse(a), parse(b)]);
    const kind = da.kind;
    const pagemap = kind === 'pdf' ? await matchPages(a, b, t => busy(btn, true, t)) : null;
    const changes = kind === 'pdf' ? diffPdf(da, db, pagemap) : diffXlsx(da, db);
    const findings = changesToFindings(changes, a.name, b.name, kind);
    state.session = { mode: 'pair', kind, old: a, new: b };
    await saveRun({ mode: 'pair', title: `${a.name} → ${b.name}`, docs: [{ name: a.name, role: 'old' }, { name: b.name, role: 'new' }], findings, pagemap });
  } catch (e) {
    console.error(e); msg.textContent = '読み込めませんでした：' + (e.message || e);
  } finally { busy(btn, false, '変更箇所を探す'); }
}

// 新旧のページの対応づけ（ページが増えた・順番が入れ替わった・スキャンと比べる、でもずれないように）
// 1) 図面名・文字・絵の形で組にする（pagematch.js）
// 2) 文字の読めないページ（スキャン）が残ったら、OpenCV の特徴点でさがし、傾き・伸び縮みを直す変換も求める
async function matchPages(a, b, say) {
  const [pa, pb] = await Promise.all([a, b].map(f => pdfjs.getDocument({ data: new Uint8Array(f.buf.slice(0)), ...PDF_OPTS }).promise));
  const fa = await PageMatch.fingerprints(pa, (k, n) => say(`前の版のページを調べています ${k}/${n}`));
  const fb = await PageMatch.fingerprints(pb, (k, n) => say(`新しい版のページを調べています ${k}/${n}`));
  let m = PageMatch.match(fa, fb);
  if ((PageMatch.hasScan(fa) || PageMatch.hasScan(fb)) && (m.added.length || m.removed.length)) {
    say('スキャンのページを探す準備をしています');
    try {
      state.cv ??= (await loadCv(CV_SRC)).cv;
      m = await PageMatch.refine(state.cv, pa, pb, fa, fb, m, (k, n) => say(`スキャンのページを探しています ${k}/${n}`));
    } catch (e) { console.error(e); toast('スキャンのページ探しはできませんでした（文字と絵の形で合わせた分だけ比べます）', 6000); }
  }
  pa.destroy(); pb.destroy();
  const titles = fs => Object.fromEntries(fs.filter(f => f.title).map(f => [f.page, f.title]));
  return { ...m, titleA: titles(fa), titleB: titles(fb), pagesA: fa.length, pagesB: fb.length };
}

async function runMulti() {
  const msg = $('#multi-msg');
  if (state.multi.length < 2) return (msg.textContent = '資料を2つ以上置いてください');
  const btn = $('#run-multi');
  busy(btn, true, '照合しています');
  try {
    const docs = [];
    for (const f of state.multi) { msg.textContent = `読み込み中：${f.name}`; docs.push({ name: f.name, role: f.role, data: await parse(f) }); }
    msg.textContent = '';
    const { findings } = crossCheck(docs);
    let ai = null;
    if (state.useAi && state.config.ai) {
      busy(btn, true, 'AIが照合しています（1〜3分）');
      try {
        const r = await fetch('api/ai-check', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ docs: docs.map(compact), ruleFindings: findings.map(f => ({ title: f.title, message: f.message })) }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'AI照合に失敗しました');
        findings.push(...j.findings);
        ai = { model: j.model, count: j.findings.length };
      } catch (e) {
        ai = { error: e.message };
        toast('AI照合はできませんでした（ルール照合の結果だけ出します）：' + e.message, 6000);
      }
    }
    state.session = { mode: 'multi', docs: state.multi.slice() };
    const names = state.multi.map(f => f.name);
    await saveRun({ mode: 'multi', title: names.length > 2 ? `${names[0]} ほか${names.length - 1}件` : names.join(' × '),
      docs: state.multi.map(f => ({ name: f.name, role: f.role })), findings, ai });
  } catch (e) {
    console.error(e); msg.textContent = '読み込めませんでした：' + (e.message || e);
  } finally { busy(btn, false, '食い違いを探す'); }
}

// AIへ送る形（文字だけ。位置や画像は送らない）
function compact(d) {
  const base = { name: d.name, roleLabel: ROLES[d.role] || d.role, kind: d.data.kind };
  if (d.data.kind === 'pdf') return { ...base, pages: d.data.pages.map(p => ({ page: p.page, lines: p.chunks.map(c => c.text) })) };
  return { ...base, sheets: d.data.sheets.map(s => ({ name: s.name, rows: s.rows.map((r, i) => ({ n: i + 1, cells: r.map(c => String(c.v ?? '')) })).filter(r => r.cells.some(Boolean)) })) };
}

async function saveRun(run) {
  const id = await api.save(run);
  state.session.runId = id;
  state.filter = 'all'; state.q = '';
  location.hash = `#run-${id}`;
}

// ---------- 照合結果 ----------
async function fetchRun(id) {
  if (state.run?.id === id) return state.run;
  state.run = await api.get(id);
  return state.run;
}

async function showLatest() {
  const list = await api.list();
  if (list.length) location.hash = `#run-${list[0].id}`;
  else { app.innerHTML = phead('Result', '照合結果', 'まだ照合していません。') + `<div class="card empty"><b>結果はまだありません</b><a href="#check">資料を照合する</a></div>`; setSync(); }
}

const SEV = { ng: 0, check: 1, change: 2, info: 3 };
function stateOf(f, run) {
  if (run.confirmed[f.id]) return 'done';
  return f.severity === 'ng' ? 'ng' : f.severity === 'check' ? 'check' : 'change';
}
const CHIP = {
  ng: ['不一致', 'chip-red'], check: ['要確認', 'chip-gray'], change: ['変更', 'chip-orange'], done: ['確認済み', 'chip-green'],
};

async function showRun(id) {
  let run;
  try { run = await fetchRun(id); } catch (e) { app.innerHTML = `<div class="card empty"><b>${h(e.message)}</b><a href="#history">記録を見る</a></div>`; return; }
  const c = { ng: 0, check: 0, change: 0, done: 0 };
  run.findings.forEach(f => c[stateOf(f, run)]++);
  const isPair = run.mode === 'pair';
  const when = fmtTime(run.at);
  const docs = run.docs.map(d => `${h(d.name)}${d.role && ROLES[d.role] ? `（${ROLES[d.role]}）` : ''}`).join('・');
  const aiNote = run.ai?.error ? `<span style="color:var(--red)">AI照合はできませんでした。</span>` : run.ai ? `AIの指摘 ${run.ai.count}件を含みます（青のラベル）。` : '';
  app.innerHTML = `
    ${phead('Result', '照合結果', `${h(run.title)}　<span class="num">${when}</span><br>${docs}。${aiNote} 最終判断は担当者が行ってください。`)}
    <section class="summary" aria-label="集計">
      ${stat('ng', '不一致', c.ng, '件', isPair ? '—' : '寸法・数量・品番の食い違い', c.ng > 0 ? 'alert' : '')}
      ${stat('check', '要確認', c.check, '件', '記載漏れ・根拠を確かめたいもの')}
      ${stat('change', '変更', c.change, '件', '新旧で変わったところ', 'accent')}
      ${stat('done', '確認済み', c.done, '件', `全${run.findings.length}件のうち`)}
    </section>
    <div class="tools no-print">
      <button class="btn btn-sm" id="csv" type="button">${LOCAL ? 'CSVをコピー' : 'CSVで書き出す'}</button>
      ${LOCAL ? '' : '<button class="btn btn-sm" id="print" type="button">報告書を印刷</button>'}
      <a class="btn btn-sm" href="#check">別の資料を照合する</a>
    </div>
    <div id="overlay-slot"></div>
    <div id="list"></div>`;
  app.querySelectorAll('.summary .stat').forEach(b => b.onclick = () => { state.filter = state.filter === b.dataset.f ? 'all' : b.dataset.f; syncSeg(); renderList(); markStats(); });
  $('#csv').onclick = () => downloadCsv(run);
  if ($('#print')) $('#print').onclick = () => window.print();
  markStats();
  renderList();
  setSync(run.at);
  if (isPair && state.session.runId === run.id && state.session.kind === 'pdf') showOverlay();
}

function stat(f, k, n, u, l, cls = '') {
  return `<button type="button" class="card stat ${cls}" data-f="${f}"><span class="k">${k}</span><span class="n">${n}<span class="u">${u}</span></span><span class="l">${l}</span></button>`;
}
function markStats() { app.querySelectorAll('.summary .stat').forEach(b => b.classList.toggle('on', b.dataset.f === state.filter)); }

function visible(run) {
  const q = state.q.trim().toLowerCase();
  let list = run.findings.filter(f => {
    const st = stateOf(f, run);
    if (state.filter === 'ai' && f.source !== 'ai') return false;
    if (!['all', 'ai'].includes(state.filter) && st !== state.filter) return false;
    if (q && !`${f.title} ${f.message} ${f.key} ${f.obs.map(o => o.doc + o.value).join(' ')}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const by = {
    sev: (a, b) => (SEV[a.severity] ?? 9) - (SEV[b.severity] ?? 9) || (run.confirmed[a.id] ? 1 : 0) - (run.confirmed[b.id] ? 1 : 0),
    key: (a, b) => String(a.key).localeCompare(String(b.key), 'ja', { numeric: true }),
    doc: (a, b) => String(a.obs[0]?.doc).localeCompare(String(b.obs[0]?.doc), 'ja') || String(a.obs[0]?.loc).localeCompare(String(b.obs[0]?.loc), 'ja', { numeric: true }),
  }[state.sort];
  return list.slice().sort(by);
}

function renderList() {
  const run = state.run, el = $('#list');
  if (!el || !run) return;
  const list = visible(run);
  if (!run.findings.length) { el.innerHTML = `<div class="card empty"><b>食い違い・変更は見つかりませんでした</b>読み取れた文字の範囲での結果です。スキャンしたPDF（画像だけのPDF）は文字を読めません。</div>`; return; }
  if (!list.length) { el.innerHTML = `<div class="card empty"><b>条件に合う指摘はありません</b>表示設定の絞り込みを外してください。</div>`; return; }
  const link = f => `#item-${run.id}-${f.id}`;
  if (state.view === 'card') {
    el.innerHTML = '<div class="pgrid">' + list.map(f => {
      const st = stateOf(f, run);
      const chip = f.source === 'ai' && st !== 'done' ? ['AI・' + CHIP[st][0], 'chip-blue'] : CHIP[st];
      return `<a class="card pcard ${st === 'done' ? 'done' : ''}" href="${link(f)}">
        <div class="row1"><div class="who"><div class="pname">${h(f.title)}</div><div class="paddr">${h(f.category)}${f.key ? '　' + h(f.key) : ''}${f.name ? '　' + h(f.name) : ''}</div></div><span class="chip ${chip[1]}">${h(chip[0])}</span></div>
        <div class="vals">${f.obs.slice(0, 3).map((o, i) => `<span class="${i > 0 && f.kind !== 'missing' ? 'hl' : ''}">${h(short(o.doc))} <b>${h(clip(o.value, 26))}</b></span>`).join('')}</div>
        <div class="nowph">場所 <b>${h([...new Set(f.obs.map(o => o.loc).filter(l => l && l !== '—'))].slice(0, 2).join('　'))}</b></div>
        ${f.source === 'ai' && !f.verified ? '<div class="note-pill">根拠の文言が資料に見つかりません。原本で確認してください</div>' : ''}
        ${run.confirmed[f.id]?.note ? `<div class="note-pill">${h(run.confirmed[f.id].note)}</div>` : ''}
      </a>`;
    }).join('') + '</div>';
  } else {
    el.innerHTML = `<div class="card plist"><table><thead><tr><th>指摘</th><th>種類</th><th>資料と値</th><th>場所</th><th>状態</th></tr></thead><tbody>` + list.map(f => {
      const st = stateOf(f, run);
      return `<tr class="row" data-href="${link(f)}">
        <td><div class="pname"><a href="${link(f)}">${h(f.title)}</a></div><div class="paddr">${h(f.message)}</div></td>
        <td data-l="種類"><span>${h(f.category)}${f.source === 'ai' ? '（AI）' : ''}</span></td>
        <td data-l="値"><span>${f.obs.map(o => `${h(short(o.doc))} <b class="num">${h(clip(o.value, 30))}</b>`).join('<br>')}</span></td>
        <td data-l="場所"><span>${f.obs.map(o => h(o.loc)).join('<br>')}</span></td>
        <td data-l="状態"><span class="chip ${CHIP[st][1]}">${CHIP[st][0]}</span></td></tr>`;
    }).join('') + '</tbody></table></div>';
    el.querySelectorAll('tr.row').forEach(tr => tr.onclick = e => { if (!e.target.closest('a')) location.hash = tr.dataset.href; });
  }
}

// 図面の重ね合わせ（今この画面で読み込んだ新旧PDFがあるときだけ）
// ページの切り替え：◀ ▶ の矢印、横にスクロールできるページ一覧（変更の件数つき）、キーボードの ← →
const ov = { docs: null, jobs: [], pages: 0, page: 1, mode: 'mix', cache: new Map(), counts: {}, seq: 0, pick: {}, textMoves: false, zoom: 1, sel: -1, hi: new Set(), weakOpen: false, thumbs: new Map() };

async function showOverlay() {
  const slot = $('#overlay-slot');
  if (!slot) return;
  slot.innerHTML = `<section class="card section"><div class="section-h"><span class="t">図面の重ね合わせ</span><span class="prog" id="ov-prog">読み込んでいます…</span></div>
    <div class="pad ov-mapbar" id="ov-mapbar" hidden><p class="small muted" id="ov-map"></p><button class="btn btn-sm no-print" id="ov-pairs-open" type="button">ページの組を確かめる・直す</button></div>
    <div class="ov-pairs no-print" id="ov-pairs" hidden></div>
    <div class="pager no-print" id="ov-pager" hidden>
      <button class="pg-arrow" type="button" data-go="-1" aria-label="前のページ">‹</button>
      <div class="pg-strip" id="ov-strip" role="group" aria-label="ページ"></div>
      <button class="pg-arrow" type="button" data-go="1" aria-label="次のページ">›</button>
    </div>
    <div class="pad legend no-print"><span><i style="background:#9a9a9a"></i>両方にある線・文字</span><span><i class="o"></i>変更前だけにある線・文字</span><span><i class="n"></i>変更後だけにある線・文字</span><span><i class="c"></i>変わった場所</span>
    <span class="seg" role="group" aria-label="重ね合わせの表示" style="margin-left:auto"><button type="button" class="on" data-ov="mix" aria-pressed="true">重ね</button><button type="button" data-ov="sbs" aria-pressed="false">並べる</button><button type="button" data-ov="old" aria-pressed="false">変更前</button><button type="button" data-ov="new" aria-pressed="false">変更後</button><button type="button" data-ov="mark" aria-pressed="false">変更後に○印</button></span>
    <span class="seg" role="group" aria-label="拡大"><button type="button" class="on" data-zoom="1" aria-pressed="true">全体</button><button type="button" data-zoom="2" aria-pressed="false">2倍</button><button type="button" data-zoom="3" aria-pressed="false">3倍</button></span></div>
    <div class="pad ov-marks no-print" id="ov-marks" hidden>
      <span class="small muted" id="ov-mark-note"></span>
      <label class="opt"><input type="checkbox" id="ov-textmoves"><span>文字の位置を動かしただけの所にも○を付ける</span></label>
      <span style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-sm" id="ov-print" type="button">○印つきの図面を印刷・PDFで保存</button>
        <button class="btn btn-sm" id="ov-zip" type="button">画像でまとめて保存</button></span>
    </div>
    <div class="ov-body"><div class="overlay-wrap" id="ov"></div><aside class="ov-list" id="ov-list" aria-label="変わった場所の一覧"></aside></div></section>`;
  try {
    const [pa, pb] = await Promise.all([state.session.old, state.session.new].map(f => pdfjs.getDocument({ data: new Uint8Array(f.buf.slice(0)), ...PDF_OPTS }).promise));
    const jobs = pageJobs(state.run?.pagemap, pa.numPages, pb.numPages);
    Object.assign(ov, { docs: [pa, pb], jobs, pages: jobs.length, page: 1, mode: 'mix', cache: new Map(), counts: {}, pick: {}, textMoves: false, sel: -1, hi: new Set(), weakOpen: false, thumbs: new Map() });
    const pm = state.run?.pagemap;
    if (pm) {
      const swapped = pm.pairs.filter(x => x.a !== x.b).length, scans = pm.pairs.filter(x => x.by === '特徴点').length;
      const parts = [`前の版 ${pm.pagesA}ページ・新しい版 ${pm.pagesB}ページを、同じ図面どうしで組にして比べました`];
      if (swapped) parts.push(`順番が違った組 ${swapped}`);
      if (scans) parts.push(`スキャンを図面の形で合わせた組 ${scans}`);
      if (pm.added.length) parts.push(`増えたページ ${pm.added.length}（${pm.added.map(b => 'p.' + b).join('・')}）`);
      if (pm.removed.length) parts.push(`なくなったページ・合う図面がないページ ${pm.removed.length}（前の版の ${pm.removed.map(a => 'p.' + a).join('・')}）`);
      if (pm.skipped?.length) parts.push(`比べないことにしたページ ${pm.skipped.length}（新しい版の ${pm.skipped.map(b => 'p.' + b).join('・')}）`);
      if (pm.manual) parts[0] = `前の版 ${pm.pagesA}ページ・新しい版 ${pm.pagesB}ページを、手で直した組で比べました`;
      $('#ov-map').textContent = parts.join('。') + '。';
    }
    $('#ov-mapbar').hidden = false;
    $('#ov-map').hidden = !pm;
    $('#ov-pairs-open').onclick = openPairEditor;
    // 文字の違いはもう分かっているので、ページ一覧に先に件数を出す（新しい版のページ → 何番目の組か）
    const jobOfB = new Map(jobs.map((j, i) => [j.b, i + 1])), jobOfA = new Map(jobs.filter(j => j.kind === 'removed').map((j, i) => [j.a, jobs.indexOf(j) + 1]));
    for (const f of state.run?.findings || []) {
      const p = f.at?.page || Number((f.obs?.[1]?.loc || '').match(/^p\.(\d+)/)?.[1]);
      const k = f.whole === 'removed' ? jobOfA.get(Number((f.obs?.[0]?.loc || '').match(/^p\.(\d+)/)?.[1])) : jobOfB.get(p);
      if (k) ov.counts[k] = (ov.counts[k] || 0) + 1;
    }
    slot.querySelectorAll('[data-ov]').forEach(b => b.onclick = () => {
      ov.mode = b.dataset.ov;
      slot.querySelectorAll('[data-ov]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      showView();
    });
    $('#ov-textmoves').onchange = e => { ov.textMoves = e.target.checked; showView(); };
    slot.querySelectorAll('[data-zoom]').forEach(b => b.onclick = () => setZoom(Number(b.dataset.zoom)));
    $('#ov-print').onclick = () => exportMarked('print');
    $('#ov-zip').onclick = () => exportMarked('zip');
    if (ov.pages > 1) {
      $('#ov-pager').hidden = false;
      $('#ov-pager').querySelectorAll('[data-go]').forEach(b => b.onclick = () => goPage(ov.page + Number(b.dataset.go)));
      $('#ov-strip').onclick = e => { const b = e.target.closest('[data-p]'); if (b) goPage(Number(b.dataset.p)); };
    }
    renderStrip();
    // 変更のある最初のページから見せる
    const first = Object.keys(ov.counts).map(Number).sort((a, b) => a - b)[0];
    await goPage(first || 1);
  } catch (e) {
    console.error(e);
    $('#ov-prog').textContent = '重ね合わせを描けませんでした';
  }
}

function renderStrip() {
  const strip = $('#ov-strip');
  if (!strip) return;
  strip.innerHTML = Array.from({ length: ov.pages }, (_, i) => {
    const p = i + 1, n = ov.counts[p] || 0, j = ov.jobs[i];
    const label = jobLabel(j);
    return `<button type="button" class="pg ${p === ov.page ? 'on' : ''} ${n || j.kind !== 'pair' ? 'has' : ''}" data-p="${p}" ${p === ov.page ? 'aria-current="page"' : ''} title="${h(jobTitle(j))}" aria-label="${h(jobTitle(j))}${n ? `（変更 ${n}か所）` : ''}">${h(label)}${n ? `<i>${n}</i>` : ''}</button>`;
  }).join('');
  const on = strip.querySelector('.pg.on');
  if (on) strip.scrollTo({ left: on.offsetLeft - strip.clientWidth / 2 + on.offsetWidth / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  $('#ov-pager')?.querySelectorAll('[data-go]').forEach(b => { b.disabled = (b.dataset.go === '-1' ? ov.page <= 1 : ov.page >= ov.pages); });
}

// 比べるページの組（pagemap が無い古い記録は、ページ番号どうし）
function pageJobs(pm, na, nb) {
  if (!pm) return Array.from({ length: Math.max(na, nb) }, (_, i) => ({ kind: 'pair', a: Math.min(i + 1, na), b: Math.min(i + 1, nb) }));
  const jobs = [
    ...pm.pairs.map(p => ({ kind: 'pair', ...p })),
    ...pm.added.map(b => ({ kind: 'added', b, title: pm.titleB?.[b] })),
    ...pm.removed.map(a => ({ kind: 'removed', a, title: pm.titleA?.[a] })),
  ];
  return jobs.sort((x, y) => (x.b ?? x.a + 0.5) - (y.b ?? y.a + 0.5));
}
const jobLabel = j => (j.kind === 'added' ? `新${j.b} 増` : j.kind === 'removed' ? `前${j.a} 無` : j.a === j.b ? `p.${j.b}` : `新${j.b}←前${j.a}`);
function jobTitle(j) {
  const t = j.title ? `「${j.title}」` : '';
  if (j.kind === 'added') return `新しい版の p.${j.b}${t}：前の版にないページ（増えたページ）`;
  if (j.kind === 'removed') return `前の版の p.${j.a}${t}：新しい版に合うページがありません（なくなったページ、または図面以外のページ）`;
  const how = { 図面名: '図面名で対応', 絵と文字: '文字と絵の形で対応', 絵の形: '絵の形で対応', 特徴点: 'スキャンを図面の形で対応', 手で指定: '手で組にしたページ' }[j.by] || '';
  return `新しい版 p.${j.b} ↔ 前の版 p.${j.a}${t}${how ? `（${how}）` : ''}`;
}

// ページの組を確かめる・直す（自動で組にした結果を、人が見て直してから比べ直す）
// 新しい版のページごとに「前の版のどのページと比べるか」を選ぶ。小さな絵で両方を見比べられる
async function openPairEditor() {
  const box = $('#ov-pairs');
  if (!box || !ov.docs) return;
  if (!box.hidden) { box.hidden = true; return; }
  const [pa, pb] = ov.docs, na = pa.numPages, nb = pb.numPages;
  const pm = state.run?.pagemap;
  const titleA = pm?.titleA || {}, titleB = pm?.titleB || {};
  const auto = new Map((pm?.pairs || Array.from({ length: Math.min(na, nb) }, (_, i) => ({ a: i + 1, b: i + 1 }))).map(x => [x.b, x]));
  const skipped = new Set(pm?.skipped || []);
  const pick = Object.fromEntries(Array.from({ length: nb }, (_, i) => {
    const b = i + 1;
    return [b, auto.has(b) ? String(auto.get(b).a) : skipped.has(b) ? 'skip' : 'add'];
  }));
  const t = (x, n) => (x[n] ? `「${clip(x[n], 16)}」` : '');
  const options = cur => [
    ...Array.from({ length: na }, (_, i) => `<option value="${i + 1}" ${cur === String(i + 1) ? 'selected' : ''}>前の版 p.${i + 1}${h(t(titleA, i + 1))}</option>`),
    `<option value="add" ${cur === 'add' ? 'selected' : ''}>前の版にない（増えたページ）</option>`,
    `<option value="skip" ${cur === 'skip' ? 'selected' : ''}>比べない</option>`,
  ].join('');
  box.innerHTML = `<div class="pairs-h"><b>比べるページの組</b><span class="small muted">新しい版のページごとに、前の版のどのページと比べるかを選びます。小さな絵で同じ図面か確かめてください。</span></div>
    <ol class="pairs">${Array.from({ length: nb }, (_, i) => {
      const b = i + 1;
      return `<li class="pair" data-b="${b}">
        <figure class="th" data-side="b" data-n="${b}"><figcaption>新しい版 p.${b}${h(t(titleB, b))}</figcaption><div class="th-img"></div></figure>
        <div class="pair-mid"><span aria-hidden="true">↔</span><select class="pick" data-b="${b}" aria-label="新しい版 p.${b} と比べるページ">${options(pick[b])}</select></div>
        <figure class="th" data-side="a"><figcaption></figcaption><div class="th-img"></div></figure></li>`;
    }).join('')}</ol>
    <p class="pairs-msg" id="pairs-msg" aria-live="polite"></p>
    <div class="pairs-act"><button class="btn btn-sm" id="pairs-auto" type="button">自動の組に戻す</button><button class="btn btn-sm" id="pairs-close" type="button">閉じる</button><button class="btn-primary" id="pairs-run" type="button">この組で比べ直す</button></div>`;
  box.hidden = false;
  box.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

  const thumb = async (side, n, el) => {
    el.replaceChildren();
    if (!n) { el.textContent = side === 'a' ? '（前の版のページなし）' : ''; return; }
    const key = `${side}${n}`;
    if (!ov.thumbs.has(key)) ov.thumbs.set(key, renderPage(side === 'a' ? pa : pb, n, 360).then(r => r.canvas.toDataURL('image/jpeg', 0.7)));
    const img = new Image();
    img.alt = `${side === 'a' ? '前の版' : '新しい版'} p.${n} の小さな絵`;
    img.src = await ov.thumbs.get(key);
    el.replaceChildren(img);
  };
  const showA = li => {
    const v = li.querySelector('select').value, fig = li.querySelector('[data-side="a"]'), a = Number(v) || 0;
    fig.querySelector('figcaption').textContent = a ? `前の版 p.${a}${t(titleA, a)}` : v === 'skip' ? 'このページは比べません' : '前の版にないページとして出します';
    li.classList.toggle('skip', v === 'skip');
    return thumb('a', a, fig.querySelector('.th-img'));
  };
  const check = () => {
    const used = new Map();
    box.querySelectorAll('select').forEach(s => { if (Number(s.value)) used.set(s.value, [...(used.get(s.value) || []), s.dataset.b]); });
    const dup = [...used].filter(([, bs]) => bs.length > 1);
    const left = Array.from({ length: na }, (_, i) => i + 1).filter(a => !used.has(String(a)));
    const msg = $('#pairs-msg');
    msg.classList.toggle('ng', dup.length > 0);
    msg.textContent = dup.length
      ? dup.map(([a, bs]) => `前の版 p.${a} が、新しい版の ${bs.map(b => 'p.' + b).join('・')} の両方に選ばれています。どちらか1つにしてください。`).join(' ')
      : left.length ? `新しい版のどのページとも組にならない前の版のページ：${left.map(a => 'p.' + a).join('・')}（なくなったページとして出します）` : '';
    $('#pairs-run').disabled = dup.length > 0;
  };
  // 絵は上から順に1枚ずつ描く（一度にたくさん描くとスマホで重くなるため）
  (async () => {
    for (const li of box.querySelectorAll('.pair')) {
      if (box.hidden) return;
      await thumb('b', Number(li.dataset.b), li.querySelector('[data-side="b"] .th-img'));
      await showA(li);
    }
  })();
  box.querySelectorAll('select').forEach(s => s.onchange = () => { showA(s.closest('.pair')); check(); });
  check();
  $('#pairs-close').onclick = () => { box.hidden = true; };
  $('#pairs-auto').onclick = async () => {
    const btn = $('#pairs-auto');
    busy(btn, true, '組み直しています');
    try {
      const m = await matchPages(state.session.old, state.session.new, () => {});
      const byB = new Map(m.pairs.map(x => [x.b, x.a]));
      box.querySelectorAll('select').forEach(s => { s.value = byB.has(Number(s.dataset.b)) ? String(byB.get(Number(s.dataset.b))) : 'add'; showA(s.closest('.pair')); });
      check();
    } finally { busy(btn, false, '自動の組に戻す'); }
  };
  $('#pairs-run').onclick = async () => {
    const btn = $('#pairs-run');
    busy(btn, true, '比べ直しています');
    try {
      const rows = [...box.querySelectorAll('select')].map(s => ({ b: Number(s.dataset.b), v: s.value }));
      const pairs = rows.filter(r => Number(r.v)).map(r => {
        const a = Number(r.v), was = auto.get(r.b);
        return was && was.a === a ? { ...was } : { a, b: r.b, by: '手で指定' };
      });
      const usedA = new Set(pairs.map(x => x.a));
      const map = {
        pairs, added: rows.filter(r => r.v === 'add').map(r => r.b), removed: Array.from({ length: na }, (_, i) => i + 1).filter(a => !usedA.has(a)),
        skipped: rows.filter(r => r.v === 'skip').map(r => r.b), titleA, titleB, pagesA: na, pagesB: nb, manual: true,
      };
      const { old: a, new: b } = state.session;
      const [da, db] = await Promise.all([parse(a), parse(b)]);
      const findings = changesToFindings(diffPdf(da, db, map), a.name, b.name, 'pdf');
      await saveRun({ mode: 'pair', title: `${a.name} → ${b.name}（ページの組を手で直して比較）`, docs: [{ name: a.name, role: 'old' }, { name: b.name, role: 'new' }], findings, pagemap: map });
      toast('直した組で比べ直しました');
    } catch (e) {
      console.error(e); $('#pairs-msg').textContent = '比べ直せませんでした：' + (e.message || e);
    } finally { busy(btn, false, 'この組で比べ直す'); }
  };
}

// 前の版のページを、変換 H（PDF の pt 座標）で新しい版の画像に重なるように写す（スキャンの傾き・伸び縮みを直す）
function warpTo(ca, sa, cb, sb, H) {
  const cv = state.cv;
  if (!cv || !H) return null;
  const S = (s) => [s, 0, 0, 0, s, 0, 0, 0, 1], Si = (s) => [1 / s, 0, 0, 0, 1 / s, 0, 0, 0, 1];
  const mul = (x, y) => { const r = new Array(9).fill(0); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) r[i * 3 + j] += x[i * 3 + k] * y[k * 3 + j]; return r; };
  const Hpx = mul(S(sb), mul(H, Si(sa)));
  const src = cv.imread(ca), dst = new cv.Mat(), M = cv.matFromArray(3, 3, cv.CV_64F, Hpx);
  cv.warpPerspective(src, dst, M, new cv.Size(cb.width, cb.height), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(255, 255, 255, 255));
  const out = document.createElement('canvas');
  cv.imshow(out, dst);
  src.delete(); dst.delete(); M.delete();
  return out;
}

// 1組分を描く（重ね合わせ・変更前・変更後の3つの絵と、件数）
async function drawJob(p) {
  const j = ov.jobs[p - 1], [pa, pb] = ov.docs, width = ov.hi.has(p) ? HI_WIDTH : 2400; // 細い文字がつぶれないよう大きめに描く
  if (j.kind !== 'pair') {
    const { canvas } = await renderPage(j.kind === 'added' ? pb : pa, j.kind === 'added' ? j.b : j.a, width);
    return { views: { mix: canvas, old: canvas, new: canvas }, after: canvas, marks: [], lines: 0, text: 0, shift: { dx: 0, dy: 0 }, whole: j.kind, n: 1 };
  }
  let [{ canvas: ca, words: wa, scale: sa }, { canvas: cb, scale, words: wb }] = await Promise.all([renderPage(pa, j.a, width), renderPage(pb, j.b, width)]);
  let warped = false;
  if (j.H) { const w = warpTo(ca, sa, cb, scale, j.H); if (w) { ca = w; wa = []; warped = true; } }
  // CAD の PDF は線データで比べる（小さなずれに強く、線も文字もくっきり）。線データがないページ・スキャンは画像で比べる
  let vec = null;
  if (!warped) {
    try { const [ga, gb] = await Promise.all([pa.getPage(j.a), pb.getPage(j.b)]); vec = await composeVector(pdfjs.OPS, ga, gb, cb, scale, wa, wb, sa); }
    catch (e) { console.error(e); vec = null; }
  }
  const { canvas, boxes, shift, moved, nudged } = vec || compose(ca, cb, { a: wa, b: wb }, { scan: warped });
  // 文字の差分で見つけた場所にも枠（小さな数字の書き換えは線の差だけでは目立たないため）
  const ctx = canvas.getContext('2d');
  ctx.strokeStyle = '#f7890a'; ctx.lineWidth = 3;
  const textBoxes = (state.run?.findings || []).filter(f => f.at && f.at.page === j.b);
  for (const f of textBoxes) {
    const { x, y, w, h: hh } = f.at;
    ctx.strokeRect((x - 6) * scale, (y - hh - 6) * scale, (w + 12) * scale, (hh + 14) * scale);
  }
  const marks = markList(boxes, textBoxes, scale, cb.width);
  return { views: { mix: canvas, old: ca, new: cb }, after: cb, marks, lines: boxes.length, text: textBoxes.length, shift, moved, nudged, warped, vector: !!vec, hi: width > 2400,
    n: marks.filter(m => !m.weak).length };
}

// ○印を付ける場所（変更後の図面の px）。線の違いと文字の違いが重なる所は1つにまとめる
function markList(boxes, textBoxes, scale, width) {
  const list = [
    ...boxes.map(b => ({ x: b.bx, y: b.by, w: b.w, h: b.h, textOnly: b.textOnly, lines: 1, texts: [] })),
    ...textBoxes.map(f => ({ x: (f.at.x - 6) * scale, y: (f.at.y - f.at.h - 6) * scale, w: (f.at.w + 12) * scale, h: (f.at.h + 14) * scale, textOnly: f.category === '移動', lines: 0, texts: [f] })),
  ];
  const hit = (a, b) => a.x < b.x + b.w + 8 && b.x < a.x + a.w + 8 && a.y < b.y + b.h + 8 && b.y < a.y + a.h + 8;
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < list.length && !merged; i++) for (let k = i + 1; k < list.length; k++) {
      const a = list[i], b = list[k];
      if (!hit(a, b)) continue;
      const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
      list[i] = { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y, textOnly: a.textOnly && b.textOnly,
        lines: a.lines + b.lines, texts: [...a.texts, ...b.texts] };
      list.splice(k, 1); merged = true; break;
    }
  }
  for (const m of list) m.weak = weakReason(m, width);
  // はっきりした違いを先に、「念のため確認」を後に。それぞれ上から順（番号＝この並び）
  return list.sort((a, b) => !!a.weak - !!b.weak || a.y - b.y || a.x - b.x);
}

// 確からしさが低い違い（一覧の「念のため確認」にまとめる）。空文字ならはっきりした違い
const SMALL_MARK = 0.012; // 図面の幅のこの割合より小さい、線だけの違い（A3横で約5mm）
function weakReason(m, width) {
  if (m.textOnly) return '文字の位置を動かしただけ';
  if (!m.texts.length && Math.max(m.w, m.h) < width * SMALL_MARK) return '小さな線の違い';
  return '';
}

// その○印を出すか（押して消した・戻したものはそれを優先。文字の位置だけの所は、チェックを入れたときだけ）
const markOn = (p, i, m) => ov.pick[`${p}:${i}`] ?? (!m.textOnly || ov.textMoves);

// 変更後の図面に○印を描く。forPrint でなければ、消した印も薄い点線で残す（押すと戻せるように）
function drawMarked(p, c, base = c.after, k = 1) {
  const out = document.createElement('canvas');
  out.width = base.width; out.height = base.height;
  const ctx = out.getContext('2d');
  ctx.drawImage(base, 0, 0);
  const forPrint = base !== c.after, lw = Math.max(3, out.width / 450);
  c.marks.forEach((m, i) => {
    const on = markOn(p, i, m);
    if (!on && forPrint) return;
    const pad = 14 * k, rx = (m.w * k) / 2 * 1.2 + pad, ry = (m.h * k) / 2 * 1.2 + pad;
    ctx.beginPath();
    ctx.ellipse((m.x + m.w / 2) * k, (m.y + m.h / 2) * k, Math.max(rx, 22 * k), Math.max(ry, 22 * k), 0, 0, Math.PI * 2);
    ctx.setLineDash(on ? [] : [10, 8]);
    ctx.strokeStyle = on ? '#e60012' : 'rgba(120,120,120,.7)';
    ctx.lineWidth = on ? lw : Math.max(2, lw / 2);
    ctx.stroke();
  });
  return out;
}

function markCount(p, c) {
  const on = c.marks.filter((m, i) => markOn(p, i, m)).length;
  const text = c.marks.filter((m, i) => m.textOnly && !markOn(p, i, m) && ov.pick[`${p}:${i}`] === undefined).length;
  return { on, text, off: c.marks.length - on - text };
}

// 今の表示（重ね・並べる・変更前・変更後・○印）を出す
// 図面の上には、変わった場所の番号を重ねる（一覧の番号と同じ。押すとその場所を選ぶ）
const HI_WIDTH = 3600; // 「細かく比べ直す」ときの描く大きさ（ふだんは 2400px）

function showView() {
  const p = ov.page, c = ov.cache.get(p);
  if (!c) return;
  const wrap = $('#ov');
  const sbs = ov.mode === 'sbs' && !c.whole;
  wrap.classList.toggle('sbs', sbs);
  $('#ov-marks').hidden = ov.mode !== 'mark';
  if (c.whole) {
    wrap.replaceChildren(stageOf(c.views.new, null));
    if (ov.mode === 'mark') $('#ov-mark-note').textContent = 'このページは組になる前の版がないので、○印はありません。';
  } else if (sbs) {
    const L = paneOf('変更前', stageOf(c.views.old, null)), R = paneOf('変更後', stageOf(c.after, c));
    wrap.replaceChildren(L, R);
    syncScroll(L.lastChild, R.lastChild);
  } else if (ov.mode === 'mark') {
    const cv = drawMarked(p, c);
    cv.classList.add('markable');
    cv.onclick = ev => {
      const r = cv.getBoundingClientRect(), x = (ev.clientX - r.left) * cv.width / r.width, y = (ev.clientY - r.top) * cv.height / r.height;
      // 押した所にいちばん近い○印（中心からの近さを、印の大きさで割って比べる）
      let best = -1, bd = 1.6;
      c.marks.forEach((m, i) => {
        const d = Math.hypot((x - m.x - m.w / 2) / (m.w / 2 * 1.2 + 22), (y - m.y - m.h / 2) / (m.h / 2 * 1.2 + 22));
        if (d < bd) { bd = d; best = i; }
      });
      if (best >= 0) toggleMark(best);
    };
    wrap.replaceChildren(stageOf(cv, c));
    const n = markCount(p, c);
    $('#ov-mark-note').textContent = `○印 ${n.on}か所` + (n.text ? `（文字の位置を動かしただけの所 ${n.text}か所は○なし）` : '') + (n.off ? `・外した印 ${n.off}か所` : '') + '。○を押すと外せます（もう一度押すと戻ります）。';
  } else {
    wrap.replaceChildren(stageOf(c.views[ov.mode] || c.views.new, ov.mode === 'old' ? null : c));
  }
  applyZoom();
  renderMarkList();
}

// 図面1枚と、その上の番号（c があるときだけ。位置は図面に対する割合なので、拡大しても合う）
function stageOf(canvas, c) {
  const st = document.createElement('div');
  st.className = 'ov-stage';
  st.append(canvas);
  if (c?.marks?.length) {
    const layer = document.createElement('div');
    layer.className = 'ov-pins';
    st.append(layer);
    paintPins(layer, c);
  }
  return st;
}

function paintPins(layer, c) {
  const W = c.after.width, H = c.after.height, p = ov.page;
  const pct = (v, all) => `${(v / all * 100).toFixed(3)}%`;
  layer.innerHTML = c.marks.map((m, i) => {
    const on = markOn(p, i, m);
    const ring = i === ov.sel ? `<span class="ov-ring" style="left:${pct(m.x - 18, W)};top:${pct(m.y - 18, H)};width:${pct(m.w + 36, W)};height:${pct(m.h + 36, H)}"></span>` : '';
    return `${ring}<button type="button" class="ov-pin ${m.weak ? 'weak' : ''} ${on ? '' : 'off'} ${i === ov.sel ? 'on' : ''}" data-i="${i}"
      style="left:${pct(m.x, W)};top:${pct(m.y, H)}" aria-label="${i + 1}番：${h(markLabel(m))}">${i + 1}</button>`;
  }).join('');
  layer.onclick = e => { const b = e.target.closest('[data-i]'); if (b) { e.stopPropagation(); focusMark(Number(b.dataset.i)); } };
}

function paneOf(label, stage) {
  const pane = document.createElement('div');
  pane.className = 'ov-pane';
  const head = document.createElement('div');
  head.className = 'ov-pane-h';
  head.textContent = label;
  const sc = document.createElement('div');
  sc.className = 'ov-scroll';
  sc.append(stage);
  pane.append(head, sc);
  return pane;
}

// 並べたとき、片方を動かすともう片方も同じ所へ動く
function syncScroll(a, b) {
  let lock = false;
  const follow = (from, to) => () => {
    if (lock) return;
    lock = true;
    const rx = from.scrollLeft / Math.max(1, from.scrollWidth - from.clientWidth), ry = from.scrollTop / Math.max(1, from.scrollHeight - from.clientHeight);
    to.scrollLeft = rx * (to.scrollWidth - to.clientWidth); to.scrollTop = ry * (to.scrollHeight - to.clientHeight);
    requestAnimationFrame(() => { lock = false; });
  };
  a.addEventListener('scroll', follow(a, b), { passive: true });
  b.addEventListener('scroll', follow(b, a), { passive: true });
}

// 拡大・位置合わせに使う、スクロールする枠（並べているときは「変更後」の側）
function scroller() {
  const wrap = $('#ov');
  return wrap?.classList.contains('sbs') ? wrap.querySelector('.ov-pane:last-child .ov-scroll') : wrap;
}

// 拡大：図面の幅を枠の何倍にするか（枠の中で縦横にスクロールして見る）
function applyZoom() {
  $('#ov')?.querySelectorAll('.ov-stage').forEach(st => { st.style.width = `${ov.zoom * 100}%`; });
}

function setZoom(z, keepCenter = true) {
  const s = scroller(), old = ov.zoom;
  // 見ていた所（画面の中央）を保ったまま拡大・縮小する
  const cx = s ? (s.scrollLeft + s.clientWidth / 2) / old : 0, cy = s ? (s.scrollTop + s.clientHeight / 2) / old : 0;
  ov.zoom = z;
  document.querySelectorAll('[data-zoom]').forEach(x => { const on = Number(x.dataset.zoom) === z; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
  applyZoom();
  if (s && keepCenter) { s.scrollLeft = cx * z - s.clientWidth / 2; s.scrollTop = cy * z - s.clientHeight / 2; }
}

// 一覧の項目・図面の番号を押したとき：その場所を拡大して真ん中に出す
function focusMark(i) {
  const c = ov.cache.get(ov.page);
  if (!c?.marks[i]) return;
  ov.sel = i;
  if (ov.zoom < 2) setZoom(2, false);
  repaintMarks();
  const s = scroller(), st = s?.querySelector('.ov-stage');
  if (!st) return;
  const m = c.marks[i], k = st.offsetWidth / c.after.width;
  const smooth = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  s.scrollTo({ left: (m.x + m.w / 2) * k - s.clientWidth / 2, top: (m.y + m.h / 2) * k - s.clientHeight / 2, behavior: smooth });
  const r = $('#ov').getBoundingClientRect();
  if (r.top < 0 || r.bottom > innerHeight) $('#ov').scrollIntoView({ block: 'nearest', behavior: smooth });
}

// 外す・戻す（○印の画面でも、一覧からでも同じ）
function toggleMark(i) {
  const p = ov.page, c = ov.cache.get(p);
  if (!c?.marks[i]) return;
  ov.pick[`${p}:${i}`] = !markOn(p, i, c.marks[i]);
  if (ov.mode === 'mark') {
    const s = scroller(), top = s.scrollTop, left = s.scrollLeft;
    showView();
    s.scrollTop = top; s.scrollLeft = left;
  } else repaintMarks();
}

function repaintMarks() {
  const c = ov.cache.get(ov.page);
  if (!c) return;
  $('#ov')?.querySelectorAll('.ov-pins').forEach(l => paintPins(l, c));
  renderMarkList();
}

// 一覧に出す言葉
function markLabel(m) {
  if (m.texts.length) return clip(m.texts[0].title, 34) + (m.texts.length > 1 ? `ほか${m.texts.length - 1}件` : '');
  return m.weak === '小さな線の違い' ? '小さな線の違い' : '線の違い';
}
const PLACE = [['左上', '上', '右上'], ['左', '中央', '右'], ['左下', '下', '右下']];
function markSub(m, W, H) {
  const col = Math.min(2, Math.floor((m.x + m.w / 2) / W * 3)), row = Math.min(2, Math.floor((m.y + m.h / 2) / H * 3));
  const parts = [`図面の${PLACE[row][col]}あたり`];
  if (m.weak) parts.push(m.weak);
  else if (m.lines && m.texts.length) parts.push('線と文字');
  return parts.join('・');
}

// 右（スマホでは下）の「変わった場所」の一覧
function renderMarkList() {
  const el = $('#ov-list');
  if (!el) return;
  const p = ov.page, c = ov.cache.get(p);
  if (!c) { el.innerHTML = ''; return; }
  if (c.whole) {
    el.innerHTML = `<div class="ovl-h"><b>このページ</b></div><p class="ovl-empty">${c.whole === 'added' ? '前の版にないページです（増えたページ）。' : '新しい版に合うページがありません（なくなったページ）。'}</p>`;
    return;
  }
  const W = c.after.width, H = c.after.height;
  const item = ([m, i]) => {
    const on = markOn(p, i, m);
    return `<li class="ovi ${on ? '' : 'off'} ${i === ov.sel ? 'on' : ''}">
      <button type="button" class="ovi-go" data-go="${i}"><span class="ovi-n ${m.weak ? 'weak' : ''}">${i + 1}</span><span class="ovi-t"><b>${h(markLabel(m))}</b><small>${h(markSub(m, W, H))}${on ? '' : '・外しました'}</small></span></button>
      <button type="button" class="ovi-x" data-x="${i}" aria-label="${i + 1}番を${on ? '外す' : '戻す'}">${on ? '外す' : '戻す'}</button></li>`;
  };
  const all = c.marks.map((m, i) => [m, i]), sure = all.filter(([m]) => !m.weak), weak = all.filter(([m]) => m.weak);
  el.innerHTML = `<div class="ovl-h"><b>変わった場所 <span class="num">${sure.length}</span>か所</b>
      <button class="btn btn-sm" id="ov-hi" type="button" ${c.hi ? 'disabled' : ''}>${c.hi ? '細かく比べ直しました' : '細かく比べ直す'}</button></div>
    ${sure.length ? `<ol class="ovl">${sure.map(item).join('')}</ol>` : '<p class="ovl-empty">はっきりした違いはありません。</p>'}
    ${weak.length ? `<details class="ovl-weak" ${ov.weakOpen ? 'open' : ''}><summary>念のため確認 <span class="num">${weak.length}</span>か所<small>小さな線の違い・文字の位置だけの移動など。違いでないことが多いものです</small></summary><ol class="ovl">${weak.map(item).join('')}</ol></details>` : ''}
    <p class="ovl-foot">押すとその場所を拡大します。違いでない所は「外す」（○印の印刷にも出ません）。</p>`;
  el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => focusMark(Number(b.dataset.go)));
  el.querySelectorAll('[data-x]').forEach(b => b.onclick = () => toggleMark(Number(b.dataset.x)));
  el.querySelector('details')?.addEventListener('toggle', e => { ov.weakOpen = e.target.open; });
  $('#ov-hi').onclick = () => recompareHi(p);
  el.querySelector('.ovi.on')?.scrollIntoView({ block: 'nearest' });
}

// このページだけ、大きく描き直して比べ直す（細い線の違いを見落とさないように）
async function recompareHi(p) {
  if (ov.hi.has(p) || ov.busy) return;
  ov.hi.add(p);
  for (const k of Object.keys(ov.pick)) if (k.startsWith(`${p}:`)) delete ov.pick[k]; // 場所の番号が変わるので外した印は戻す
  ov.cache.delete(p);
  $('#ov-hi').disabled = true; $('#ov-hi').textContent = '比べ直しています…';
  await goPage(p);
}

// ○印つきの変更後図面を、全ページまとめて印刷（PDFで保存）または画像の zip にする
async function exportMarked(how) {
  if (!ov.docs || ov.busy) return;
  ov.busy = true;
  const prog = $('#ov-prog'), keep = prog.textContent, btns = [$('#ov-print'), $('#ov-zip')];
  btns.forEach(b => { b.disabled = true; });
  try {
    const sheets = [], W = 3000; // 印刷用に、変更後の図面を細かく描き直す
    for (let p = 1; p <= ov.pages; p++) {
      const j = ov.jobs[p - 1];
      if (j.kind === 'removed') continue; // 変更後の図面がないページ
      prog.textContent = `○印つきの図面を用意しています ${p} / ${ov.pages}…`;
      const c = ov.cache.get(p) || await drawJob(p);
      ov.counts[p] = c.n;
      const { canvas: big } = await renderPage(ov.docs[1], j.b, W);
      const k = big.width / (c.after?.width || big.width);
      const sheet = c.whole ? big : drawMarked(p, c, big, k);
      const n = c.whole ? 0 : c.marks.filter((m, i) => markOn(p, i, m)).length;
      const t = j.title ? `「${j.title}」` : '';
      sheets.push({ canvas: sheet, name: `${String(j.b).padStart(2, '0')}_新しい版p${j.b}`, title: `新しい版 p.${j.b}${t}　${c.whole ? '増えたページ' : `変更の○印 ${n}か所`}` });
    }
    if (!sheets.length) { toast('印刷できるページがありません'); return; }
    prog.textContent = how === 'zip' ? '画像をまとめています…' : '印刷の画面を開いています…';
    const name = state.session.new?.name?.replace(/\.pdf$/i, '') || '変更後';
    if (how === 'zip') { await saveZip(sheets, `${name}_○印つき_${today()}.zip`); toast(`${sheets.length}ページを画像にして保存しました`); }
    else await printSheets(sheets, { heading: `${name}（変更前：${state.session.old?.name || ''}）` });
  } catch (e) {
    console.error(e);
    toast('まとめて保存できませんでした：' + e.message, 6000);
  } finally {
    ov.busy = false;
    btns.forEach(b => { b.disabled = false; });
    prog.textContent = keep;
    renderStrip();
  }
}

async function goPage(p) {
  if (!ov.docs || p < 1 || p > ov.pages) return;
  ov.page = p;
  const my = ++ov.seq; // 素早く押したときは最後のページだけ描く
  renderStrip();
  const prog = $('#ov-prog');
  if (!ov.cache.has(p)) {
    prog.textContent = `${jobLabel(ov.jobs[p - 1])} を描いています…`;
    $('#ov').classList.add('loading');
    const c = await drawJob(p);
    ov.cache.set(p, c);
    // 大きな画像なので、近くの数ページ分だけ残す
    for (const k of ov.cache.keys()) if (Math.abs(k - p) > 1) ov.cache.delete(k);
    ov.counts[p] = c.n; // 描けたら、線と文字の違いを合わせた件数にする
  }
  if (my !== ov.seq) return;
  $('#ov').classList.remove('loading');
  const c = ov.cache.get(p);
  ov.sel = -1;
  showView();
  scroller().scrollTop = 0;
  const j = ov.jobs[p - 1];
  prog.textContent = `${ov.pages > 1 ? `${p} / ${ov.pages}　` : ''}${jobTitle(j)}` +
    (c.whole ? '' : `　線の違い ${c.lines}か所・文字の違い ${c.text}か所${c.hi ? '（細かく比べ直しました）' : ''}${c.vector ? `（線データで比較。${(VEC_TOL / 72 * 25.4).toFixed(1)}mm以内のずれは同じ線とみなしています）` : '（画像で比較）'}${c.warped ? '（スキャンの傾き・伸び縮みを直して比較。スキャンは文字が読めないので、文字の比較はしていません）' : ''}${shiftNote(c)}`);
  renderStrip();
  // 次のページを先に描いておく（押したらすぐ出るように）
  if (p < ov.pages && !ov.cache.has(p + 1)) setTimeout(() => { if (ov.page === p && my === ov.seq) prefetch(p + 1); }, 300);
}

// 位置合わせの説明（図が動いただけの場所は、変更として数えていない）
function shiftNote(c) {
  const parts = [];
  if (c.shift.dx || c.shift.dy) parts.push(`全体の位置ずれ ${c.shift.dx}, ${c.shift.dy}px`);
  if (c.moved) parts.push(`用紙の中で動いた図 ${c.moved}か所`);
  if (c.nudged) parts.push(`数pxずれただけの線 ${c.nudged}か所`);
  return parts.length ? `（${parts.join('・')}を合わせて比較）` : '';
}

async function prefetch(p) {
  if (!ov.docs || ov.cache.has(p)) return;
  const c = await drawJob(p);
  if (ov.cache.has(p)) return;
  ov.cache.set(p, c);
  ov.counts[p] = c.n;
  renderStrip();
}

// ← → キーでページ送り（入力中・メニューを開いているときは除く）
document.addEventListener('keydown', e => {
  if (!ov.docs || ov.pages < 2 || !$('#ov-strip') || drawer.classList.contains('open')) return;
  if (e.target.closest('input, textarea, select')) return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); goPage(ov.page - 1); }
  if (e.key === 'ArrowRight') { e.preventDefault(); goPage(ov.page + 1); }
});

// ---------- 指摘の詳細 ----------
async function showItem(runId, fid) {
  let run;
  try { run = await fetchRun(runId); } catch (e) { app.innerHTML = `<div class="card empty"><b>${h(e.message)}</b></div>`; return; }
  const f = run.findings.find(x => x.id === fid);
  if (!f) { app.innerHTML = `<a class="back" href="#run-${runId}">← 照合結果へ</a><div class="card empty"><b>指摘が見つかりません</b></div>`; return; }
  const st = stateOf(f, run);
  const conf = run.confirmed[f.id];
  app.innerHTML = `
    <a class="back" href="#run-${runId}">← 照合結果へ</a>
    <div class="card flowhead">
      <div class="row1"><h1>${h(f.title)}</h1><span class="chip ${f.source === 'ai' && st !== 'done' ? 'chip-blue' : CHIP[st][1]}" style="margin-left:auto">${f.source === 'ai' ? 'AI・' : ''}${CHIP[st][0]}</span></div>
      <div class="small muted">${h(f.category)}　${h(f.key || '')}${f.name ? '　' + h(f.name) : ''}　／　${{ rule: 'ルール照合', diff: '新旧比較', ai: 'AI照合' }[f.source] || ''}</div>
      <div class="dates" style="grid-template-columns:repeat(${Math.min(3, Math.max(2, f.obs.length))}, minmax(0,1fr))">
        ${f.obs.map((o, i) => `<div class="d ${i === f.obs.length - 1 && f.kind !== 'missing' && f.obs.length > 1 ? 'hand' : ''}"><span class="k">${h(o.doc)}　${h(o.loc)}</span><b>${h(o.value)}</b></div>`).join('')}
      </div>
    </div>
    <section class="card section">
      <div class="section-h"><span class="t">確認してほしいこと</span></div>
      <ul class="items">
        <li>${h(f.message)}</li>
        ${f.obs.map(o => `<li class="evi"><span>${h(o.doc)}　<span class="muted">${h(o.loc)}</span><br><span class="q">${h(o.value)}</span></span>${o.verified === true ? '<span class="ok">資料に記載あり</span>' : o.verified === false ? '<span class="ng">資料に見つからない</span>' : ''}</li>`).join('')}
      </ul>
    </section>
    <section class="card section">
      <div class="section-h"><span class="t">確認の記録</span>${conf ? `<span class="prog">${fmtTime(conf.at)} 確認</span>` : ''}</div>
      <div class="pad">
        <div class="field"><label for="note">メモ（直した内容・問い合わせ先など）</label><textarea class="input note" id="note">${h(conf?.note || '')}</textarea></div>
        <div class="actions">${conf
          ? `<button class="btn" id="unconfirm" type="button">確認済みを取り消す</button><button class="btn-primary" id="confirm" type="button">メモを保存</button>`
          : `<button class="btn-primary" id="confirm" type="button">確認済みにする</button>`}
          ${nextLink(run, f)}</div>
      </div>
    </section>`;
  $('#confirm').onclick = () => setConfirmed(run, f, true, $('#note').value);
  if ($('#unconfirm')) $('#unconfirm').onclick = () => setConfirmed(run, f, false);
  setSync(run.at);
}

function nextLink(run, f) {
  const list = visible(run);
  const i = list.findIndex(x => x.id === f.id);
  const next = list[i + 1];
  return next ? `<a class="btn" href="#item-${run.id}-${next.id}">次の指摘へ</a>` : '';
}

async function setConfirmed(run, f, confirmed, note = '') {
  try { run.confirmed = await api.patch(run.id, { findingId: f.id, confirmed, note }); } catch (e) { return toast(e.message); }
  toast(confirmed ? '確認済みにしました' : '確認済みを取り消しました');
  showItem(run.id, f.id);
}

// ---------- 記録 ----------
async function showHistory() {
  const list = await api.list().catch(() => []);
  const open = list.reduce((n, r) => n + r.counts.ng + r.counts.check, 0);
  app.innerHTML = `
    ${phead('History', '照合の記録', `照合した資料の名前と指摘、確認済みの印を${LOCAL ? 'このブラウザの中に' : ''}残しています。資料ファイル自体は保存していません。`)}
    <section class="summary" aria-label="集計">
      ${stat('x', '記録', list.length, '件', '照合した回数')}
      ${stat('x', '未確認', open, '件', '不一致と要確認のうち確認前', open > 0 ? 'alert' : '')}
    </section>
    ${list.length ? `<div class="card plist"><table><thead><tr><th>照合した資料</th><th>日時</th><th>方法</th><th>指摘</th></tr></thead><tbody>${list.map(r => `
      <tr class="row" data-href="#run-${r.id}"><td><div class="pname"><a href="#run-${r.id}">${h(r.title)}</a></div><div class="paddr">${h(r.docs.map(d => d.name).join('・'))}</div></td>
      <td data-l="日時"><b class="num">${fmtTime(r.at)}</b></td>
      <td data-l="方法"><span>${r.mode === 'pair' ? '新旧比較' : '資料間の照合'}${r.ai && !r.ai.error ? '＋AI' : ''}</span></td>
      <td data-l="指摘"><span>${r.counts.ng ? `<span class="chip chip-red">不一致 ${r.counts.ng}</span> ` : ''}${r.counts.check ? `<span class="chip chip-gray">要確認 ${r.counts.check}</span> ` : ''}${r.counts.change ? `<span class="chip chip-orange">変更 ${r.counts.change}</span> ` : ''}${r.counts.done ? `<span class="chip chip-green">確認済み ${r.counts.done}</span>` : ''}${!r.counts.total ? '<span class="muted">なし</span>' : ''}</span></td></tr>`).join('')}
      </tbody></table></div>` : `<div class="card empty"><b>記録はまだありません</b><a href="#check">資料を照合する</a></div>`}`;
  app.querySelectorAll('tr.row').forEach(tr => tr.onclick = e => { if (!e.target.closest('a')) location.hash = tr.dataset.href; });
  app.querySelectorAll('.summary .stat').forEach(b => { b.disabled = true; b.style.cursor = 'default'; });
  setSync(list[0]?.at);
}

// ---------- CSV（Excelで開ける報告書） ----------
function downloadCsv(run) {
  const max = Math.max(2, ...run.findings.map(f => f.obs.length));
  const head = ['No', '状態', '種類', '出どころ', '指摘', '内容', '記号・品番'];
  for (let i = 1; i <= max; i++) head.push(`資料${i}`, `場所${i}`, `値${i}`);
  head.push('確認日時', 'メモ');
  const rows = [head];
  visible(run).forEach((f, n) => {
    const st = stateOf(f, run);
    const r = [n + 1, CHIP[st][0], f.category, { rule: 'ルール照合', diff: '新旧比較', ai: 'AI照合' }[f.source] || '', f.title, f.message, f.key || ''];
    for (let i = 0; i < max; i++) { const o = f.obs[i] || {}; r.push(o.doc || '', o.loc || '', o.value || ''); }
    r.push(run.confirmed[f.id] ? fmtTime(run.confirmed[f.id].at) : '', run.confirmed[f.id]?.note || '');
    rows.push(r);
  });
  const body = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  if (LOCAL) {
    // Artifact の中ではファイルを保存できないので、クリップボードへ（Excel に貼り付けられる形）
    const tsv = rows.map(r => r.map(v => String(v).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
    navigator.clipboard.writeText(tsv)
      .then(() => toast('コピーしました。Excel に貼り付けてください'))
      .catch(() => toast('コピーできませんでした。サーバー版（start.bat）では CSV で書き出せます'));
    return;
  }
  const csv = '﻿' + body;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `照合結果_${run.at.slice(0, 10)}_${run.title.replace(/[\\/:*?"<>|]/g, '').slice(0, 40)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- 表示設定メニュー（ひな形と同じ動き） ----------
const btn = $('#menu-button'), drawer = $('#list-drawer'), backdrop = $('#backdrop');
function setMenu(open) {
  drawer.classList.toggle('open', open); drawer.toggleAttribute('inert', !open); drawer.setAttribute('aria-hidden', String(!open));
  backdrop.hidden = !open; btn.setAttribute('aria-expanded', String(open)); document.body.classList.toggle('list-drawer-open', open);
  if (open) $('#q').focus(); else btn.focus();
}
btn.onclick = () => setMenu(true);
$('#menu-close').onclick = () => setMenu(false);
backdrop.onclick = () => setMenu(false);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && drawer.classList.contains('open')) { e.preventDefault(); setMenu(false); } });
$('#q').addEventListener('input', e => { state.q = e.target.value; renderList(); });
$('#sort').addEventListener('change', e => { state.sort = e.target.value; renderList(); });
drawer.querySelectorAll('.seg').forEach(seg => seg.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  seg.querySelectorAll('button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
  if (b.dataset.v) { state.view = b.dataset.v; save('view', state.view); }
  if (b.dataset.f) { state.filter = b.dataset.f; markStats(); }
  renderList();
}));
function syncSeg() {
  drawer.querySelectorAll('[data-f]').forEach(x => { const on = x.dataset.f === state.filter; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
}
drawer.querySelectorAll('[data-v]').forEach(x => { const on = x.dataset.v === state.view; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
$('#refresh').onclick = async () => {
  const m = $('#drawer-msg'), b = $('#refresh');
  if (!state.run) return;
  b.disabled = true;
  try {
    const id = state.run.id; state.run = null;
    await fetchRun(id); renderList();
    m.className = 'drawer-msg done'; m.textContent = '最新の記録を読み込みました';
  } catch { m.className = 'drawer-msg error'; m.textContent = '読み込めませんでした。サーバーが動いているか確認してください'; }
  m.hidden = false; b.disabled = false;
};

// ---------- 小物 ----------
function phead(en, jp, sub) {
  return `<div class="phead"><div><div class="kicker">${en}</div><div class="title"><span class="big" aria-hidden="true">${en}</span><h1>${jp}</h1></div></div><div class="sub">${sub}</div></div>`;
}
function setSync(at) {
  const dot = $('#sync-dot'), t = $('#sync-text');
  dot.classList.toggle('warn', false);
  t.textContent = at ? `${fmtTime(at).slice(-5)} 照合` : (state.config.ai ? 'AI照合 使えます' : 'ルール照合');
}
function fmtTime(iso) {
  const d = new Date(iso);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
const short = s => String(s).replace(/\.(pdf|xlsx|xlsm|xls|xlsb|csv)$/i, '');
const clip = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));
function busy(b, on, label) { b.disabled = on; b.innerHTML = on ? `<span class="busy">${h(label)}</span>` : h(label); }
let toastTimer;
function toast(text, ms = 3200) {
  let el = $('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.textContent = text; el.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}
function load(k, d) { try { return localStorage.getItem('gran-shogo:' + k) || d; } catch { return d; } }
function save(k, v) { try { localStorage.setItem('gran-shogo:' + k, v); } catch { /* 保存できなくても動く */ } }
