(function(){
const P=[["p1", "原本レイアウト＋変更セル強調", "A3横・1枚", "現場・業者さん", "今の内装仕様書と同じ表。変更したマスに色、旧品番に赤の取り消し線、新品番を太字。①〜⑥の番号と凡例つき。", 420, 297], ["p2", "変更一覧＋更新後の仕様書", "A4横・2枚", "社内・お客様", "1枚目に件数と変更一覧（写真つき）、2枚目に取り消し線のない更新後の仕様書。", 297, 210], ["p3", "お客様ご提案書（写真つき）", "A4縦・1枚", "お客様", "廃番品と代わりの候補3点を写真で並べ、□に印を付けて選んでもらう。確認日・署名欄つき。", 210, 297], ["p4", "社内承認・発注用", "A4横・1枚", "設計・コーディ・発注", "発注品番・単価・数量欄・確認チェック・承認印欄・改訂履歴。", 297, 210], ["p5", "1枚まとめ（床のみ）", "A4横・1枚", "打合せでさっと見せる", "床欄だけの更新表に小さい写真、右に変更のまとめ。", 297, 210]];const $=id=>document.getElementById(id);const MM=96/25.4;let cur=P[0];
function fit(){const fr=$('fr'),st=$('stage');const w=(cur[5]+8)*MM,s=Math.min(1,st.clientWidth/w);
  fr.style.width=w+'px';const h=fr.contentDocument&&fr.contentDocument.documentElement?fr.contentDocument.documentElement.scrollHeight:cur[6]*MM;
  fr.style.height=h+'px';fr.style.transform='scale('+s+')';st.style.height=Math.ceil(h*s)+'px';st.style.justifyContent=s<1?'flex-start':'center'}
function show(id){cur=P.find(p=>p[0]===id);const i=P.indexOf(cur);
  document.querySelectorAll('[data-p]').forEach(b=>{const on=b.dataset.p===id;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
  $('pc').textContent='PATTERN '+(i+1);$('pt').textContent=cur[1];$('pd').textContent=cur[2]+'｜'+cur[3]+'。'+cur[4];
  $('fr').src=id+'.html'}
$('fr').addEventListener('load',()=>{fit();setTimeout(fit,600)});
window.addEventListener('resize',fit);
document.addEventListener('click',e=>{const b=e.target.closest('[data-p]');if(b)show(b.dataset.p);
  if(e.target.id==='print'){try{$('fr').contentWindow.focus();$('fr').contentWindow.print()}catch(err){const t=$('toast');t.textContent='印刷できませんでした。ブラウザの印刷（Ctrl+P）を使ってください';t.hidden=false;setTimeout(()=>t.hidden=true,3500)}}});
show(P[0][0]);
})();