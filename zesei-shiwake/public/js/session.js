// 取り込んだ写真・図面・仕分けを、この端末のブラウザの中（IndexedDB）に残す。
// LINE などへ共有して戻ったときにアプリが読み込み直されても、続きから開けるようにするため。
// どこへも送らない。「写真を全部消して最初から」で消える。
const IDB_NAME = 'zesei-shiwake', IDB_VER = 1;

function idbOpen() {
  return new Promise((ok, ng) => {
    let req;
    try { req = indexedDB.open(IDB_NAME, IDB_VER); } catch (e) { ng(e); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs');
    };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => ng(req.error);
  });
}

let idbP = null;
const idb = () => (idbP = idbP || idbOpen().catch(() => null));

async function idbRun(store, mode, fn) {
  const d = await idb();
  if (!d) return null;
  return new Promise((ok) => {
    try {
      const tx = d.transaction(store, mode);
      const r = fn(tx.objectStore(store));
      tx.oncomplete = () => ok(r && 'result' in r ? r.result : null);
      tx.onerror = tx.onabort = () => ok(null);
    } catch { ok(null); }
  });
}

// iPhone のブラウザでは、残した Blob をそのまま取り出すと絵が開けないことがあるため、中身のバイト列で残す
export async function putBlob(key, blob) {
  let v;
  try { v = { type: blob.type || 'image/jpeg', buf: await blob.arrayBuffer() }; } catch { return null; }
  return idbRun('blobs', 'readwrite', (s) => s.put(v, key));
}
export async function getBlob(key) {
  const v = await idbRun('blobs', 'readonly', (s) => s.get(key));
  if (!v) return null;
  try {
    if (v.buf) return new Blob([v.buf], { type: v.type || 'image/jpeg' });
    if (v instanceof Blob) return new Blob([await v.arrayBuffer()], { type: v.type || 'image/jpeg' }); // 前の形で残したもの
  } catch { /* 読めないものは無かったことにする */ }
  return null;
}
export const delBlob = (key) => idbRun('blobs', 'readwrite', (s) => s.delete(key));
export const putMeta = (meta) => idbRun('kv', 'readwrite', (s) => s.put(meta, 'meta'));
export const getMeta = () => idbRun('kv', 'readonly', (s) => s.get('meta'));
export async function clearAll() {
  await idbRun('blobs', 'readwrite', (s) => s.clear());
  await idbRun('kv', 'readwrite', (s) => s.clear());
}
