# Goodnotes の操作感 ― 開発者目線の分析

## 調べ方と限界

- 実機の Goodnotes は触っていない。材料は次の4つ。公式ヘルプ（support.goodnotes.com）、公式ブログ、技術記事（swift.org、web.dev）、利用者の声（Goodnotes の要望掲示板、Reddit など）。
- support.goodnotes.com は本文を直接開けないページが多かった（403）。多くは検索結果の要約で確かめている。
- 利用者の声は、Goodnotes 5 のころのものも混じっている。今の版でも同じ挙動かは分からない。
- 内部の作りについては、技術記事に書かれていることだけを事実として扱い、それ以外は「推定」と書いた。
- 数値は出典のあるものだけを載せた。待ち時間・距離・係数などの判定のしきい値は、出典がないので数値を書かず「実機で調整」とした。
- 「未確認」は、出典を探したが確かめられなかったことを指す。

---

## 1. 書き味（ペン・筆圧・手ぶれ補正・遅延・蛍光ペン・拡大率）

### 挙動
- **ペンは3種類。** ボールペンは筆圧で太さが変わらない。万年筆は筆圧が効く。筆ペンは筆圧がいちばん強く効く。ペンごとに「筆圧の感度」があり、最小にしても効きは0にならない。「先端の鋭さ（Tip Sharpness）」の初期値は50%。対応する Apple 端末では「先端の平たさ（Tip Flatness）」も設定できる。
- **万年筆の Dynamic Ink。** Apple Pencil Pro と iPadOS 17.5 以降で、ペンの回転（barrel roll）によって太さが変わる。「ペンの回転に反応」の設定で入/切できる。
- **ストロークの安定化（手ぶれ補正）。** ペンと蛍光ペンにある（公式ヘルプで確認）。調整できる範囲が「0〜100%」というのは第三者の動画の要約にしかなく、未確認。強くかけると「n が h に見える」「( が < になる」といった副作用が報告されている。
- **遅延。** 公式は、手書きの描画を 60fps より上に保つことを目標にしている（swift.org）。遅延を何ミリ秒と公開した資料はない。Android・Windows・Web 版では「iPad より遅い」「速く書くと線が遅れる」という声が多い。予測描画を使っているかは公開されていない。
- **蛍光ペンの重なり。** 1本の線の中では重ねても濃くならず、別の線どうしの重なりは濃くなる。これは利用者の報告で、公式の仕様の説明はない。「直線で描く」設定は公式にある。
- **拡大率と線の太さ。** 線の太さはページ上の大きさで決まり、拡大すると画面上でも太く見える。これは利用者の要望の内容から読み取ったもので、公式の説明はない。

### なぜ気持ちよいか
- ボールペンを「筆圧なし」に固定しているので、いつも同じ線が出る。図面に指示を書くならこれが標準に向いている。
- 補正の強さを利用者に選ばせている。補正を強くすると線は滑らかになるが、ペン先から遅れて角が丸まる。ちょうどよい強さが人によって違うので、選べることが効いている。
- ペン先と線の端の間に隙間が見えないことが、紙らしさの中心になっている。
- 太さをページ上の大きさで持つので、拡大して細かく書いても、元の倍率に戻したときや書き出したときの見え方が予想しやすい。

### ブラウザでの作り方
- **入力の取り方**
  - Pointer Events を使う。筆圧（`e.pressure`）は `pointerType==='pen'` のときだけ使う。マウスは仕様上、押している間は 0.5、離すと 0 になる。
  - Apple Pencil（USB-C）には筆圧がない。`pointerType==='pen'` かどうかではなく、pressure の値が実際に変化するかで筆圧の有無を判断する。
- **線の形は perfect-freehand（MIT）で作る。**
  - `getStroke(points,{size, thinning, smoothing, streamline, simulatePressure, easing})` を使う。
  - **`simulatePressure` は初期値が true。** そのままだと、点に入れた本物の筆圧は使われない。ペンで書くときは `simulatePressure:false` を必ずコードで指定し、`[x,y,pressure]` を渡す。
  - 筆圧のない入力では、pressure を 0.5 にそろえるか `thinning:0` にする。速度から太さを作る simulatePressure は「速く書くと細くなる」ので、図面の指示ではかえって読みにくい。
  - ボールペン相当は `thinning:0`。万年筆・筆ペン相当は thinning を上げる（ライブラリの初期値は thinning・smoothing・streamline がどれも 0.5）。thinning は負の値も取れる。
  - 筆圧の効き方の曲線は `easing`（例 `t=>Math.pow(t,γ)`）で作る。
- **手ぶれ補正**
  - perfect-freehand の `streamline`（点を追いかける率）と `smoothing`（輪郭の滑らかさ）を分けて調整する。
  - 自分で作るなら 1 Euro Filter が手書きに向く。作者の資料にある始めの値は mincutoff=1.0、beta=0.007。
  - 元の点の並びは必ず保存しておく。補正後の点だけを残すと、後から補正の強さを変えられない。
- **遅延を小さくする**
  1. pointermove で `getCoalescedEvents()` を使い、間の点をすべて取る。
  2. `getPredictedEvents()` で取った予測点は、その回だけ「仮の線」として描き、確定する線には入れない。
     - どちらも Safari・iOS Safari では 18.2 から使える。あるかどうかを確かめてから使う。
     - 古い iPadOS でも pointermove だけで 240Hz 近い入力が届いた、という報告が1件ある（Apple 開発者フォーラム、未確認）。
  3. 描くのは requestAnimationFrame で1コマに1回まとめる。pointermove の中では点を配列に足すだけにする。
  4. キャンバスを分ける。下の層は PDF と確定した線、上の層は今書いている1本だけにする。
  5. `getContext('2d',{desynchronized:true})` は Chrome 系で効く。Safari も2Dなら15以降でこの指定を受け付ける（caniuse）が、遅延が実際に減るかは端末しだい。`getContextAttributes()` で確かめる。WebGL の desynchronized は Safari 非対応。
- **ペンの傾き・回転**
  - `tiltX/tiltY`（-90〜90度）と `altitudeAngle/azimuthAngle` が使える。片方しか来なくても、Pointer Events Level 3 の決まりでブラウザがもう片方を計算して埋める。
  - `twist` は Pointer Events Level 2 の項目。Safari で Pencil Pro の回転を twist として取る件は WebKit Bug 296943 として要望されているが、状態は NEW のまま。iPadOS 26.4.1 でも twist は常に 0 だった、という報告がある。**Dynamic Ink は Web では作らない。**
- **蛍光ペン**
  - 書いている途中の線は、上の層に不透明で描く。その層全体に透明度をかけて見せる。ペンを離したら、確定の層に globalAlpha で重ねる。こうすると Goodnotes と同じく、1本の中は均一で、線どうしの重なりは濃くなる。
  - 重なっても濃くしたくないなら、蛍光ペン専用の層に不透明で描き、層ごと透明度をかける。
  - 下の文字を隠さないためには `globalCompositeOperation='multiply'` を使う。書いている途中と確定後で合成の仕方をそろえないと、ペンを離した瞬間に色が変わって見える。
- **座標と太さ**
  - 点と太さは PDF のページ座標（pt）で持つ。`viewport.convertToPdfPoint()` と `convertToViewportPoint()` で変換する。
  - PDF の座標は y が上向き、canvas は y が下向き。描くときは `viewport.transform` と拡大率を組み合わせる。ページ座標のまま setTransform だけで描くと、上下が逆になる。
  - 消しゴムの大きさや吸い付く距離は、画面の px で判定する。

### 落とし穴
- 筆圧の値の分布は、機種や OS によって違う。効き方の曲線は実機で合わせる。
- 線を極端に細くできると、PDF に書き出したときに見えなくなる。線の太さに下限を設ける。
- 点ごとに半透明の円を重ねて描くと、蛍光ペンの線の中に粒が出る。
- PDF に乗算（multiply）で書き出すには、ExtGState の `/BM /Multiply` が要る。pdf-lib では `blendMode`（BlendMode.Multiply）で指定する。
- 予測点を確定する線に混ぜると、ペンを離したときに線の先が跳ねる。
- iOS 18.2 の初期の版で、getCoalescedEvents で取った間の点の pointerId や target がずれる不具合が報告されている。Flutter の engine で回避策が入っている。
- pdf.js の viewport はページの回転と CropBox（表示範囲）を含む。座標の変換は自分で書かず、viewport の関数を使う。

出典:
https://support.goodnotes.com/hc/en-us/articles/7353756785679-Write-and-customize-ink-with-the-Pen-tool
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/48881246--fountain-pen-improvements
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/suggestions/37310449-ink-in-version-5-is-too-sensitive
https://www.goodnotes.com/blog/apple-pencil-pro-features
https://goodnotes.com/press/new-features-apple-pencil-pro-palette-dynamic-ink
https://www.macrumors.com/2024/05/15/goodnotes-apple-pencil-pro-support/
https://bugs.webkit.org/show_bug.cgi?id=296943
https://recapio.com/digest/new-goodnotes-6-features-in-2025-by-janice-good-mondays-paper
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/50980006-hand-writing-feel-weird
https://feedback.goodnotes.com/forums/950440-customer-suggestions-for-goodnotes-android-windo/suggestions/50714525-add-smoother-pen-latency-offline-notebooks-and-b
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/suggestions/18526903-when-highlighter-overlaps-don-t-darken-the-overla
https://support.goodnotes.com/hc/en-us/articles/7353718215823-Using-the-Highlighter-tool
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/41548549-pen-thickness-automatically-changing-with-zoom-in
https://swift.org/blog/bringing-goodnotes-to-web-with-swift/
https://github.com/steveruizok/perfect-freehand
https://gery.casiez.net/1euro/
https://caniuse.com/mdn-api_pointerevent_getcoalescedevents
https://caniuse.com/mdn-api_pointerevent_getpredictedevents
https://caniuse.com/wf-canvas-2d-desynchronized
https://developer.apple.com/forums/thread/689375
https://dart.googlesource.com/external/github.com/flutter/engine/+/23447c4674b0837ada66d29099147e05a695cec4
https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/pressure
https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/altitudeAngle
https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib-PageViewport.html

---

## 2. 入力の見分け（ペン／指／手のひら／ホバー／機種の違い）

### 挙動
- **ペンと指の自動判別。** ペンで書き始めると、ペンは描画、指は選択や画面操作に回る。出典は Windows 版についてのスタッフの回答と利用者の声で、公式ヘルプでは確かめられなかった。ペンを机に置くと指で書く状態に戻る、という話は推測にとどまる。
- **手のひらを無視する設定（パームリジェクション）。** 場所は「…」→「スタイラスとパームリジェクション」。「書く姿勢」と「感度」を選ぶ。感度の「低（推奨）」は手全体のような大きい接触だけをはじく。調整が要るのは、Bluetooth のない静電容量式スタイラスや指で書くときだけ。Apple Pencil と Logitech Crayon は調整不要。「高はペン先以外をすべてはじく」という言い方は未確認。
- **手のひらがジェスチャーとして拾われる。** 「手のひらで投げ縄になる」「置いただけで取り消しが起きる」という不満がある。「手のひらのジェスチャーを切りたい」という要望（[Palm Gestures] Disable Palm Gestures）はあるが、票の数は未確認。
- **ホバー。** ペン先を浮かせると、ペン・蛍光ペン・図形ツールの線がプレビューされる。対応は、Apple Pencil Pro と対応 iPad、または Apple Pencil（第2世代）と iPad Pro 11インチ（第4世代）・12.9インチ（第6世代）。Apple Pencil（USB-C）も M2 以降の iPad Pro などでホバーできる、というレビュー記事の情報がある。Goodnotes の記載と照らし合わせる必要がある。「ホバーを有効にすると文字の線が伸びてつながる」という不具合の報告もある。
- **Apple Pencil のダブルタップ。** iPad の設定に従って道具を切り替える。うっかり消しゴムになるという問い合わせが多く、公式は OS 側でオフにするよう案内している。ダブルタップがあるのは第2世代と Pro だけで、第1世代と USB-C 版にはない。
- **Apple Pencil Pro のスクイーズ（握る操作）。** ペン先の位置にパレットが出る。Pencil Pro が使えるのは iPad Pro（M4）や iPad Air（M2）以降などに限られる。
- **Android と Windows。** S Pen で一度紙面をタップしないと指でも書けてしまう、という声がある。Windows の「3本指・4本指のタッチジェスチャー」と Goodnotes のやり直しのジェスチャーがぶつかる（公式）。
- **iPadOS の「Apple Pencil でのみ描画」。** PencilKit（PKCanvasView の drawingPolicy）が従う設定で、入力を独自に処理するアプリには自動では効かない。

### なぜ気持ちよいか
- 設定を開かなくても、ペンを持った瞬間から「ペンは書く、指は動かす」に切り替わる。
- 手首を画面に置いたまま、紙と同じ姿勢で書ける。
- ホバーで書き始めの位置と太さが事前に見えるので、狙った場所に1回で書ける。

### ブラウザでの作り方
- **入力の振り分け**
  - 書く面に `touch-action:none` を付ける。pointerdown の `pointerType` で振り分ける。`'pen'` は書く、`'touch'` は自前のパン・ピンチに回す。
  - pointerdown で `setPointerCapture(e.pointerId)` を呼び、線が途中で切れないようにする。
- **ペンと指の切替**
  - ペンが一度でも来たら、指では書かないようにする。
  - あわせて「ペンだけで書く／指でも書く／自動」の切替を、ツールバーから1タップで変えられるようにし、今の状態をいつも見せる。
  - ペンを見た記録を localStorage に残して次回に引き継ぐのは、この調査の提案で Goodnotes の挙動ではない。同じ端末を指だけの人が使うと書けなくなるので、引き継ぐなら状態の表示を必ず付ける。
  - Web からは OS の「Apple Pencil でのみ描画」の設定を読めないので、アプリ内の切替が必須になる。
- **ペンを使っている間の指**
  - ペンが画面に触れている間は、指の入力をすべて捨てる。
  - ペンの直前に始まった指の操作は仮のものとして扱い、ペンが来たら取り消す。
- **手のひらの見分け**
  - 接触の大きさ（`PointerEvent.width/height`）で手のひらを見分ける方法がある。ただし、端末が接触の大きさを報告できないと、仕様上の既定値1になる。
  - iOS Safari では値が信用できないことがあるので、実機で測ってから使う。ペンが直前にあったかどうかで判定するほうが確実。
  - Safari の Touch.radiusX/radiusY が今の版で正しく出るかは未確認。
- **ホバー**
  - Safari 16.1 以降では、ホバー中にも `pointerType==='pen'` かつ `buttons===0` の pointermove が届く。
  - 別の軽い層に、道具の太さと色の輪だけを描く。線は必ず pointerdown から始め、ホバー中の点を線に入れない。
  - ホバー中の pointermove には tilt や回転の値が入らない（WebKit Bug 296943 のコメント）。
- **消しゴム側の端・ペンのボタン**
  - 消しゴム側の端は `e.button===5`、`e.buttons & 32` で分かる。Apple Pencil には消しゴム側の端がないので、Windows・Android のペンだけで使える。
  - ペンのボタンは `e.buttons & 2`。
  - Apple Pencil のダブルタップとスクイーズは Web では受け取れない。画面に大きめの「ペン／消しゴム」切替を置いて代わりにする。
- **iPad Safari の標準動作を止める**
  - 長押しの文字選択と拡大鏡は `-webkit-user-select:none`、`-webkit-touch-callout:none` で止める。
  - ペンの長押しで出る右クリックメニューは、contextmenu の `preventDefault` で止める。
  - iOS 10 以降は viewport の `user-scalable=no` が無視される。ページ全体の拡大は `touch-action:none` と `gesturestart`（Safari 独自のイベント）の preventDefault で止める。
- **pointercancel**
  - pointercancel を受けたら、書いていた線をどう扱うか決めておく。
  - Android 13 以降の MotionEvent.FLAG_CANCELED（手のひらとして取り消された入力）は、取り消すよう案内されている。ただ、これが Chrome で pointercancel として Web に届くかは未確認。

### 落とし穴
- 自動判別しかないと、ペンを置いた途端に指で線が入る、最初の1画の前に指でスクロールすると線が入る、という事故が起きる。固定できる切替を必ず付ける。
- iPadOS のスクリブル（Apple Pencil の手書き入力）が入力欄の近くでペンの入力を横取りし、pointer events が欠けることがある。描く面の上や近くに input 要素を置かない。
- Safari の「60fps近くを優先」の設定や低電力モードで、入力や描画の回数が減るという報告がある（未確認）。
- iPadOS 26.6 で、書いた後にホバーが止まるという報告がある。

出典:
https://feedback.goodnotes.com/forums/950440-improve-goodnotes-for-android-windows-web/suggestions/46203352-add-the-ability-to-toggle-stylus-only-writing
https://feedback.goodnotes.com/forums/950440-how-can-we-improve-goodnotes-beta/suggestions/46376674-stylus-mode-android
https://support.goodnotes.com/hc/en-us/articles/7353727026959
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/suggestions/45280564-disable-touch-completely
https://support.goodnotes.com/hc/en-us/articles/9756420431759
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/suggestions/48635468-fix-handwriting-with-hover-enabled
https://9to5mac.com/2024/05/16/goodnotes-ipad-apple-pencil-pro/
https://developer.apple.com/news/?id=23ksaoks
https://developer.apple.com/documentation/applepencil/handling-double-taps-from-apple-pencil.md
https://developer.android.com/develop/adaptive-apps/cookbook/stylus-palm-rejection
https://discussions.apple.com/thread/250697254
https://developer.apple.com/forums/thread/662874
https://bugs.webkit.org/show_bug.cgi?id=296943
https://w3c.github.io/pointerevents/
https://developer.mozilla.org/en-US/docs/Web/CSS/touch-action
https://webkit.org/blog/16301/webkit-features-in-safari-18-2/

---

## 3. 道具と取り消し（ツールバー・色と太さ・消しゴム・ジェスチャー・キーボード）

### 挙動
- **ツールバー**
  - 「ツールバーのカスタマイズ」で、隠す・戻す・長押しドラッグで並べ替える、ができる。
  - 投げ縄は先頭に固定で、動かせず隠せない。
  - 配置はすべてのノートで共通。いくつも保存して切り替える機能はない。
  - Reset to Default（初期状態に戻す）がある。
  - Apple Pencil のクイックツールバーは変えられない。テキスト書類ではカスタマイズできない。
  - ズームウィンドウ・定規などを本体のツールバーに追加できるようになった版は、資料によって 7.0.12 と 7.0.14 で食い違い、未確認。取り消しボタンの左右の切り替えも未確認。
- **色**
  - 道具ごとに別のプリセットを持つ。最初は3色で、最大12枠。
  - 1回タップで選び、選んだ色をもう一度タップすると編集が開く。
  - 「+」で色を足し、長押しドラッグで並べ替え、「編集」から枠を削除する。
- **太さ**
  - 太さの枠ごとに、スライダーで太さを決める。
  - ペンをもう一度タップすると、ペンの種類・先端の鋭さ・筆圧の感度・ストロークの安定化・描いて止める（Draw and Hold）の設定が開く。
- **消しゴム**
  - 3種類ある。Precision（円の中だけ消す）、Standard（つながった線の小さな区間を消す）、Stroke（線を1本まるごと消す）。
  - 消せるのはペン・鉛筆・蛍光ペン・テープの線だけ。PDF の中身や画像は消えない。
  - 「Erase Filter」で消す対象の種類を絞れる。
  - Auto-Deselect をオンにすると、ペン先を離した時点で直前の道具に戻る。
  - 消しゴムの大きさは3段階しかない、という声がある。
- **取り消し・やり直しのジェスチャー**
  - ページのどこでも、2本指のダブルタップで取り消し、3本指のダブルタップでやり直し（iPad・Android・Windows のタッチ端末）。
  - 「アプリ内でオフにできない」「手のひらを先に置いておく」という案内は未確認。
  - Goodnotes は要望掲示板で、1回タップも試したが手のひらの見分けとぶつかって誤動作が多かったのでダブルタップにした、と説明している。
  - 「1回のタップで取り消したい」「ジェスチャーを切りたい」「長押しで続けて取り消したい」という要望は多い。票の数は未確認。
- **キーボード**
  - P＝ペン、E＝消しゴム、V＝投げ縄、H＝蛍光ペン、⌘/Ctrl+9＝画面に合わせる。iPad は外付けキーボードが必要。文字の入力欄を編集している間は道具のキーが効かない。
  - ほかの1文字キーとページ移動のキーは未確認。Ctrl+1〜9 がタブの切替に使われているので、Ctrl+9 とぶつかる可能性がある（未確認）。
- **S Pen。** ボタンを押している間だけ消しゴムになる。条件は Galaxy Store 版の最新と Samsung Internet 23 以上。Android 版がブラウザの仕組みの上で動いていることの裏付けにもなる。

### なぜ気持ちよいか
- 道具・色・太さの切り替えと取り消しは1タップか、手を動かさない操作で済む。色の編集や消す対象の絞り込みは「2回目のタップの先」に置いている。よく使うものほど手間を少なくする割り振りがはっきりしている。
- 選ぶのと編集するのを同じボタンにまとめているので、設定画面を行き来しなくてよい。
- 線ごと消す消しゴムは、線を一度かするだけで消せる。PDF の中身が消しゴムで消えないので、強くこすっても安心できる。
- ジェスチャーを1回タップではなくダブルタップにしているのは、誤動作を減らすため。その代わり、何度も取り消すと手が疲れる。この食い違いがそのまま不満になっている。

### ブラウザでの作り方
- **ツールバー**
  - DOM のボタンで作り、描く面の canvas の外に置く。並び順と色のプリセットは localStorage に保存する（端末の外へは出さない）。
  - ボタンの大きさは 44×44pt 以上（Apple HIG の最小タップ領域）。
  - ツールバーには `touch-action:manipulation` と `-webkit-user-select:none` を付ける。
  - 並べ替えは Pointer Events で自作する。iPadOS 15 以降の Safari はタッチでの HTML5 ドラッグ＆ドロップにある程度対応するが、長押しの時間を自分で決められない。
- **スポイト。** EyeDropper API は Chromium だけ。Safari では pdf.js と書き込みの canvas を `getImageData` で読んで色を取る。
- **取り消し**
  - 操作をコマンド（`{do, undo}`）として積む。ジェスチャー・ボタン・キーボードは同じ処理を呼ぶ。
  - 消しゴムで線を分ける操作は、「元の線を1本消して新しい線を n 本足す」という1つのコマンドにまとめる。
- **消しゴム**
  - 当たり判定は「点と線分の距離 ≤ 半径 + 線の太さの半分」。各線の外接矩形で先に候補を絞る。線が多ければ rbush（MIT）の R-tree を使う。
  - 消す対象の絞り込みが効いているときは、消しゴムのアイコンに印を付ける。
  - 自動で戻る設定では、戻す先を「最後に使った書く道具」に限る（利用者の要望）。
- **2本指・3本指のダブルタップ**
  - 「指の本数・同時に触れたか・ほとんど動いていないか・タップの間隔」で判定する。数値は実機で調整する。
  - ペンを使っている最中や直後は判定しない。
  - 取り消したら、小さな「1つ戻しました」の表示と「やり直す」ボタンを短く出す。
  - 設定でジェスチャーを切れるようにする。
- **キーボード**
  - 文字を入力中（activeElement が input など）や IME の変換中（`e.isComposing`、keyCode 229）は無視する。
  - 日本語入力がオンだと `e.key` が `'Process'` になる。1文字のショートカットは `e.code`（KeyP など）で受ける。
  - 取り消しは ⌘/Ctrl+Z、やり直しは Shift 付きと Ctrl+Y。⌘/Ctrl の +・−・0 は preventDefault する。Safari では実機で確かめる。

### 落とし穴
- 自由にカスタマイズできるほど、「うっかり隠して戻せない」が増える。初期状態に戻すボタンを必ず付ける。
- iPadOS 13 以降には OS の3本指ジェスチャーがある（3本指のダブルタップ＝取り消し、3本指のピンチ＝コピー・ペーストなど）。Goodnotes の「3本指ダブルタップ＝やり直し」と同じ形が、OS では「取り消し」に当たる。文字の入力欄にフォーカスがあると OS 側の取り消しが動くおそれがあるので、フォーカスを外したうえで実機で確かめる。
- Windows の Chrome や Edge でも、OS の3本指ジェスチャーがブラウザに届かない。
- 取り消しが起きたことが見えないと、「書いたものが消えた」と誤解される。
- 1つのボタンにタップ・長押し・ダブルタップを詰め込むと、隠れた操作になって現場の人が見つけられない。

出典:
https://support.goodnotes.com/hc/en-us/articles/8900755183631
https://support.goodnotes.com/hc/en-us/articles/7353743265039
https://support.goodnotes.com/hc/en-us/articles/7353756785679
https://support.goodnotes.com/hc/en-us/articles/14069931315983
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/suggestions/41669437-undo-ideas
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/50957381--palm-gestures-various-improvements-for-undo-redo
https://support.goodnotes.com/hc/en-us/articles/7353718249231
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/suggestions/39179956-fully-customisable-eraser-size
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/50757209-smarter-auto-return-to-last-writing-tool
https://support.goodnotes.com/hc/en-us/articles/7089900848527
https://support.goodnotes.com/hc/en-us/articles/17220521238159
https://github.com/mourner/rbush

---

## 4. 選択と図形（投げ縄・囲んで選択・描いて止める・吸着・文字・定規）

### 挙動
- **投げ縄の範囲判定。** 投げ縄の線が少しでも触れた筆跡が選ばれる。「完全に囲んだものだけを選ぶモード」の要望があるが、公式の回答はない。「選択に含めるもの」で、手書き・画像・テキストなど選ぶ種類を絞れる。形の「自由形／長方形」の選択は、本文を開けず未確認。
- **Circle to Lasso（囲んで長押し）。** 閉じた丸を書く→ペンを離す→その丸の線を長押しする→点線の選択に変わる。既定でオン。長く押しすぎると「描いて止める」のほうが働いて正円になる、という報告が1件ある（未確認）。
- **選択した後。** メニューがすぐに出て、選択をタップし直す必要はない。つまみは役割ごとに形が違う。白い角は拡大縮小、青い丸は枠の大きさの変更、外に出た白い丸は回転。操作の全一覧は未確認。
- **描いて止める（Draw and Hold）。** 描き終わりでペンを止めると形がそろう。対象は直線・円と楕円（区別できる）・曲線・多角形。3本に分けて書いた三角形も1つの図形として認識する。蛍光ペンでも使える。円や曲線には制御点が付き、指で1回タップすると選べる。止める時間は公開されていない。「半分くらいしか効かない」「四角が台形になる」という声がある。
- **吸着。** 「Snap to Other Shapes」（ブログでは「Snap to Endpoints」と呼ぶ）では、ほかの線の端点の近くで止めるとつながる。図形ツールの「Require Hold to Snap」をオフにすると、止めなくても縦・横の線が描ける。角度の刻みは公開されていない。「外せない吸着」への不満がある。
- **手書きを文字にする。** 投げ縄で選び、メニューから変換する。認識は独自技術の Goodnotes Smart Ink で、端末の中で処理しているかは公開されていない。「手書きを編集」（折り返し・1単語ずつの編集）は今のところ英語だけ。
- **テキストボックス。** 書式を「既定として保存」できる。「文字ツールをピン留め」もできる。「毎回24ptに戻る」という不満がある。
- **定規。** 2本指で回す。「角度を設定」がある。インチとセンチを切り替えられる。公開は2023年10〜11月ごろ。開発者の記事には、正射影・ベクトルの回転・平行移動を使い、性能と機能の両立に苦労したとある。

### なぜ気持ちよいか
- 「触れれば選ぶ」は大まかに囲んでも取りこぼさないので速い。ただし線が密な場所では選びすぎる。図面は線が密なので、「全部囲んだものだけ」の判定に切り替えられると使いやすくなる見込みが高い。
- Circle to Lasso と Draw and Hold は、「止める」「離してから長押し」というはっきりした合図を待つ。ふつうの丸（図面の赤丸の指摘など）と取り違えない。
- 端点が吸い付くので、拡大して位置を合わせ直す手間が要らない。定規は書き方を変えずに、結果だけがまっすぐになる。

### ブラウザでの作り方
- **投げ縄**
  - 外接矩形で候補を絞り、偶奇則かワインディング数で点が内側かを判定する。
  - 「一部でも」は内側の点が1つでもあれば選ぶ。「全部」は内側の点の割合で判定する。
  - Ink & Switch は、回す向きでモードを切り替える案を出している（時計回り＝全部囲んだもの、反時計回り＝触れたもの）。ただし逆の割り当ての提案もあり、定説はない。
  - 判定するのは書き込みの層だけ。PDF の線は対象にしない。
- **変形**
  - ドラッグ中は、選んだ線を一度だけ別の canvas に描き、その画像に変形をかけて見せる。確定したときに、各点へ DOMMatrix で変形を当てる。
  - OffscreenCanvas の2Dが使えるのは iOS Safari 16.4 以降。
  - つまみの当たり判定は 44pt 以上にする。
  - コピーはアプリの中だけのクリップボードに入れ、OS のクリップボードには渡さない。
- **図形にそろえる**
  - 止まったかの判定は位置だけで行う。Pointer Events の仕様では、圧力が変わっただけでも pointermove が出るため。止まっている間に pointermove が来ないこともあるので、タイマーで別に監視する。
  - 直線への当てはめ、Kåsa 法などでの円のフィット、Ramer–Douglas–Peucker 法か ShortStraw での角取りを使う。OpenCV.js の `cv.approxPolyDP` と `cv.fitEllipse`（5点以上が要る）も使える。
  - $1 Unistroke や $P Point-Cloud の認識器（研究用に公開されている JS 実装）も使える。
  - 止めている間に結果を見せ、ペンを離して確定する。取り消し1回で手書きに戻せるようにする。
  - Circle to Lasso と Draw and Hold を両方作るなら、どちらの判定を先にするかを決める。
- **吸着**
  - 角度を決まった角度に丸める。端点は近くにあれば合わせる。距離は画面の px で判定する。
  - PDF の線へ吸い付かせるなら、OpenCV.js の `cv.HoughLinesP` で取り出した線分を候補にできる。
  - 吸い付いたことを見せる。吸着を一時的に外す方法も用意する。
- **文字**
  - 無料で、端末の中で動き、日本語の手書きを読める決定版の JS ライブラリは見当たらない。Chrome の Handwriting Recognition API が実際に動くのはほぼ ChromeOS だけ。
  - 現実的なのは、テキストボックスを開いて iPad の Scribble で書いてもらう方法。Scribble は iPadOS 15 以上なら日本語に対応しており、端末の中の機能なので外部へは送らない。
  - 記号（○・×・矢印など）を見分けるだけなら、$P 認識器で足りる。
- **テキストボックス**
  - 編集中だけ textarea を重ねる。iOS は16px未満の入力欄に触れると自動で拡大するので、16px以上にする。キーボードが出たら visualViewport で位置を合わせる。
  - PDF に日本語を書き込むときは、pdf-lib に `@pdf-lib/fontkit` を登録する。日本語のフォントで `subset:true` にすると文字化けや文字抜けの報告が多いので、実際の出力で確かめる。pdf-lib は長く更新が止まっている。
- **定規**
  - ペンの点を、定規の縁の直線へ正射影する（`o + d·((p−o)·d)`）。角度は `Math.atan2` で求める。
  - ペンで描き、指で定規を動かす、と役割を分ける。

### 落とし穴
- 縮小した状態で囲むと、周りの線まで拾いやすい。判定の距離は画面の px で決める。
- 図面には斜めの線（屋根や敷地）が多く、決まった角度の刻みだけでは足りないことがある。
- 編集中（DOM）と確定後（canvas）で文字の描き方がずれると、「文字が小さくなった」と感じられる。
- 長押しを使う操作では、iPad Safari で拡大鏡や文字選択が出ることがある。touchstart を `passive:false` で受けて preventDefault する必要があるかもしれない（推定。実機で確認）。

出典:
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/suggestions/37647682-a-mode-for-lasso-tool-where-it-selects-only-comple
https://inkandswitch.com/ink/notes/selection-gestures
https://support.goodnotes.com/hc/en-us/articles/7443556793103-Select-content-with-the-Circle-to-Lasso-pen-gesture
https://support.goodnotes.com/hc/en-us/articles/10779390143247
https://support.goodnotes.com/hc/en-us/articles/7353727615375
https://www.goodnotes.com/blog/shape-recognition
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/suggestions/43022649-more-robust-and-cleaner-smart-shapes
https://support.goodnotes.com/hc/en-us/articles/13682939148943-Draw-shapes-and-build-diagrams-in-Goodnotes
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/50807345-lack-of-snapping-and-reference-points-when-using-s
https://support.goodnotes.com/hc/en-us/articles/10779441732111-Edit-and-reflow-handwriting-with-the-Lasso-tool
https://www.goodnotes.com/blog/handwriting-to-text-ipad
https://gori.me/ipados/ipados15/135331
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/suggestions/43587411-default-font-size
https://support.goodnotes.com/hc/en-us/articles/8254946748687
https://goodnotes.com/blog/behind-the-scenes-ruler-carles
https://docs.opencv.org/4.x/dc/dcf/tutorial_js_contour_features.html
https://www.w3.org/TR/pointerevents3/
https://github.com/Hopding/pdf-lib/issues

---

## 5. 画面移動とPDF（拡大・スクロール・一覧・拡大窓・大きなPDF・書き出し・リンク・検索）

### 挙動
- **ピンチで拡大。** 拡大率（%）は画面に出ない。iPad でも、スキャンした資料や大きな PDF を拡大すると、しばらくぼやけるという報告がある。拡大中の描き方（ジェスチャーの間はタイルを変形するだけ、など）は推定。
- **ダブルタップ。** 公式で確かめられたのは「ダブルタップで用紙を画面の幅に合わせる」まで。「幅に合わせる」と「ページ全体」を切り替えるという話は、iPad の利用者の説明。Android・Windows・Web 版には「ダブルタップで幅に合わせたい」という要望がある。倍率を固定したい、％を出してほしい、という要望もある。
- **スクロールの向き。** 資料ごとに縦か横かを選ぶ。縦は連続でスクロールし、横は1ページずつめくる。
- **ページ一覧・しおり。** サイドバーにページ一覧が出る。しおりはボタン1つで付け外しできる。「一覧が今のページから始まらない」「ページ番号で移動したい」という要望がある。
- **拡大窓（Zoom Window）。** ページ上の青い枠の中身を、画面の下半分に大きく映す。そこに書くと、元の場所に小さく書き込まれる。自動送り（Auto-Advance）では、青い範囲に書くと枠が右へ進み、行の終わりで決めた高さだけ下へ戻る。戻る高さは「…」→「高さ」で変え、オン・オフは「…」→「書類の編集」でする（iPadOS）。自作のテンプレートや A3 では戻る高さが変わらない、という不具合の報告がある。
- **大きな PDF。** 公式は、圧縮する、画像だけの PDF にする（平らにする）、作った元のアプリから書き出し直す、を案内している。2025年9月に、読み込める PDF の上限が 250MB から 1GB に上がった。これは Android・Windows・Web 版の改善として書かれていて、iOS・Mac 版については書かれていない。約800ページの PDF ではページの表示に1〜2秒かかる、という利用者の声がある。
- **書き出し。** 「編集可能」と「フラット化（焼き込み）」を選べる。
  - 編集可能：元の PDF の目次とリンクが残るが、手書きは検索できない。
  - 焼き込み：ファイルが小さく、多くのアプリで同じように見える。「手書きの文字認識をオンにする」を選べば検索できる。元の PDF の目次とリンクは消える。
  - Android・Windows・Web 版の書き出しはベクターではない、という声がある。
- **リンク。** 読み込んだ PDF にもともとあるリンクは、長押しして開く。リンク先へ飛んだ後に元のページへ戻る機能はまだない（公式）。
- **検索。** 対象は手書き・入力した文字・PDF の中の文字・スキャン機能で取り込んだ資料の文字。読み込んだ PDF の文字認識（OCR）はしない（要望から見て合っていそうだが、ヘルプ本文は未確認）。Android・Windows・Web 版の手書き検索は、2025年9月に英語とスペイン語だけで入った。

### なぜ気持ちよいか
- 指の動きにすぐ付いてくることを、絵のきれいさより優先している。止まってからきれいに描き直す。
- よく使う2つの見え方へ1回の操作で戻れるので、迷子にならない。
- 拡大窓を使えば、ページ全体の見え方を変えずに細かく書ける。図面に「全体を見ながら一部に書き込む」作業によく合う。
- リンクを長押しにしているので、ペンで書いている最中にうっかり別のページへ飛ばない。

### ブラウザでの作り方
- **拡大**
  - 拡大している間は、ページを包む要素に CSS の `transform` だけをかけ、`page.render()` は呼ばない。
  - 止まってから、新しい倍率で描き直す。描き終わってから古い canvas と入れ替え、白い画面を見せない。
  - `renderTask.cancel()` で古い描画を止められるようにする。
  - 倍率を上げるときは、見えている範囲だけを描くか、タイルに分ける。
- **canvas の上限**
  - iOS Safari の上限は、1枚あたり面積で 16,777,216 画素。「1辺4096px」は誤りで、面積に収まれば 5120×3072 も描ける。この上限は今も残っている前提で作る。
  - canvas の合計メモリにも上限がある。iOS 15 で 384MB とされ、224MB や 256MB という報告もある。
  - pdf.js の `maxCanvasPixels` は、今の初期値が 2**25。iOS と Android では互換設定で 5,242,880 に下げている。`maxCanvasDim`（初期値 32767）もある。ただしこれは PDFViewer の設定で、`page.render()` を直接呼ぶ使い方には効かない。自分で上限を決める。
- **ダブルタップ**
  - 幅に合わせる倍率 ＝ 表示の幅 ÷ ページの幅。ページ全体の倍率 ＝ min(幅の比, 高さの比)。
  - ペンのダブルタップと区別するため、pointerType で分ける。
- **スクロール**
  - 描く面に `touch-action:none` を付けると、overflow のスクロールが指でも動かなくなる。指のパンは自分で scrollTop を動かす。
  - IntersectionObserver で、見えているページだけを描く。
  - 横めくりは `scroll-snap` で1ページずつ止める。
- **ページ一覧**
  - 小さな絵を IndexedDB に保存して使い回す。
  - `requestIdleCallback` は Safari にないので、setTimeout で代わりにする。
  - 開いたときは、今のページの位置まで一覧をスクロールしておく（Goodnotes への不満を逆に取り入れる）。
- **拡大窓**
  - ページ座標 ＝ 枠の原点 ＋ 窓の座標 ÷ 倍率、で変換する。
  - 枠は指だけで動かし、ペンは書くことだけにする。
  - 図面では書く場所があちこちに飛ぶので、自動送りの初期値はオフにする（推定）。
- **重い PDF**
  - PDF の読み解きは pdf.js の Worker で行う（workerSrc を必ず設定する）。
  - 描くのは見えているページだけにし、同時に描く数を絞る。
  - 一度描いた結果は ImageBitmap で取っておき、使わなくなったら `close()` で解放する。
  - ペンで書いている間は、高い倍率での描き直しを止める。
- **書き出し（pdf-lib）**
  - 焼き込みは `drawSvgPath()` で、線をベクターのままページに書き込む。drawSvgPath は SVG と同じく y が下向きの座標を、x,y を起点に上下を反転して描く。PDF 座標の点をそのまま渡すと上下が逆になるので、変換が要る。
  - 編集可能にするなら、/Ink 注釈（/InkList・/BS・/C・/AP）を PDFDict で自分で組み立てる。pdf-lib にはそのための API がない。/AP がないとアプリによって表示されない。
  - Ink 注釈では、点ごとの筆圧（太さの変化）は表せない。
- **リンクと目次**
  - リンクは `getAnnotations()`、目次は `getOutline()` で取る。行き先（dest）が名前のときは `getDestination()` で配列にし、その先頭の参照を `getPageIndex()` に渡す。
  - リンクが当たったかは自分で座標を比べて判定する。AnnotationLayer の DOM を上に重ねると、ペンの入力を取られる。
  - 「戻る」ボタンを付ける（Goodnotes にない機能）。
- **検索**
  - `getTextContent()` で文字と位置を取り、見つかった所に色を付けて、その位置へ移動する。
  - 文字の層がない図面には、Tesseract.js（Apache-2.0）を、使うときだけ動かす。

### 落とし穴
- 使わなくなった canvas は `width=height=0` にしてメモリを返す。
- 図面の PDF は文字が1文字ずつばらばらに書かれていることが多い。getTextContent の結果をつながないと、単語として見つからない。
- 編集可能の形式は、アプリによって見え方が違う（Saber や Zotero で書き込みが読めない、消える、という報告がある）。人に渡す用は焼き込みを初期値にする。

出典:
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/50824841-optimization-issues-in-goodnotes-for-ipad-on-apple
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/suggestions/46904350-zoom-percentage?page=3
https://support.goodnotes.com/hc/en-us/articles/7353695996559-Change-the-scrolling-direction-in-Goodnotes
https://support.goodnotes.com/hc/en-us/articles/9497798035983
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/suggestions/46602100-notebook-thumbnails-start-at-the-page-you-are-curr
https://support.goodnotes.com/hc/en-us/articles/7353756826383
https://support.goodnotes.com/hc/en-us/articles/7353743272719
https://support.goodnotes.com/hc/en-us/articles/360003463715
https://www.goodnotes.com/blog/features-fixes-updates-september-2025
https://support.goodnotes.com/hc/en-us/articles/7353742854543
https://feedback.goodnotes.com/forums/950440-customer-suggestions-for-goodnotes-android-windo/suggestions/50894471-export-to-pdf-using-vector-format
https://www.github.com/saber-notes/saber/issues/1254
https://forums.zotero.org/discussion/comment/480070
https://support.goodnotes.com/hc/en-us/articles/7353743248143-Connect-your-notes-with-Links
https://support.goodnotes.com/hc/en-us/articles/7353743594127
https://pqina.nl/blog/canvas-area-exceeds-the-maximum-limit/
https://www.pqina.nl/blog/total-canvas-memory-use-exceeds-the-maximum-limit/
https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib-PDFPageProxy.html
https://pdf-lib.js.org/docs/api/classes/pdfpage#drawsvgpath
https://caniuse.com/requestidlecallback

---

## 6. 作りの全体（構成・描画層・性能・データ・取り消し・同期・オフライン・読み込み）

### 挙動
- **構成**
  - iPad 版の Swift のコードを SwiftWasm で WebAssembly にして、ブラウザで動かしている。
  - Web 版の Swift コードは約220万行。そのうち約147万行が iOS と共通で、Web 版の66%、iOS 版の34%にあたる（swift.org）。web.dev の記事は「10万行を超える Swift の処理を再利用」と書いている。
  - 共通部分は3層（描画エンジン・業務処理・ビューモデル）で、その上に OS ごとの画面が載る。画面の層は TypeScript＋React＋webpack。
  - Windows 版は PWABuilder、Android 版は Trusted Web Activity で出している（出典は web.dev だけ）。
  - 開発期間は、読むだけの版に約6か月、書き込みと文書一覧に約9か月、全体で約2年。
- **描画**
  - 描画エンジンは iOS が Metal、Web が WebGL で、描画の処理はほぼ共通。手書きには 60fps 以上が必要と書いている（swift.org）。
  - 編集画面は、DOM で組んでいたものを全画面1枚の canvas に変え、性能の低い端末で速くした（web.dev）。
  - web.dev は OffscreenCanvas を勧めている。これは提案で、実装したとは書いていない。
- **性能**
  - 長い処理を区切り、途中でブラウザに処理を返す（yield）ようにした。
  - 手書き認識と文書の索引作りは Worker で行う。WASI Threads と SharedArrayBuffer で並列に動かし、INP（操作してから画面が変わるまでの時間）が2倍以上よくなった（swift.org）。
  - 振り返りとして「Worker をもっと早く使えばよかった」と書いている。クロスオリジン分離ができないアプリには、単一スレッドで順番に処理する方式を勧めている。
- **データ**
  - 手書きはベクター（点の並び）で持ち、CRDT（同時に編集しても食い違わないデータの形）で同期する。
  - ファイル形式は公開されていない。ZIP の入れ物に protobuf と LZ4 が入っている、という第三者の観察が Goodnotes 5 のころにあるが、確からしさは低い。
- **取り消し**
  - 文書全体で1本の履歴になっていて、別のページの操作も戻る（見えないまま戻る）。
  - 上限がなく、長く使うと重くなる。開き直すと直るが、履歴も消える。
  - いずれも Goodnotes 5 のころの報告で、今の版は未確認。
- **同期と共同編集**
  - 同期は iCloud（Apple 端末どうし）と Goodnotes Cloud（各 OS をまたぐ）の2つ。
  - リアルタイムの共同編集は最大50人。50人を超えた人も参加はでき、通常の同期で反映される。
  - Pro でない人の変更は一定間隔で反映される。料金プランの条件は変わり続けている。
- **オフライン**
  - 書き込みは IndexedDB に保存する。Service Worker と Workbox は後から入れた。
  - 事前に読み込んでおく単位は「文書」で、読み込んでいない文書はオフラインでは開けない（一覧で灰色になる）。オフラインで使える文書の数には上限がある。
  - 書き出し・しおり・お気に入り・スタンプ作成は、オフラインでは使えない。
- **読み込みの大きさ**
  - swift.org：Wasm 本体は約50MB、Brotli で圧縮すると約12MB。
  - web.dev：最初のダウンロードは約40MBで、大部分が Wasm。
  - 2回目以降の起動は Service Worker のキャッシュで速くしている。

### なぜ気持ちよいか
- 同じコードで動くので、ペンの描き味や当たり判定が端末をまたいでずれない。
- DOM の再計算をなくし、重い処理をメインの処理から外しているので、ペン入力が待たされない。
- ベクターで持つので、拡大しても線がにじまず、線ごとに消す・動かす・色を変えることができる。

### ブラウザでの作り方
- **層の分け方。** Wasm は要らない。層の分け方だけをまねて、TypeScript/JS で作る。
  - core/：線のデータ・取り消し・当たり判定・座標変換。DOM に触らないので、Node の単体テストでそのまま試せる。
  - render/：canvas に描くだけ。
  - input/：Pointer Events を受けて core の操作に変える。
  - ui/：ボタンやメニュー（public/app.css の部品）。
- **描く層。** PDF の層・確定した線の層・書いている途中の層の3枚を重ねる。確定した線は、足した分だけ描き足す。WebGL にするのは、2D の描き直しが1コマに収まらなくなってからでよい。
- **Worker**
  - OpenCV.js の照合は専用の Worker で動かす。大きいデータは transfer（コピーしない受け渡し）で渡す。
  - `scheduler.yield()` は Chrome/Edge 129 以降と Firefox 142 以降だけで、Safari にはない。iPad では MessageChannel か setTimeout が主な手段になる。
  - モジュール形式の Worker では `importScripts` が使えない。
  - SharedArrayBuffer には COOP/COEP（クロスオリジン分離のヘッダー）が要る。1ファイル版（file://）や Artifact 版ではヘッダーを付けられないので、postMessage と transfer だけで済む作りにする。
- **線のデータ**
  - `{id, page, tool, color, widthPt, pts:[x,y,筆圧,時刻…], bbox}` の形で、PDF の座標（pt）で持つ。
  - 輪郭は保存せず、描くたびに作る。
  - 点が多すぎるときは、Ramer–Douglas–Peucker 法で間引く。
  - 線は書き換えずに足すだけにし、消すときは削除の印（墓標）を付ける。後から Yjs や Automerge（無料の OSS）に載せ替えやすい形にしておく。同期そのものは作らない。
- **取り消し**
  - 差分をコマンドとして積み、回数に上限を設ける。
  - 戻した操作が別のページのものなら、そのページへ移動してから戻す（Goodnotes への要望を取り入れる）。
- **保存**
  - PDF の Blob と線を IndexedDB に入れる。保存できたことを表示するのは、トランザクションの `oncomplete` の後。
  - `visibilitychange` で画面が隠れたら、すぐに保存する。
  - `navigator.storage.persist()` で消されにくくする。
- **読み込み**
  - OpenCV.js は大きい（版によって変わる）ので、照合を始めたときに読み込む。
  - Artifact 版と1ファイル版では、重い初期化をファイルを選んだ後に回す。

### 落とし穴
- iPad Safari では、ホーム画面に追加していない Web サイトのデータが、7日間使わないと消されることがある（ホーム画面に追加した Web アプリは対象外）。
- Goodnotes の Windows 版（PWA）は「重い」「ネイティブにしてほしい」という声が多い。Web で作る限り、端末の性能差は描画を軽くして吸収するしかない。
- 線を履歴に積むたびに丸ごと複製すると、メモリが膨らむ。履歴は id で参照し、消した線だけ中身を持つ。

出典:
https://swift.org/blog/bringing-goodnotes-to-web-with-swift/
https://web.dev/case-studies/goodnotes
https://www.goodnotes.com/blog/goodnotes-beta-windows-android
https://feedback.goodnotes.com/forums/950440-improve-goodnotes-for-android-windows-and-web/suggestions/46194589-stop-developing-for-windows-as-a-web-app
https://caniuse.com/mdn-api_scheduler_yield
https://jvns.ca/blog/2018/03/31/reverse-engineering-notability-format/
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/suggestions/40953457-open-data-format-for-goodnotes
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/suggestions/40269610-when-clicking-undo-jump-to-the-page-where-the-cha
https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/suggestions/43429749-remove-unlimited-undo-to-decrease-interface-lag
https://support.goodnotes.com/hc/en-us/articles/13922131401615-Collaborate-in-real-time-with-Live-Cursor
https://support.goodnotes.com/hc/en-us/articles/8972604868111-Understanding-Document-Status-Icons-on-Android-Windows-and-Web
https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/
https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist
https://github.com/yjs/yjs

---

## 操作感を決める上位10項目（効果の大きい順）

| 順位 | 項目 | 効く理由 | ブラウザで再現する難しさ |
|---|---|---|---|
| 1 | ペンの遅延が小さいこと（間の点・予測点・層を分ける・rAF） | 紙らしさの中心。遅れると何をしても「違う」と感じる | 中（iPad Safari 18.2 未満では間の点と予測点が取れない） |
| 2 | ペンと指の振り分け、手のひらの無視 | 書いている途中の誤入力や画面のずれがなくなる | 中（接触の大きさの値が当てにならない。スクリブルが入力を横取りする） |
| 3 | ピンチで拡大している間は仮の絵、止まってから描き直す | 図面アプリではペンより重要になることもある | 難（canvas の面積とメモリの上限があり、タイル分割が必要） |
| 4 | 取り消しを速く確実にする（大きなボタン・ジェスチャー・取り消した表示） | 失敗を恐れずに書ける | 易〜中（OS の3本指ジェスチャーとぶつかる） |
| 5 | 線ごと消す消しゴム。PDF の中身は消えない | 少ない動きで消せて、元の図面を壊す心配がない | 易 |
| 6 | 線をページの座標（pt）とベクターで持つ | 拡大しても書き出してもずれず、にじまない | 中（上下の向きと viewport の変換） |
| 7 | 筆圧が効かず太さが一定のペンを標準にする。補正は控えめに | 図面の指示が読みやすく、いつも同じ線が出る | 易（simulatePressure を明示するのを忘れない） |
| 8 | 描いて止めると直線・図形になる。角度と端点の吸着 | 寸法線・引き出し線・丸での指摘が速くなる | 中（判定の調整と、誤って図形になったときの戻し方） |
| 9 | 色と太さのプリセットを1タップで替える。設定は2回目のタップの先に置く | 手間を使う頻度に合わせて割り振れる | 易 |
| 10 | 投げ縄で選んで動かす・色を変える | 書き込みの手直しが速くなる | 中（線が密な図面での判定の決め方） |

---

## 図面PDFに書き込むWebアプリ：最初に作るべき最小構成

前提：pdf.js を使う。iPad Safari と PC で動かす。無料の OSS だけを使う。資料は端末の外に出さない。

### 最初に作る
1. **3層の描画。** pdf.js の層・確定した線の層・書いている途中の層。拡大している間は CSS transform だけで見せ、止まってから描き直す。描き直しは取り消せるようにする。倍率を上げたら、見えている範囲だけを描く（canvas の面積の上限 16,777,216 画素を超えないように、自分で上限を決める）。
2. **入力。** 書く面に `touch-action:none`、`-webkit-user-select:none`、`-webkit-touch-callout:none` を付け、`gesturestart` を preventDefault する。pointerType で振り分ける（ペンは書く、指はパン・ピンチ）。setPointerCapture を使う。「ペンだけで書く／指でも書く」の切替を、状態が見えるように置く。
3. **ペン。** perfect-freehand で、筆圧が効かず太さが一定のペン（`thinning:0`）を標準にする。`simulatePressure` は明示して指定する。getCoalescedEvents と getPredictedEvents は、あるときだけ使う。描くのは rAF に1回まとめる。
4. **データ。** 線は PDF の座標（pt）と元の点の並びで持ち、IndexedDB に保存する。保存は pointerup の後にまとめて行い、画面が隠れたら必ず保存する。
5. **道具。** 色のプリセットを3つ、太さを2〜3段、線ごと消す消しゴム（外接矩形で絞ってから当たり判定）。
6. **取り消し。** コマンドとして積み、回数に上限を設ける。大きなボタン、Ctrl/⌘+Z、取り消したことの表示を付ける。
7. **書き出し。** pdf-lib の `drawSvgPath` で、線をベクターのまま焼き込む（上下を反転する）。人に渡す用はこれを標準にする。

### 後回しでよい
- 2本指・3本指のダブルタップ（OS のジェスチャーとの競合を実機で確かめてから）
- 描いて止めると図形になる機能、角度と端点の吸着、定規
- 投げ縄で選んで動かす・大きさを変える・色を変える、Circle to Lasso
- 蛍光ペン（乗算と透明度の書き出しまで含む）
- 拡大窓、自動送り（図面には合いにくいので初期値はオフ）
- ホバーのプレビュー、傾きの利用
- 編集可能な PDF の書き出し（/Ink 注釈と /AP の組み立て）
- 文字の検索・OCR、手書きを文字にする機能（Scribble で書くテキストボックスで代わりにする）
- Worker と OffscreenCanvas での描画、WebGL への移行
- Service Worker（1ファイル版では動かない）
- 同期・共同編集。資料を外へ出さない方針なので作らない。データの形だけ CRDT に合わせておく。
- Apple Pencil の回転（Dynamic Ink）、ダブルタップ、スクイーズ。Web からは取れない。

---

## 検証で見つかった抜け（missing_topics）

- **取り消しの単位。** 1本ずつかひとまとまりか。選択・変形・図形化・Circle to Lasso の取り消しを「操作1回＝取り消し1回」にそろえること。
- **消しゴムの大きさ。** 画面を基準にするかどうか。蛍光ペンだけを消す使い勝手。
- **投げ縄の細部。** 選択に吸着が効く件（「切りたい」という要望がある）。拡大したまま選択や操作をするときのふるまい。画面の端に近づけたときの自動スクロール。選んだ書き込みを別のページや別の物件の図面へコピーすること（アプリの中のクリップボードにとどめる方針との関係）。
- **プリセットの使い勝手。** 色と太さのプリセットの数、ツールバーの位置、片手での操作。
- **iPadOS のスクリブルと Safari の標準動作。** スクリブルがペンの入力を横取りする問題、長押しの拡大鏡と文字選択、ページ全体のピンチ拡大。これらを実機で確かめる手順（touch-action と touchstart・touchmove の `passive:false` での preventDefault の組み合わせ）。Safari の設定（60fps 優先・低電力モード）の影響。
- **iPadOS の3本指ジェスチャー。** システムの3本指ジェスチャーが、Web ページの中で OS の画面を出してしまい、競合すること。
- **書き出しの選び方。** 平らな画像・ベクターで焼き込み・注釈として残す、のどれにするかと、ほかのビューアでの見え方。
- **古い iPadOS での代わりの方法。** getCoalescedEvents がない iPadOS 18.1 以前ではどうするか。Safari は pointerrawupdate に対応していない。
- **書いている途中に2本目の指が触れたとき。** 書きかけの線を取り消して拡大縮小に切り替えるかどうか。
- **Apple Pencil の世代による違い。** 筆圧・ダブルタップ・ホバーの有無が世代で違う。機能があるかを調べて切り替える設計にする。
- **ズームウィンドウの検討。** 図面の細部に書き込むための拡大窓を、作るかどうか。
- **最後のページの先までスクロールしたとき。** 新しいページを足すかどうかと、ページの区切りの見せ方。
- **開き直したとき。** 前に見ていたページと倍率に戻るかどうか。
- **画面の大きさの変化とメモリの解放。** キーボードやスプリットビューで画面の大きさが変わったときの描き直し（visualViewport の resize）。ほかのタブに移ったときのメモリの解放（visibilitychange）。ホーム画面に追加したアプリと Safari の違い。
- **キーボード・トラックパッド。** iPad の Magic Keyboard での拡大とページの送り戻し。
- **当たり判定を速くする仕組み。** 消しゴムと投げ縄の当たり判定に使う空間の索引（格子や R-tree）。線が数千本あるときの性能の要になる。
- **iPad Safari のタブのメモリ上限。** 大きな PDF、ImageBitmap、OpenCV の Mat がたまるとタブが落ちる。Mat.delete() や ImageBitmap.close() で後始末する。
- **入力の遅れの測り方。** Event Timing・INP・PerformanceObserver を使って、ペン入力から描画までの遅れを実機で測る手順。
- **Web 技術で作られた版の位置づけ。** Android・Windows・Web 版の Goodnotes が Web 技術（Wasm/PWA）で動いていることを、ブラウザでも同じ操作感を作れる根拠として、また限界を見極める材料として使うこと。
