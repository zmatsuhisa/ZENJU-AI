// 読み取りを裏（Worker）で動かす。作れない・返事がない環境では、画面側で動かす
let worker = null, dead = typeof Worker === 'undefined', seq = 0; const wait = new Map(), PATIENCE = 12000;

const giveUp = () => { if (dead) return; dead = true; if (worker) worker.terminate(); worker = null; const L = [...wait.values()]; wait.clear(); for (const w of L) w.retry(); };
function open() {
  if (worker || dead) return worker;
  try {
    const w = worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), t = setTimeout(giveUp, PATIENCE); // 「準備できた」の返事が来なければ、画面側へ切り替える
    w.onmessage = ({ data }) => { clearTimeout(t); if (data.ready) return; const q = wait.get(data.id); if (!q) return; wait.delete(data.id); if (data.err) q.no(new Error(data.err)); else q.ok(data.res); };
    w.onerror = () => { clearTimeout(t); giveUp(); };
  } catch { dead = true; worker = null; }
  return worker;
}
const here = async (job) => { const m = await import('./worker.js'); await new Promise((r) => setTimeout(r, 20)); return m.run(job); };

export function analyze(job) {
  const w = open(); if (!w) return here(job);
  return new Promise((ok, no) => { const id = ++seq; wait.set(id, { ok, no, retry: () => here(job).then(ok, no) }); w.postMessage({ id, job }); });
}
