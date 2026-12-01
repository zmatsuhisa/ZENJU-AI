// 使い方動画の「操作」を録画する。スマホの幅（390px）でデモ版を動かし、字幕の切り替わりの時刻を記録する。
// 使い方: node record.cjs <出力フォルダ> [動画の番号 ...]
//   出力: <出力フォルダ>/rec/<番号>.mp4 と <番号>.json（字幕の時刻）
// 画面は Chrome の画面送り（screencast）で、スマホと同じ細かさ（2倍）のまま写す
// 字幕の文言は scenes.json。ここは scenes.json の key ごとの操作だけを書く。
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const OUT = path.resolve(process.argv[2] || "out");
const ONLY = process.argv.slice(3);
const APP = "file://" + path.resolve(__dirname, "../kotei-demo.html");
const scenes = JSON.parse(fs.readFileSync(path.join(__dirname, "scenes.json"), "utf8"));

// 押したところにオレンジの輪、はらう間は点が付いてくる。説明している所はオレンジの枠で囲む
const INIT = `
addEventListener("DOMContentLoaded", () => {
  const st = document.createElement("style");
  st.textContent = \`
  .hw-ring{position:fixed;z-index:99999;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;
    background:rgba(247,137,10,.28);border:3px solid #f7890a;pointer-events:none;animation:hwr .6s ease-out forwards}
  @keyframes hwr{0%{transform:scale(.4);opacity:1}100%{transform:scale(1.5);opacity:0}}
  .hw-dot{position:fixed;z-index:99999;width:30px;height:30px;margin:-15px 0 0 -15px;border-radius:50%;
    background:rgba(247,137,10,.45);border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.25);pointer-events:none}
  .hw-hl{outline:3px solid #f7890a !important;outline-offset:3px !important;border-radius:12px;
    box-shadow:0 0 0 8px rgba(247,137,10,.18) !important;transition:outline-color .2s}\`;
  document.head.append(st);
  let dot = null;
  addEventListener("pointerdown", (e) => {
    const r = document.createElement("div"); r.className = "hw-ring";
    r.style.left = e.clientX + "px"; r.style.top = e.clientY + "px";
    document.body.append(r); setTimeout(() => r.remove(), 700);
    dot = document.createElement("div"); dot.className = "hw-dot";
    dot.style.left = e.clientX + "px"; dot.style.top = e.clientY + "px"; document.body.append(dot);
  }, true);
  addEventListener("pointermove", (e) => { if (dot) { dot.style.left = e.clientX + "px"; dot.style.top = e.clientY + "px"; } }, true);
  const up = () => { if (dot) { const x = dot; dot = null; setTimeout(() => x.remove(), 120); } };
  addEventListener("pointerup", up, true); addEventListener("pointercancel", up, true);
});`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 声（tts_voicevox.py が作る voice/<番号>_<順番>.wav）があれば、その長さ（秒）。なければ 0
function wavDur(file) {
  if (!fs.existsSync(file)) return 0;
  const b = fs.readFileSync(file);
  let byteRate = 0, data = 0;
  for (let i = 12; i + 8 <= b.length;) {
    const id = b.toString("ascii", i, i + 4), size = b.readUInt32LE(i + 4);
    if (id === "fmt ") byteRate = b.readUInt32LE(i + 16);
    if (id === "data") { data = size; break; }
    i += 8 + size + (size % 2);
  }
  return byteRate ? data / byteRate : 0;
}

