// 使い方動画を組み立てる。record.cjs の録画に、グランOSの背景・見出し・字幕・締めの画面を重ねて mp4 にする（縦 1080×1920）。
// 使い方: node build.cjs <出力フォルダ> [動画の番号 ...]
//   入力: <出力フォルダ>/rec/<番号>.mp4・<番号>.json（record.cjs が作る）と scenes.json
//   出力: <出力フォルダ>/<番号>_<見出し>.mp4
// 40秒を超えるときは、操作の部分だけを速めて40秒前後に収める（字幕もそれに合わせる）。
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const OUT = path.resolve(process.argv[2] || "out");
const ONLY = process.argv.slice(3);
const scenes = JSON.parse(fs.readFileSync(path.join(__dirname, "scenes.json"), "utf8"));
const W = 1080, H = 1920, FPS = 30;
const SCREEN = { x: 251, y: 372, w: 578, h: 1251, r: 46 }; // スマホの画面を置く場所
const MAX_CONTENT = 38, END = 2.2; // 操作の部分の上限（秒）と、締めの画面の長さ

const FONTS = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@500;700;900&family=Poppins:wght@600;700&display=swap">`;
const LOGO = (size, color = "#F6AB00") => `<svg width="${size}" height="${size}" viewBox="0 0 192 192"><g fill="${color}"><rect width="192" height="44" rx="6"/><rect width="44" height="192" rx="6"/><rect x="70" y="74" width="122" height="44" rx="6"/><rect x="70" y="148" width="122" height="44" rx="6"/><rect x="70" y="74" width="46" height="118"/></g></svg>`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

async function png(page, html, file, w = W, h = H) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8">${FONTS}<style>
    *{box-sizing:border-box;margin:0}html,body{width:${w}px;height:${h}px;background:transparent;overflow:hidden}
    body{font-family:"Zen Kaku Gothic New",sans-serif;color:#272727}</style></head><body>${html}</body></html>`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => { window.__draw && window.__draw(); delete window.__draw; });
  await page.screenshot({ path: file, omitBackground: true });
}

// 背景（左上からオレンジのグロー）・画面の穴・見出し・左下の小さなロゴ。画面の穴の部分だけ透明にする
function frameHTML(video, n, total, voiced) {
  return `<canvas id="c" width="${W}" height="${H}" style="position:absolute;inset:0"></canvas>
  <div style="position:absolute;left:0;right:0;top:118px;text-align:center">
    <div style="font-family:Poppins,'Zen Kaku Gothic New';font-weight:700;font-size:34px;letter-spacing:.12em;
      background:linear-gradient(135deg,#f7890a,#f9c13c);-webkit-background-clip:text;color:transparent">使い方 ${n}／${total}</div>
    <div style="margin-top:14px;font-size:84px;font-weight:900;letter-spacing:.04em;line-height:1.2">${esc(video.title)}</div>
  </div>
  <div style="position:absolute;left:44px;bottom:36px;display:flex;align-items:center;gap:12px;color:#8a8a8a;font-size:24px;font-weight:700;letter-spacing:.08em">
    ${LOGO(34)}<span>工程フローチャート</span></div>
  ${voiced ? `<div style="position:absolute;right:44px;bottom:40px;color:#9a9a9a;font-size:22px;font-weight:700;letter-spacing:.04em">VOICEVOX:玄野武宏</div>` : ""}
  <script>window.__draw=()=>{const c=document.getElementById("c").getContext("2d");
    c.fillStyle="#f0f0f0";c.fillRect(0,0,${W},${H});
    const g=c.createRadialGradient(150,-120,0,150,-120,1100);g.addColorStop(0,"rgba(247,137,10,.42)");g.addColorStop(.45,"rgba(249,193,60,.18)");g.addColorStop(1,"rgba(240,240,240,0)");
    c.fillStyle=g;c.fillRect(0,0,${W},${H});
    const s=${JSON.stringify(SCREEN)},b=12,rr=(x,y,w,h,r)=>{c.beginPath();c.roundRect(x,y,w,h,r)};
    c.save();c.shadowColor="rgba(0,0,0,.22)";c.shadowBlur=60;c.shadowOffsetY=18;c.fillStyle="#fff";rr(s.x-b,s.y-b,s.w+2*b,s.h+2*b,s.r+b);c.fill();c.restore();
    c.fillStyle="#fff";rr(s.x-b,s.y-b,s.w+2*b,s.h+2*b,s.r+b);c.fill();
    c.globalCompositeOperation="destination-out";rr(s.x,s.y,s.w,s.h,s.r);c.fill();};</script>`;
}
// 字幕：箱なし・灰色の文字・2行まで
function capHTML(text) {
  return `<div style="position:absolute;left:60px;right:60px;top:${SCREEN.y + SCREEN.h + 30}px;text-align:center;
    font-size:54px;font-weight:700;line-height:1.42;color:#4a4a4a;letter-spacing:.02em">${esc(text).replace(/\n/g, "<br>")}</div>`;
}
// 締め：墨色の画面にロゴとタイトル、次の番号
function endHTML(n, total, next) {
  return `<div style="position:absolute;inset:0;background:#272727;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:34px;color:#fff">
    ${LOGO(150)}
    <div style="font-size:58px;font-weight:900;letter-spacing:.08em">工程フローチャート</div>
    <div style="font-size:38px;font-weight:700;color:#cfcfcf">${next ? `次は <span style="font-family:Poppins;background:linear-gradient(135deg,#f7890a,#f9c13c);-webkit-background-clip:text;color:transparent">${n + 1}</span>．${esc(next)}` : "使い方は、三本線の「？」からいつでも見られます"}</div>
  </div>`;
}

