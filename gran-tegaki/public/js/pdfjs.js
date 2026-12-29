// pdf.js は大きいので、図面を選んだときに初めて読み込む。どれも自分のサーバーから配る（図面は外へ出さない）
const at = (p) => new URL('../vendor/' + p, import.meta.url).href;
let lib = null;

export async function openPdf(bytes) {
  lib ??= await import('../vendor/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = at('pdf.worker.min.mjs');
  const doc = await lib.getDocument({ data: bytes, cMapUrl: at('cmaps/'), cMapPacked: true, standardFontDataUrl: at('standard_fonts/'), isEvalSupported: false, verbosity: 0 }).promise;
  return { lib, doc };
}