async function run(video) {
  const dir = path.join(OUT, "rec");
  fs.mkdirSync(dir, { recursive: true });
  const ctx = await (await browser).newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(INIT);
  const p = await ctx.newPage();
  const fdir = path.join(dir, video.id + "_frames");
  fs.rmSync(fdir, { recursive: true, force: true }); fs.mkdirSync(fdir);
  const cdp = await ctx.newCDPSession(p), frames = [];
  cdp.on("Page.screencastFrame", (e) => {
    const file = path.join(fdir, String(frames.length).padStart(5, "0") + ".jpg");
    fs.writeFileSync(file, Buffer.from(e.data, "base64"));
    frames.push({ file, t: e.metadata.timestamp });
    cdp.send("Page.screencastFrameAck", { sessionId: e.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, maxWidth: 780, maxHeight: 1688, everyNthFrame: 1 });
  const t0 = Date.now();
  const marks = [];
  const mark = (key) => marks.push({ key, t: (Date.now() - t0) / 1000 });
  let lastHl = null;
  const hl = async (sel) => {
    await p.evaluate(({ sel }) => {
      document.querySelectorAll(".hw-hl").forEach((x) => x.classList.remove("hw-hl"));
      if (sel) { const el = document.querySelector(sel); el && el.classList.add("hw-hl"); }
    }, { sel });
    lastHl = sel;
  };
  const into = async (sel, block = "center") => {
    await p.evaluate(({ sel, block }) => document.querySelector(sel)?.scrollIntoView({ behavior: "smooth", block }), { sel, block });
    await sleep(700);
  };
  // 指をゆっくり動かしてから押す
  const tap = async (sel, wait = 0) => {
    const el = await p.waitForSelector(sel, { state: "visible" });
    const b = await el.boundingBox();
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
    await sleep(150);
    await p.mouse.down(); await sleep(90); await p.mouse.up();
    if (wait) await sleep(wait);
  };
  const drag = async (dx, dy) => {
    const b = await (await p.$("[data-card]")).boundingBox();
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await p.mouse.move(x, y, { steps: 6 }); await p.mouse.down();
    for (let i = 1; i <= 22; i++) { await p.mouse.move(x + dx * i / 22, y + dy * i / 22); await sleep(16); }
    await sleep(120); await p.mouse.up();
  };
  const go = async (hash) => { await p.goto(APP + hash); await p.evaluate(() => document.fonts.ready); await sleep(500); };
  const dlgScroll = async (sel) => {
    await p.evaluate((sel) => { const el = document.querySelector(sel); const box = el.closest(".tpl"); box.scrollTo({ top: el.offsetTop - 80, behavior: "smooth" }); }, sel);
    await sleep(800);
  };
  const drawerScroll = async (sel) => {
    await p.evaluate((sel) => { const el = document.querySelector(sel); const box = document.getElementById("list-drawer"); box.scrollTo({ top: el.offsetTop - 120, behavior: "smooth" }); }, sel);
    await sleep(900);
  };

  const steps = {
    "01": {
      open: async () => { await sleep(2300); },
      dates: async () => { await hl(".pcard .cdates"); await sleep(2400); },
      ring: async () => { await hl(".pcard .ring"); await sleep(2200); },
      menu: async () => { await hl(null); await tap("#list-menu-button", 1700); },
      kantoku: async () => { await hl("#kantoku"); await sleep(900); await p.selectOption("#kantoku", "東"); await sleep(1500); },
      sort: async () => { await hl("#sort"); await sleep(900); await p.selectOption("#sort", "handover"); await sleep(1500); },
      close: async () => { await hl(null); await tap("#list-drawer-close", 2400); },
      tap: async () => { await tap("a.pcard", 2600); },
    },
    "02": {
      head: async () => { await hl(".flowhead"); await sleep(2600); },
      jump: async () => { await hl(".phase-jump button.on"); await sleep(1300); await tap(".phase-jump button.on", 1300); await hl(null); },
      check: async () => {
        const sel = ".phase .task:not(.auto):not(.done)";
        await into(sel); await hl(sel); await sleep(700);
        await tap(sel + " input", 1600);
      },
      memo: async () => {
        await hl(null);
        await tap(".phase .task:not(.auto):not(.done) [data-note]", 500);
        await p.keyboard.type("業者に確認済み", { delay: 90 }); await sleep(300); await p.keyboard.press("Enter"); await sleep(1300);
      },
      toggle: async () => { await p.evaluate(() => scrollTo({ top: 0, behavior: "smooth" })); await sleep(600); await tap('[data-h="false"]', 1800); },
      auto: async () => { await into(".task.auto"); await hl(".task.auto"); await sleep(2600); },
      all: async () => { await hl(null); const sel = ".phase:has(.task.auto) .all-btn"; await into(sel); await hl(sel); await sleep(800); await tap(sel, 1400); await hl(null); },
      undo: async () => { await tap(".toast-btn", 2200); },
    },
    "03": {
      open: async () => { await tap("#list-menu-button", 800); await hl("#sw-open"); await sleep(700); await tap("#sw-open", 700); },
      card: async () => { await sleep(2200); },
      right: async () => { await drag(230, 20); await sleep(1300); },
      left: async () => { await drag(-230, 10); await sleep(1300); },
      up: async () => { await drag(0, -200); await sleep(600); await p.keyboard.type("鍵の場所を確認", { delay: 90 }); await sleep(300); await tap('[data-m="save"]', 1300); },
      na: async () => { await tap('[data-sw="na"]', 1700); },
      undo: async () => { await tap('[data-sw="undo"]', 1700); },
      close: async () => { await tap('[data-sw="close"]', 1900); },
    },
    "04": {
      find: async () => {
        const sel = '.task:has([data-tpl]:not([data-tpl="t034"]):not([data-tpl="t065"]))';
        await into(sel); await hl(sel); await sleep(1900);
      },
      tpl: async () => { await hl(null); await tap('[data-tpl]:not([data-tpl="t034"]):not([data-tpl="t065"])', 2300); },
      copy: async () => { await hl("[data-copy]"); await sleep(600); await tap("[data-copy]", 1500); await p.keyboard.press("Escape"); await sleep(500); },
      letter: async () => { await hl(null); await into('[data-tpl="t065"]'); await tap('[data-tpl="t065"]', 2000); },
      fields: async () => { await hl(".l-form"); await sleep(1500); await hl(null); await dlgScroll(".l-preview"); await sleep(1200); },
      type: async () => { await dlgScroll(".l-type"); await tap('[data-lt="start"]', 1100); await tap('[data-lt="frame"]', 1000); },
      print: async () => { await dlgScroll(".tpl-acts"); await hl("[data-print]"); await sleep(2400); },
    },
    "05": {
      overview: async () => { await tap('a[data-nav="all"]', 2200); },
      scroll: async () => { await p.evaluate(() => document.querySelector(".sheetwrap").scrollTo({ left: 420, behavior: "smooth" })); await sleep(2300); },
      calendar: async () => { await tap('a[data-nav="months"]', 2300); },
      next: async () => { await tap("#next-year", 600); await tap("#next-year", 1300); },
      count: async () => { await tap('a[data-nav="ki"]', 2300); },
      target: async () => { await tap("#ki-target", 300); await p.keyboard.type("12", { delay: 160 }); await p.keyboard.press("Tab"); await sleep(400); await hl(".ki-kpi:has(#ki-target)"); await sleep(1900); },
    },
    "06": {
      menu: async () => { await sleep(2200); },
      done: async () => { await tap("#list-menu-button", 700); await drawerScroll('.drawer-link[href="#/done"]'); await hl('.drawer-link[href="#/done"]'); await sleep(600); await tap('.drawer-link[href="#/done"]', 900); await hl(null); },
      cards: async () => { await tap('[data-dv="all"]', 600); await hl(".done-card"); await sleep(1900); await hl(null); },
      wkmo: async () => { await p.evaluate(() => location.hash = "#/p/S2611"); await sleep(700); await tap('[data-h="false"]', 300); await into(".wkmo-link"); await hl(".wkmo-link"); await sleep(2300); await hl(null); },
      data: async () => { await tap("#list-menu-button", 600); await tap(".data-info summary", 300); await drawerScroll(".data-info"); await sleep(1600); },
      clear: async () => { await drawerScroll("#data-clear"); await hl("#data-clear"); await sleep(2400); },
    },
  };
  const start = { "01": "#/", "02": "#/p/S2618", "03": "#/p/S2618", "04": "#/p/S2618", "05": "#/", "06": "#/" }[video.id];
  await go(start);
  for (const s of video.steps) {
    const f = steps[video.id][s.key];
    if (!f) throw new Error(`操作がありません: ${video.id} ${s.key}`);
    mark(s.key);
    const t = Date.now();
    await f();
    // 字幕が読み切れるまで待つ（1秒4文字めやす・2.5〜5.5秒）
    // 声があるときは、声が言い終わるまで待つ
    const voice = wavDur(path.join(OUT, "voice", `${video.id}_${video.steps.indexOf(s)}.wav`));
    const need = Math.max(Math.min(5.5, Math.max(2.5, s.cap.replace(/\n/g, "").length / 4)), voice ? voice + 0.35 : 0) * 1000;
    if (Date.now() - t < need) await sleep(need - (Date.now() - t));
  }
  mark("end");
  await sleep(300);
  await cdp.send("Page.stopScreencast");
  await ctx.close();
  // 画面が変わったときだけ届く絵を、時刻どおりに並べて 30 コマ/秒の動画にする（時刻は t0 からの秒）
  const list = frames.map((f, i) => {
    const t = Math.max(0, f.t - t0 / 1000), nt = i + 1 < frames.length ? frames[i + 1].t - t0 / 1000 : marks.at(-1).t + 0.3;
    return { file: f.file, t, d: Math.max(0.001, nt - t) };
  });
  if (list.length) list[0].d += list[0].t, list[0].t = 0; // 最初の絵は 0 秒から
  const txt = list.map((x) => `file '${x.file}'\nduration ${x.d.toFixed(4)}`).join("\n") + `\nfile '${list.at(-1).file}'\n`;
  fs.writeFileSync(path.join(fdir, "list.txt"), txt);
  execFileSync("ffmpeg", ["-y", "-f", "concat", "-safe", "0", "-i", path.join(fdir, "list.txt"), "-vf", "fps=30,scale=780:1688:force_original_aspect_ratio=decrease,pad=780:1688:(ow-iw)/2:0:color=f0f0f0", "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", path.join(dir, video.id + ".mp4")], { stdio: ["ignore", "ignore", "pipe"] });
  fs.rmSync(fdir, { recursive: true, force: true });
  fs.writeFileSync(path.join(dir, video.id + ".json"), JSON.stringify(marks, null, 1));
  console.log(video.id, video.title, "録画", marks.at(-1).t.toFixed(1) + "秒");
}

const browser = chromium.launch();
(async () => {
  for (const v of scenes.videos) if (!ONLY.length || ONLY.includes(v.id)) await run(v);
  await (await browser).close();
})().catch((e) => { console.error(e); process.exit(1); });
