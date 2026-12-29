// グランOS 手書き図面（gran-tegaki）のサーバー
// 画面（public/）を配るだけ。図面の読み込み・変換・保存はすべてブラウザの中で行い、図面はこのPCから出ない。
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { join, dirname, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUB = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const PORT = Number(process.env.PORT || 3987);
const HOST = process.env.HOST || '127.0.0.1';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json',
  '.bcmap': 'application/octet-stream', '.pfb': 'application/octet-stream', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8',
};

// 図面を外へ送らないための決まり：画面からの通信はこのサーバーだけに限る（字の見た目だけ Google Fonts から読む）
const CSP = ["default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self' blob:", "connect-src 'self'", "img-src 'self' blob: data:", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' data: https://fonts.gstatic.com", "form-action 'none'", "base-uri 'none'", "frame-ancestors 'self'"].join('; ');

export const server = http.createServer((req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/') path = '/index.html';
    const file = normalize(join(PUB, path));
    if (!file.startsWith(PUB + sep)) { res.writeHead(403); return res.end(); }
    const st = statSync(file, { throwIfNoEntry: false });
    if (!st || !st.isFile()) { res.writeHead(404); return res.end('見つかりません'); }
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff' });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(400); res.end();
  }
});
server.listen(PORT, HOST, () => console.log(`手書き図面: http://${HOST}:${server.address().port}/`));
