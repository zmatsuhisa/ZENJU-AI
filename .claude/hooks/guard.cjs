#!/usr/bin/env node
// Claude Code の見張り：お客様の図面（黒塗りしていない PDF・Excel・画像など）を Claude に読ませない。
// .claude/settings.json の PreToolUse から呼ばれる。止めるときは終了コード 2（理由は Claude に伝わる）。
//
// 止めるもの（リポジトリの外のファイルだけ。リポジトリには架空の資料しか置かない決まりなので中は見ない）
//   1. 黒塗りの印（資料照合の MASK 画面で保存した PDF）がない PDF・Excel・Word
//   2. 黒塗りしていない PDF が置いてあるフォルダの中のもの全部（スクリーンショット・結果の JSON・ログ）
//      例外：research/e2e/safe_report.py が書いた「数字だけの報告」（safe_report.json / .txt）
// 通すもの
//   - 採点の実行（run_labeled.sh・mk-e2e.cjs・safe_report.py）。図面は端末の中で処理され、出力は数字だけ
//
// 止めた回数は ~/.gran-shogo/guard.log に日時と道具の名前だけ残す（ファイルの名前は残さない。施主名が入っていることがあるため）
//   回数を見る：node .claude/hooks/guard.cjs --count
const fs = require('fs');
const path = require('path');
const os = require('os');

const MARK = '/Producer (GranShogo-Kuronuri-1)';
const DOC = /\.(pdf|xlsx|xlsm|xls|csv|docx|doc|jww|dxf|dwg)$/i;
const IMG = /\.(png|jpe?g|gif|webp|heic|tiff?|bmp)$/i;
const SAFE = /^safe_report\.(json|txt)$/i;
const RUNNERS = /(^|[\s/\\])(run_labeled\.sh|mk-e2e\.cjs|safe_report\.py)(\s|$)/;
const LOG = path.join(os.homedir(), '.gran-shogo', 'guard.log');

const REPO = path.resolve(__dirname, '..', '..');

if (process.argv[2] === '--count') {
  let n = 0; try { n = fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).length; } catch {}
  console.log(`見張りが止めた回数: ${n}`);
  process.exit(0);
}

let raw = '';
process.stdin.on('data', d => (raw += d));
process.stdin.on('end', () => {
  let ev = {};
  try { ev = JSON.parse(raw || '{}'); } catch { process.exit(0); }
  const tool = ev.tool_name || '';
  const inp = ev.tool_input || {};
  const cwd = ev.cwd || process.cwd();
  let targets = [];
  if (tool === 'Read' || tool === 'NotebookRead') targets = [inp.file_path || inp.notebook_path];
  else if (tool === 'Grep' || tool === 'Glob') targets = [inp.path || cwd];
  else if (tool === 'Bash') {
    const cmd = String(inp.command || '');
    if (RUNNERS.test(cmd) && !/\b(cat|head|tail|less|more|strings|xxd|od|base64|pdftotext|pdftoppm|mutool|qpdf)\b/.test(cmd)) process.exit(0);
    targets = pathsIn(cmd, cwd);
  } else process.exit(0);

  for (const t of targets.filter(Boolean)) {
    const why = blocked(path.resolve(cwd, String(t)), tool);
    if (why) {
      try { fs.mkdirSync(path.dirname(LOG), { recursive: true }); fs.appendFileSync(LOG, `${new Date().toISOString()}\t${tool}\t${why.kind}\n`); } catch {}
      process.stderr.write(
        `【止めました】${why.text}\n` +
        'お客様の図面（施主名・住所・金額が入っているもの）は Claude に読ませない決まりです。\n' +
        '・図面を見る必要があるとき：資料照合の MASK 画面（#mask）で黒塗りした PDF を作ってもらい、それを読む\n' +
        '・精度を確かめるとき：DATA=<フォルダ> research/e2e/run_labeled.sh を実行し、<DATA>/safe_report.json（数字だけ）を読む\n');
      process.exit(2);
    }
  }
  process.exit(0);
});

function inside(p, dir) {
  const r = path.relative(dir, p);
  return r === '' || (!r.startsWith('..') && !path.isAbsolute(r));
}

function marked(file) {
  try {
    const fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const head = Buffer.alloc(Math.min(size, 8192)); fs.readSync(fd, head, 0, head.length, 0);
    const tl = Math.min(size, 65536); const tail = Buffer.alloc(tl); fs.readSync(fd, tail, 0, tl, size - tl);
    fs.closeSync(fd);
    return head.toString('latin1').includes(MARK) || tail.toString('latin1').includes(MARK);
  } catch { return false; }
}

// このフォルダに黒塗りしていない PDF があるか（そのフォルダは「お客様の図面の置き場」とみなす）
const rawDirCache = new Map();
function rawDir(dir) {
  if (rawDirCache.has(dir)) return rawDirCache.get(dir);
  let v = false;
  try { v = fs.readdirSync(dir).some(n => /\.pdf$/i.test(n) && !marked(path.join(dir, n))); } catch {}
  rawDirCache.set(dir, v);
  return v;
}

function blocked(p, tool) {
  if (inside(p, REPO)) return null;
  let st = null; try { st = fs.statSync(p); } catch {}
  if (!st) return null;
  const name = path.basename(p);
  if (st.isDirectory()) {
    // Grep・Glob で図面の置き場を探すのも止める（ファイル名に施主名が入っていることがある）
    if (rawDir(p) || hasRawBelow(p)) return { kind: 'dir', text: 'お客様の図面が入っているフォルダの中を探そうとしました。' };
    return null;
  }
  if (SAFE.test(name)) return null;
  if (/\.pdf$/i.test(name) && marked(p)) return null;
  if (DOC.test(name)) return { kind: 'doc', text: '黒塗りしていない資料ファイルを開こうとしました。' };
  // 図面の置き場（とその1つ上）にあるものは、画像・ログ・JSON も止める
  const d = path.dirname(p);
  if (rawDir(d) || (IMG.test(name) && rawDir(path.dirname(d)))) return { kind: 'near', text: 'お客様の図面と同じフォルダにあるファイル（画面の写し・結果・ログ）を開こうとしました。' };
  return null;
}

// 下の2階層までに図面の置き場があるか（DATA/<記号>/scan.pdf の形）
function hasRawBelow(dir, depth = 2) {
  if (depth === 0) return false;
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return false; }
  return ents.filter(e => e.isDirectory()).slice(0, 200).some(e => { const s = path.join(dir, e.name); return rawDir(s) || hasRawBelow(s, depth - 1); });
}

// Bash のコマンドから、実在するファイル・フォルダらしいものを拾う
function pathsIn(cmd, cwd) {
  const out = [];
  const toks = cmd.match(/"[^"]*"|'[^']*'|[^\s;|&<>()]+/g) || [];
  for (let t of toks) {
    t = t.replace(/^['"]|['"]$/g, '').replace(/^[A-Za-z_]+=/, '');
    if (!t || t.startsWith('-')) continue;
    if (t.startsWith('~')) t = path.join(os.homedir(), t.slice(1));
    try { if (fs.existsSync(path.resolve(cwd, t))) out.push(t); } catch {}
  }
  return out;
}
