// 使い方動画を撮る：舞台（stage.html）の上で本物のアプリを動かし、画面を1コマずつ保存する。
// 使い方: node video/record.cjs <作業フォルダ> <サンプル写真フォルダ> [動画の番号...]
//   作業フォルダの durations.json（読み上げの長さ）を読んで、読み上げが終わるまで次へ進まない。
//   出力：<作業フォルダ>/<番号>/frames/*.jpg と timeline.json（コマの時刻・各場面の始まり）
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const WORK = path.resolve(process.argv[2]);
const SAMPLES = path.resolve(process.argv[3]);
const ONLY = process.argv.slice(4);
const scenes = JSON.parse(fs.readFileSync(path.join(__dirname, 'scenes.json'), 'utf8'));
const durations = JSON.parse(fs.readFileSync(path.join(WORK, 'durations.json'), 'utf8'));

// アプリ（public/）と舞台（video/）を同じ所から配る
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };
function serve() {
  return new Promise((ok) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const base = p.startsWith('/__video/') ? path.join(__dirname) : path.join(ROOT, 'public');
      if (p.startsWith('/__video/')) p = p.slice('/__video'.length);
      const f = path.normalize(path.join(base, p === '/' ? 'index.html' : p));
      if (!f.startsWith(base) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => ok(srv));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function recordOne(browser, port, v) {
  const out = path.join(WORK, v.file);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'frames'), { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 612, height: 1088 }, deviceScaleFactor: 1080 / 612 });
  // Artifact の中と同じく「保存・共有」ボタンを出す（押しても何も保存しない）
  await ctx.addInitScript(() => {
    if (window.top !== window) window.claude = { use: async (n) => (n === 'downloads' ? { save: async () => ({ status: 'saved' }) } : null) };
  });
  const page = await ctx.newPage();
  await page.goto(`http://127.0.0.1:${port}/__video/stage.html`);
  await page.evaluate((u) => new Promise((ok) => { const f = document.querySelector('#app'); f.onload = ok; f.src = u; }), `http://127.0.0.1:${port}/`);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => window.watchApp());
  const app = page.frameLocator('#app');
  const frame = page.frames().find((f) => f !== page.mainFrame());
  await sleep(800);

  // ---- 操作 ----
  const center = async (sel) => { const b = await app.locator(sel).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const moveTo = async (x, y, ms = 350) => {
    const steps = Math.max(4, Math.round(ms / 16));
    const from = page.__pos || [x + 40, y + 120];
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, e = 1 - Math.pow(1 - t, 3);
      await page.mouse.move(from[0] + (x - from[0]) * e, from[1] + (y - from[1]) * e);
      await sleep(ms / steps);
    }
    page.__pos = [x, y];
  };
  const tapAt = async (x, y) => { await moveTo(x, y); await sleep(120); await page.mouse.down(); await sleep(90); await page.mouse.up(); await sleep(200); };
  const tradeAngle = async (name) => frame.evaluate((nm) => {
    const ls = [...document.querySelectorAll('#wlabels .wlabel')];
    const i = ls.findIndex((l) => l.textContent.trim() === nm);
    if (i < 0) throw new Error('業者さんが見つかりません: ' + nm);
    return -90 + (360 / ls.length) * (i + 0.5);
  }, name);
  const ops = {
    async pick(n) {
      const files = fs.readdirSync(SAMPLES).filter((f) => f.endsWith('.jpg')).sort().slice(0, n).map((f) => path.join(SAMPLES, f));
      const btn = (await app.locator('#pick').isVisible()) ? '.drop' : '[data-act=add]:visible';
      const [x, y] = await center(btn);
      await moveTo(x, y); await sleep(150);
      const [fc] = await Promise.all([page.waitForEvent('filechooser'), (async () => { await page.mouse.down(); await sleep(90); await page.mouse.up(); })()]);
      await fc.setFiles(files);
      await frame.waitForFunction(() => !document.querySelector('#card').hidden && document.querySelector('#card-img').complete);
      await sleep(500);
    },
    // 払ったあとに補足の画面が出たら「次へ」で閉じる（mode 'keep' のときは開いたままにして、次の場面で見せる）
    async next() {
      if (await app.locator('#pinpick').isVisible()) { await ops.tap('#pp-done'); await sleep(250); }
    },
    async flick(name, ms = 380, mode = '') {
      const deg = await tradeAngle(name);
      const [x, y] = await center('#card');
      await moveTo(x, y, 260); await sleep(80);
      await page.mouse.down();
      const r = (deg * Math.PI) / 180, dist = 230;
      const hold = ms > 900; // ゆっくり狙って見せる
      const n = hold ? 26 : Math.max(6, Math.round(ms / 22));
      for (let i = 1; i <= n; i++) {
        const t = i / n, e = hold ? Math.min(1, t * 1.6) * 0.62 : t;
        await page.mouse.move(x + Math.cos(r) * dist * e, y + Math.sin(r) * dist * e);
        await sleep((hold ? ms * 0.55 : ms) / n);
      }
      if (hold) {
        await sleep(ms * 0.45);
        for (let i = 1; i <= 6; i++) await page.mouse.move(x + Math.cos(r) * dist * (0.62 + 0.38 * i / 6), y + Math.sin(r) * dist * (0.62 + 0.38 * i / 6));
      }
      await page.mouse.up();
      page.__pos = [x + Math.cos(r) * dist, y + Math.sin(r) * dist];
      await sleep(320);
      if (mode !== 'keep') { await sleep(250); await ops.next(); }
    },
    async taps(n) {
      const [x, y] = await center('#card');
      await moveTo(x, y);
      for (let i = 0; i < n; i++) { await page.mouse.down(); await sleep(60); await page.mouse.up(); await sleep(90); }
      await sleep(480);
    },
    async longpress() {
      const [x, y] = await center('#card');
      await moveTo(x, y); await sleep(100);
      await page.mouse.down(); await sleep(750); await page.mouse.up();
      await sleep(400);
    },
    async tap(sel) { const [x, y] = await center(sel); await tapAt(x, y); },
    async type(sel, text) {
      const [x, y] = await center(sel); await tapAt(x, y);
      await app.locator(sel).first().pressSequentially(text, { delay: 90 });
      await app.locator(sel).first().evaluate((el) => el.dispatchEvent(new Event('change', { bubbles: true })));
      await sleep(200);
    },
    async retype(sel, text) {
      const [x, y] = await center(sel); await tapAt(x, y);
      await app.locator(sel).first().fill('');
      await app.locator(sel).first().pressSequentially(text, { delay: 80 });
      await app.locator(sel).first().evaluate((el) => el.dispatchEvent(new Event('change', { bubbles: true })));
      await sleep(200);
    },
    async color(sel, value) {
      const [x, y] = await center(sel); await tapAt(x, y);
      await app.locator(sel).first().evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, value);
      await sleep(300);
    },
    async scroll(sel, block = 'start') {
      await app.locator(sel).first().evaluate((el, b) => el.scrollIntoView({ behavior: 'smooth', block: b }), block);
      await sleep(900);
    },
    async waitfor(sel) { await app.locator(sel).first().waitFor(); await sleep(300); },
    async wait(ms) { await sleep(ms); },
    async zoom(sel, k = 1.8) {
      if (!sel) { await page.evaluate(() => window.zoom(0, 0, 1)); await sleep(700); return; }
      const b = await app.locator(sel).first().boundingBox();
      await page.evaluate(([x, y, kk]) => window.zoom(x, y, kk), [b.x + Math.min(b.width / 2, 14), b.y + 24, k]);
      await sleep(800);
    },
  };
  const run = async (list) => {
    for (const [op, ...args] of list || []) {
      try { await ops[op](...args); } catch (e) {
        await page.screenshot({ path: path.join(out, 'error.png') });
        throw new Error(`${v.file} の「${op} ${args.join(' ')}」で止まりました（${out}/error.png）: ${e.message}`);
      }
    }
  };

  // 撮る前の準備（写っていない）
  await run(v.setup);
  if (v.setup && v.setup.length) { await page.evaluate(() => window.hideFinger()); await sleep(300); }

  // ---- 撮る ----
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  let n = 0;
  cdp.on('Page.screencastFrame', async (f) => {
    const name = `f${String(n++).padStart(5, '0')}.jpg`;
    fs.writeFileSync(path.join(out, 'frames', name), Buffer.from(f.data, 'base64'));
    frames.push({ name, t: f.metadata.timestamp });
    try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); } catch { /* 終わり際 */ }
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 1080, maxHeight: 1920, everyNthFrame: 1 });
  await sleep(300);
  const t0 = Date.now() / 1000;
  const marks = [];
  const total = scenes.videos.length;
  await page.evaluate(([no, all, name]) => window.setKicker(no, all, name), [scenes.videos.indexOf(v) + 1, total, v.title]);
  for (let i = 0; i < v.steps.length; i++) {
    const s = v.steps[i];
    const start = Date.now() / 1000;
    marks.push({ i, t: start - t0 });
    if (s.card) await page.evaluate((h) => window.showCard(h), s.card);
    else await page.evaluate(() => window.showCard(''));
    if (s.head !== undefined) await page.evaluate((h) => window.setHead(h), s.head);
    await page.evaluate((t) => window.setSub(t), s.sub || '');
    await run(s.do);
    const need = (durations[`${v.file}-${i}`] || 0) + (s.card ? 0.6 : 0.35);
    const left = need - (Date.now() / 1000 - start);
    if (left > 0) await sleep(left * 1000);
  }
  const tEnd = Date.now() / 1000;
  await sleep(200);
  await cdp.send('Page.stopScreencast');
  await sleep(300);
  fs.writeFileSync(path.join(out, 'timeline.json'), JSON.stringify({ t0, tEnd, frames, marks }, null, 1));
  await ctx.close();
  console.log(`${v.file} ${v.title}: ${(tEnd - t0).toFixed(1)} 秒・${frames.length} コマ`);
}

(async () => {
  const srv = await serve();
  const browser = await chromium.launch();
  try {
    for (const v of scenes.videos) if (!ONLY.length || ONLY.includes(v.file)) await recordOne(browser, srv.address().port, v);
  } finally {
    await browser.close();
    srv.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
