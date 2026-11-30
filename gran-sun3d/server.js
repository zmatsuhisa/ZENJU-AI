// 日照3D をパソコンで開くための小さなサーバー（ライブラリ不要）。
// 使い方: SITES=<敷地データのフォルダ> npm start → http://127.0.0.1:3986/?site=<記号>
// 敷地データ（sites/<記号>.json）はお客様の敷地の情報なので、リポジトリには入れず外のフォルダから読む。
// このパソコンに Blender（無料）が入っていれば、アプリの「Blender で描き出す」から呼び出してパースを描く。
//   Blender の場所は環境変数 BLENDER（なければ PATH の blender）。描き出しはこのパソコンの中だけで行い、外へは何も送らない。
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const PUB = path.join(__dirname, 'public');
const SITES = process.env.SITES ? path.resolve(process.env.SITES) : path.join(PUB, 'sites');
const PORT = +process.env.PORT || 3986;
const BLENDER = process.env.BLENDER || 'blender';
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.py': 'text/plain; charset=utf-8' };

// ---------- Blender ----------
let blenderInfo = null; // { ok, version }
function checkBlender() {
  if (blenderInfo) return blenderInfo;
  try {
    const r = spawnSync(BLENDER, ['--version'], { encoding: 'utf8', timeout: 30000 });
    const m = (r.stdout || '').match(/Blender\s+([\d.]+)/);
    blenderInfo = m ? { ok: true, version: m[1] } : { ok: false };
  } catch (e) { blenderInfo = { ok: false }; }
  return blenderInfo;
}
let job = null; // 同時に描き出すのは1つだけ { started, sample, samples, done }
function readBody(req, limit) {
  return new Promise((ok, ng) => { const parts = []; let n = 0; req.on('data', c => { n += c.length; if (n > limit) { ng(new Error('大きすぎます')); req.destroy(); } else parts.push(c); }); req.on('end', () => ok(Buffer.concat(parts))); req.on('error', ng); });
}
async function render(req, res, q) {
  if (!checkBlender().ok) { res.writeHead(503, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: 'Blender が見つかりません' })); }
  if (job && !job.done) { res.writeHead(409, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: 'ほかの描き出しの途中です' })); }
  const glb = await readBody(req, 300e6);
  const meta = JSON.parse(Buffer.from(req.headers['x-meta'] || 'e30=', 'base64').toString('utf8'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sun3d-'));
  fs.writeFileSync(path.join(dir, 'scene.glb'), glb);
  fs.writeFileSync(path.join(dir, 'scene.json'), JSON.stringify(meta));
  const out = path.join(dir, 'render.png');
  const num = (k, d, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+q.get(k) || d)));
  const samples = num('samples', 48, 4, 1024);
  const args = ['-b', '-P', path.join(PUB, 'blender', 'sun3d_render.py'), '--', '--glb', path.join(dir, 'scene.glb'), '--out', out,
    '--view', ['main', 'bird', 'eye', 'front'].includes(q.get('view')) ? q.get('view') : 'main',
    '--samples', String(samples), '--width', String(num('w', 1600, 320, 4096)), '--height', String(num('h', 1000, 240, 4096))];
  job = { started: Date.now(), sample: 0, samples, done: false };
  const p = spawn(BLENDER, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  const onOut = d => { const t = d.toString(); log = (log + t).slice(-4000); const m = t.match(/Sample (\d+)\/(\d+)/g); if (m) { const [, a, b] = m[m.length - 1].match(/(\d+)\/(\d+)/); job.sample = +a; job.samples = +b; } };
  p.stdout.on('data', onOut); p.stderr.on('data', onOut);
  const timer = setTimeout(() => p.kill('SIGKILL'), 20 * 60 * 1000);
  p.on('close', code => {
    clearTimeout(timer); job.done = true;
    if (code === 0 && fs.existsSync(out)) { res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(fs.readFileSync(out)); }
    else { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: '描き出しに失敗しました', log: log.slice(-1500) })); }
    fs.rm(dir, { recursive: true, force: true }, () => {});
  });
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x'), u = decodeURIComponent(url.pathname);
  if (u === '/api/blender') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(Object.assign({}, checkBlender(), { job }))); }
  if (u === '/api/blender/render' && req.method === 'POST') return render(req, res, url.searchParams).catch(e => { res.writeHead(500); res.end(String(e.message || e)); });
  const [base, rel] = u.startsWith('/sites/') ? [SITES, u.slice(7)] : [PUB, u === '/' ? 'index.html' : u.slice(1)];
  const f = path.join(base, rel);
  if (!f.startsWith(base + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('見つかりません'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    res.end(buf);
  });
}).listen(PORT, '127.0.0.1', () => console.log(`日照3D: http://127.0.0.1:${PORT}/  （敷地データ: ${SITES}・Blender: ${checkBlender().ok ? checkBlender().version : 'なし'}）`));
