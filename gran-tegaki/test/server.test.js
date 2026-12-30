// 画面を配るだけのサーバー
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

let server, port;
before(async () => { process.env.PORT = '0'; ({ server } = await import('../server/server.js')); if (!server.listening) await new Promise((r) => server.once('listening', r)); port = server.address().port; });
after(() => server.close());
const get = (path) => new Promise((ok, no) => http.get({ port, host: '127.0.0.1', path }, (r) => { const b = []; r.on('data', (d) => b.push(d)); r.on('end', () => ok({ code: r.statusCode, h: r.headers, body: Buffer.concat(b) })); }).on('error', no));

test('画面・書体・見本・図面を読む部品を配る', async () => {
  const a = await get('/'); assert.equal(a.code, 200); assert.match(a.h['content-type'], /text\/html/); assert.match(a.body.toString(), /手書き図面/);
  for (const [p, t] of [['/js/app.js', /javascript/], ['/app.css', /css/], ['/sample/sample.json', /json/], ['/fonts/Yomogi-JIS1.woff2', /font\/woff2/], ['/vendor/pdf.min.mjs', /javascript/], ['/vendor/cmaps/UniJIS-UTF16-H.bcmap', /octet-stream/]]) { const r = await get(p); assert.equal(r.code, 200, p); assert.match(r.h['content-type'], t, p); assert.ok(r.body.length > 100, p); }
});

test('画面からの通信先を、このサーバーだけに限っている', async () => {
  const c = Object.fromEntries((await get('/')).h['content-security-policy'].split('; ').map((s) => { const [k, ...v] = s.split(' '); return [k, v.join(' ')]; })); assert.equal(c['connect-src'], "'self'"); assert.equal(c['form-action'], "'none'"); assert.equal(c['default-src'], "'self'"); assert.ok(!/unsafe-inline|https?:/.test(c['script-src']));
});

test('公開フォルダの外は見せない', async () => {
  for (const p of ['/../package.json', '/%2e%2e/package.json', '/..%2fserver/server.js', '/js/../../package.json', '/nai.html', '/js', '/%E0%A4%A']) { const r = await get(p); assert.ok([400, 403, 404].includes(r.code), `${p} ${r.code}`); assert.ok(!/"dependencies"|createServer/.test(r.body.toString()), p); }
});