async function build(page, video, i) {
  const n = i + 1, total = scenes.videos.length, work = path.join(OUT, "work", video.id);
  fs.mkdirSync(work, { recursive: true });
  const marks = JSON.parse(fs.readFileSync(path.join(OUT, "rec", video.id + ".json"), "utf8"));
  const S = Math.max(0, marks[0].t - 0.15), E = marks.at(-1).t;
  const F = Math.max(1, (E - S) / MAX_CONTENT), content = (E - S) / F, T = content + END;

  // 声（tts_voicevox.py が作る voice/<番号>_<順番>.wav）が全部そろっていれば、字幕の出だしに合わせて重ねる
  const voices = video.steps.map((s, k) => path.join(OUT, "voice", `${video.id}_${k}.wav`)), voiced = voices.every((f) => fs.existsSync(f));
  await png(page, frameHTML(video, n, total, voiced), path.join(work, "frame.png"));
  const caps = video.steps.map((s, k) => {
    const m = marks.find((x) => x.key === s.key), nx = marks[marks.indexOf(m) + 1];
    return { file: path.join(work, `cap${k}.png`), text: s.cap, st: (m.t - S) / F, d: (nx.t - m.t) / F };
  });
  for (const c of caps) await png(page, capHTML(c.text), c.file);
  const next = scenes.videos[i + 1];
  await png(page, endHTML(n, total, next && next.title), path.join(work, "end.png"));

  const args = ["-y", "-i", path.join(OUT, "rec", video.id + ".mp4"), "-loop", "1", "-framerate", String(FPS), "-t", T.toFixed(2), "-i", path.join(work, "frame.png")];
  caps.forEach((c) => args.push("-loop", "1", "-framerate", String(FPS), "-t", c.d.toFixed(2), "-i", c.file));
  args.push("-loop", "1", "-framerate", String(FPS), "-t", END.toFixed(2), "-i", path.join(work, "end.png"));
  const f = [];
  f.push(`color=c=0xf0f0f0:s=${W}x${H}:r=${FPS}:d=${T.toFixed(2)}[base]`);
  f.push(`[0:v]trim=start=${S.toFixed(3)}:end=${E.toFixed(3)},setpts=(PTS-STARTPTS)/${F.toFixed(4)},fps=${FPS},scale=${SCREEN.w}:${SCREEN.h}:flags=lanczos[v]`);
  f.push(`[base][v]overlay=${SCREEN.x}:${SCREEN.y}:eof_action=repeat[a0]`);
  f.push(`[a0][1:v]overlay=0:0[a1]`);
  let last = "a1";
  caps.forEach((c, k) => {
    const idx = 2 + k, fo = Math.max(0, c.d - 0.22).toFixed(2);
    f.push(`[${idx}:v]format=rgba,fade=t=in:st=0:d=0.22:alpha=1,fade=t=out:st=${fo}:d=0.22:alpha=1,setpts=PTS-STARTPTS+${c.st.toFixed(3)}/TB[c${k}]`);
    f.push(`[${last}][c${k}]overlay=0:0:eof_action=pass[b${k}]`);
    last = `b${k}`;
  });
  const ei = 2 + caps.length;
  f.push(`[${ei}:v]format=rgba,fade=t=in:st=0:d=0.4:alpha=1,setpts=PTS-STARTPTS+${content.toFixed(3)}/TB[end]`);
  f.push(`[${last}][end]overlay=0:0:eof_action=pass,format=yuv420p[out]`);
  const file = path.join(OUT, `${video.id}_${video.title}.mp4`);
  const audio = [];
  if (voiced) {
    const a0 = ei + 1;
    voices.forEach((v, k) => { args.push("-i", v); const ms = Math.round(caps[k].st * 1000); f.push(`[${a0 + k}:a]aresample=48000,adelay=${ms}|${ms}[v${k}]`); });
    f.push(`${voices.map((_, k) => `[v${k}]`).join("")}amix=inputs=${voices.length}:normalize=0:dropout_transition=0,apad,atrim=0:${T.toFixed(2)}[aout]`);
    audio.push("-map", "[aout]", "-c:a", "aac", "-b:a", "128k");
  }
  args.push("-filter_complex", f.join(";"), "-map", "[out]", ...audio, "-t", T.toFixed(2), "-r", String(FPS), "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-movflags", "+faststart", file);
  execFileSync("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });
  console.log(`${video.id} ${video.title}  ${T.toFixed(1)}秒（操作 ${content.toFixed(1)}秒・速さ ${F.toFixed(2)}倍）  ${(fs.statSync(file).size / 1048576).toFixed(1)}MB`);
}

(async () => {
  const b = await chromium.launch(), page = await b.newPage();
  for (const [i, v] of scenes.videos.entries()) if (!ONLY.length || ONLY.includes(v.id)) await build(page, v, i);
  await b.close();
})().catch((e) => { console.error(e.stderr ? e.stderr.toString().slice(-2000) : e); process.exit(1); });
