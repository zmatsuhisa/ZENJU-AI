// data.js — 価格・色・用品・出典。金額はすべて税込の円。確認した日: 2026年12月31日
export const CHECKED = '2026年12月31日';

// bg: その色のときの背景, tk: 背景色が車体に写りこむ強さ, ink: 背景の上の文字色
export const COLORS = {
  M14: { name: 'ヤマブキオレンジメタリック', short: 'ヤマブキオレンジ', hex: '#e27e12', metal: .94, rough: .34, bg: '#f2b632', tk: 0.2, ink: '#17130c' },
  W85: { name: 'ホワイトダイヤモンド', short: 'ホワイトダイヤモンド', hex: '#dde0e4', paint: '#bfc2c6', metal: .02, rough: .34, bg: '#dd4a30', tk: 0.05, ink: '#17130c' },
  U28: { name: 'グラファイトグレーメタリック', short: 'グラファイトグレー', hex: '#484a4d', paint: '#5b5e62', metal: .68, rough: .36, bg: '#f09672', tk: 0.12, ink: '#17130c' },
  X37: { name: 'ジェットブラックマイカ', short: 'ジェットブラック', hex: '#101113', paint: '#202225', metal: .25, rough: .38, bg: '#ff9d40', tk: 0.12, ink: '#17130c' },
  U33: { name: 'ブレードシルバーメタリック', short: 'ブレードシルバー', hex: '#b4b8be', paint: '#babec6', metal: .6, rough: .35, bg: '#2f62c9', tk: 0.1, ink: '#ffffff' },
  P63: { name: 'レッドソリッド', short: 'レッド', hex: '#a8060e', metal: 0, rough: .38, bg: '#bfe0dc', tk: 0.1, ink: '#17130c' },
  D23: { name: 'インパルスブルーメタリック', short: 'インパルスブルー', hex: '#0d56b4', metal: .86, rough: .34, bg: '#f3d04a', tk: 0.12, ink: '#17130c' },
};

export const GRADES = {
  after: {
    GSR: { label: 'GSR', price: 5518700, model: 'GSR', styling: false, colors: { M14: 66000, W85: 77000, U28: 0, X37: 0 }, note: '改良後はGSRだけ。スタイリングバーは無くなった。' },
  },
  before: {
    GSR: { label: 'GSR', price: 5408700, model: 'GSR', styling: true, colors: { M14: 55000, W85: 77000, U28: 0, X37: 0 }, note: '荷台の前に立つ黒いスタイリングバーが標準。' },
    GSRL: { label: 'GSR スタイリングバーレス', short: 'GSR バーレス', price: 5359200, model: 'GSR', styling: false, colors: { M14: 55000, W85: 77000, U28: 0, X37: 0 }, note: '見た目は改良後とほぼ同じ。中身（足まわりなど）が違う。' },
    GLS: { label: 'GLS', price: 4988500, model: 'GLS', styling: false, colors: { W85: 77000, U28: 0, X37: 0, U33: 0, P63: 0, D23: 0 }, note: 'メッキの飾りとボディ色バンパー。幅が65mm狭い。' },
    BLACK: { label: 'BLACK Edition', short: 'BLACK', price: 5098500, model: 'BLACK', styling: false, colors: { W85: 77000, U28: 0, X37: 0 }, note: 'GLSの飾りを黒でまとめた特別仕様車。' },
  },
};
export const SIZE = { GSR: { l: 5360, w: 1930, h: 1815 }, GLS: { l: 5320, w: 1865, h: 1795 }, BLACK: { l: 5320, w: 1865, h: 1815 } };

export const TYRE = [
  { id: 'ht18', name: '標準タイヤ 18インチ', size: '265/60R18', dia: 0, wheel: 'stock' },
  { id: 'at18', name: 'オールテレーン 18インチ', size: '265/60R18', dia: 0, wheel: 'stock', note: '標準ホイールのまま、溝の深いタイヤに。' },
  { id: 'at17', name: 'オールテレーン 17インチ', size: '265/70R17', dia: 28, wheel: 'six', note: '直径が約2.8cm大きい。車高そのままで履く例が多いが、泥よけに当たることがある。' },
  { id: 'mt17', name: 'マッドテレーン 17インチ', size: '265/70R17', dia: 28, wheel: 'five', note: '見た目は一番ごつい。音と燃費は不利になりやすい。' },
  { id: 'at285', name: '大径オールテレーン 17インチ', size: '285/70R17', dia: 56, wheel: 'bead', note: '直径が約5.6cm大きい。車高アップが前提で、当たりやはみ出しは現車で確認。' },
];
export const WHEEL = [{ id: 'stock', name: '純正18インチ' }, { id: 'six', name: '6本スポーク' }, { id: 'five', name: '5本スポーク' }, { id: 'bead', name: 'ビードロック風' }, { id: 'steel', name: 'スチール風' }];
export const WHEELCOL = [{ id: 'black', name: '黒', c: '#15171a' }, { id: 'gun', name: 'ガンメタ', c: '#585e64' }, { id: 'bronze', name: 'ブロンズ', c: '#8a5c37' }, { id: 'silver', name: 'シルバー', c: '#c3c7cb' }, { id: 'white', name: '白', c: '#f3f3f1' }];
export const LIFT = [
  { id: 'none', name: 'ノーマル', f: 0, r: 0, price: 0 },
  { id: 'front', name: '前だけ +2.5cm', f: .025, r: 0, price: 137500, maker: 'JAOS VFCA ver.A', note: '前下がりの姿勢を直す仕様。前15〜35mmの範囲で調整。' },
  { id: 'both', name: '前+3cm 後+2.5cm', f: .03, r: .025, price: 159500, maker: 'JAOS VFCA ver.B', note: '前後とも上げる仕様。メーカーは構造変更不要と案内。' },
];

// law: need=届け出が必要 / ok=不要と案内あり / ask=販売店か陸運局に確認
export const PARTS = [
  { id: 'archWide', g: 'ext', name: 'ホイールアーチモール', maker: '純正', price: 187000, law: 'need', only: ['GSR'], view: 'wheel', note: '張り出し型。構造変更と持込登録が必要。登録前に付ければ初回車検は2年のまま、登録後だと検査日から1年。' },
  { id: 'doorG', g: 'ext', name: 'サイドドアガーニッシュ', maker: '純正', price: 110000, view: 'side' },
  { id: 'fuelG', g: 'ext', name: 'フューエルリッドガーニッシュ', maker: '純正', price: 24200, view: 'left' },
  { id: 'visor', g: 'ext', name: 'ドアバイザー', maker: '純正', price: 63800, view: 'cab' },
  { id: 'skid', g: 'ext', name: 'スキッドプレート', maker: 'JAOS', price: 39600, view: 'face' },
  { id: 'skidbar', g: 'ext', name: 'フロントスキッドバー', maker: 'JAOS', price: 80300, law: 'ask', x: ['bullbar'], view: 'face' },
  { id: 'bullbar', g: 'ext', name: 'フロントガード', maker: 'BLACK BEAR', price: 102300, law: 'ask', x: ['skidbar'], view: 'face', note: '前のカメラやレーダーに影響しないか確認を。' },
  { id: 'lightbar', g: 'ext', name: 'ルーフのLEDバー', maker: '社外', law: 'ask', x: ['roofrack'], view: 'front34', note: '公道では点けられない作業灯の扱いが基本。' },
  { id: 'roofrack', g: 'ext', name: '平型ルーフラック', maker: '社外', law: 'ask', x: ['lightbar'], view: 'front34', note: '高さが変わるので駐車場の制限に注意。' },
  { id: 'snorkel', g: 'ext', name: 'シュノーケル', maker: '社外', law: 'ask', view: 'front34' },
  { id: 'decal', g: 'ext', name: 'サイドデカール（例）', maker: '社外', view: 'side' },
  { id: 'flapRed', g: 'ext', name: '赤いマッドフラップ', maker: '社外', law: 'ask', view: 'rear34' },
  { id: 'sports', g: 'bed', name: 'スポーツバー', maker: '純正', price: 148500, x: ['hard', 'canopy', 'bedrack'], view: 'bar' },
  { id: 'soft', g: 'bed', name: 'ソフトトノカバー', maker: '純正', price: 200200, priceWith: ['sports', 214500], x: ['hard', 'canopy', 'bedrack'], view: 'bed', note: '荷台内張り付きの車は、別売りの補修キットも必要。' },
  { id: 'hard', g: 'bed', name: 'ハードトノカバー', maker: '純正', price: 407000, x: ['soft', 'sports', 'canopy', 'bedrack'], view: 'bed', note: '鍵とLED照明付き。完全防水ではない。' },
  { id: 'canopy', g: 'bed', name: 'キャノピー', maker: '純正', price: 847000, x: ['soft', 'hard', 'sports', 'bedrack'], view: 'rear34', note: '受注生産。完全防水ではない。' },
  { id: 'bedrack', g: 'bed', name: '荷台ラック', maker: '社外', law: 'ask', x: ['soft', 'hard', 'canopy', 'sports'], view: 'rear34' },
  { id: 'tent', g: 'bed', name: 'ルーフテント', maker: '社外', law: 'ask', needs: 'bedrack', view: 'rear34', note: '荷台ラックの上に載せる想定。重さは積載500kgに含めて考える。' },
  { id: 'hitch', g: 'bed', name: 'ヒッチメンバーとボール', maker: '純正', price: 242000, law: 'need', view: 'rear34', note: '本体198,000円＋ボールマウント44,000円。牽引には車検証の記載変更、750kg超は牽引免許が必要。' },
  { id: 'liner', g: 'bed', name: 'ベッドライナー', maker: '純正', only: ['GLS', 'BLACK'], view: 'bed', note: 'GSRは標準装備。GLS系の価格は販売店で確認。' },
];
export const PACK = { ids: ['archWide', 'doorG', 'fuelG'], price: 293700, name: 'トライトンパッケージ' };
export const EXTRAS = [ // 見た目に出ない純正用品
  { id: 'etc', name: 'ETC車載器（音声案内）', price: 46090 }, { id: 'mat', name: 'フロアマット', price: 49500 }, { id: 'awm', name: 'オールウェザーマット', price: 31240 }, { id: 'under', name: 'アンダーライドプロテクション', price: 49500 },
  { id: 'dust', name: '荷台の防じん・防水キット', price: 69300 }, { id: 'scuff', name: '光るスカッフプレート', price: 42900 }, { id: 'gear', name: 'スタイリッシュギアパッケージ', price: 30580 },
];

// 改良前後の違い
export const DIFF = [
  { t: '乗り心地', a: 'フレームにダンパーなし', b: 'ヤマハ製パフォーマンスダンパーをフレームの前後に追加', view: 'under', xray: true, k: '3D' },
  { t: '足まわり', a: '従来の設定', b: '前サスペンションとボディマウントの設定を変更。前後ショックの応答も改善', view: 'under', xray: true, k: '3D' },
  { t: '荷台の扉', a: '補助なし（重い）', b: 'テールゲートアシスト標準。開け閉めが軽い', view: 'bed', gate: true, k: '3D' },
  { t: 'スタイリングバー', a: 'GSRに標準（レス仕様も選べた）', b: '廃止。荷台カバーなどを選びやすく', view: 'bar', cmp: true, k: '3D' },
  { t: '選べるグレード', a: 'GSR／GLS／BLACK Edition', b: 'GSRだけ' },
  { t: '選べる色', a: 'GSR 4色、GLS 6色、BLACK Edition 3色', b: '4色（シルバー・赤・青は無くなった）' },
  { t: '室内', a: '従来の加飾', b: 'センターコンソールとドアハンドルまわりをダークチタン色に。ナノイーX搭載' },
  { t: 'GSRの価格', a: '5,408,700円', b: '5,518,700円（+110,000円）' },
];
export const SAME = '前から見た顔つき、エンジン（2.4Lディーゼル 204馬力・470N・m）、寸法、燃費（WLTC 11.3km/L）は同じです。';

// 積み荷（大きさはmm、重さは1つあたりの目安kg）
export const CARGO = [
  { id: 'none', name: 'なし' },
  { id: 'ply', name: '合板 3×6判', unit: '枚', l: 1820, w: 910, h: 12, kg: 11, n: 10, max: 40, note: '12mm厚。タイヤハウスの間（1,125mm）に平らに置ける。' },
  { id: 'cement', name: 'セメント 25kg袋', unit: '袋', l: 600, w: 400, h: 100, kg: 25, n: 8, max: 24, note: '袋の大きさは目安。' },
  { id: 'boxes', name: '収納ボックス', unit: '個', l: 530, w: 370, h: 330, kg: 15, n: 6, max: 12, note: '1個15kgとして計算。' },
  { id: 'ladder', name: '脚立（6尺）', unit: '台', l: 1750, w: 480, h: 160, kg: 9, n: 1, max: 3, note: 'たたんだ長さ約1.75mで計算。' },
  { id: 'barrow', name: '一輪車', unit: '台', l: 1370, w: 600, h: 660, kg: 12, n: 1, max: 1, note: '横倒しや縦置きにすれば、ほかの荷物も積める。' },
  { id: 'bike', name: 'オフロードバイク（250cc級）', unit: '台', l: 2200, w: 820, h: 1200, kg: 140, n: 1, max: 1, note: '長さ約2.2m・約140kgで計算。' },
];
export const LOAD = { max: 500, bed: 1470, wide: 1525, well: 1125, deep: 520 };

// 駐車スペースの例
export const SPACES = [
  { id: 'std', name: '小型車の枠', d: 5.0, w: 2.3, h: 0, line: true, src: '国の設計指針の目安' }, { id: 'big', name: '普通車の枠', d: 6.0, w: 2.5, h: 0, line: true, src: '国の設計指針の目安' },
  { id: 'multi', name: '立体駐車場（自走式）', d: 5.0, w: 2.5, h: 2.1, line: true, src: '高さ2.1m制限の例' }, { id: 'mech', name: '機械式', d: 5.0, w: 1.85, h: 1.55, src: 'よくある制限の例' }, { id: 'own', name: '自分で入力', d: 5.5, w: 3.0, h: 0 },
];

export const ROUTES = [
  { id: 'near', name: '改良後の未使用車・在庫を探す', price: '総額455〜523万円', priceNote: '2026年登録GSRの掲載2例。用品付きは600万円台も', body: '注文の再開を待たずに乗れます。ただ、掲載からは改良後かどうかを判断できませんでした。ヤマハ製ダンパーと荷台の扉のアシストが付いているか、店に確かめてから決めてください。', good: '改良後がいい人、待てない人', care: '改良後かどうか、保証の残り、色と用品は選べない点', pick: true, links: [['カーセンサー', 'https://www.carsensor.net/usedcar/bMI/s088/optRNU1/index.html'], ['グーネット', 'https://www.goo-net.com/usedcar/brand-MITSUBISHI/car-TRITON/option-nonused/']], go: 'いまの未使用車' },
  { id: 'used', name: '改良前の中古を買う', price: '総額480〜520万円', priceNote: '2024〜25年式GSRの掲載例', body: 'スタイリングバー付きのGSRや、価格を抑えたGLS、BLACK Editionはこちらだけ。赤・青・シルバーも選べます。', good: 'バー付きやGLS、改良前だけの色が欲しい人', care: 'リコール対象かどうか、荷台の傷、改造の届け出', links: [['カーセンサー', 'https://www.carsensor.net/usedcar/bMI/s088/f002/m001/g001/index.html'], ['グーネット', 'https://www.goo-net.com/usedcar/brand-MITSUBISHI/car-TRITON/']], go: 'いまの中古' },
  { id: 'wait', name: '次の改良を待つ', price: '価格は未発表', priceNote: '再開は2027年の春〜夏という報道', body: '時期も中身も公式発表はありません。担当者を決めて、受注再開の連絡を頼んでおく道です。', good: '急がない人、最初から好きな用品で作りたい人', care: '値上げの可能性、再開直後に枠が埋まる可能性', links: [['展示車・試乗車の検索', 'https://map.mitsubishi-motors.co.jp/search/search.do?mode=democar']], go: '公式' },
];

export const CHECKS = [
  { id: 'gen', wide: true, t: '改良後かどうか', d: '2026年に登録された車でも、改良前の在庫だった可能性があります。型式（3DF-LC2T）は改良前と同じで、スタイリングバーの無い車は改良前にもありました。フレーム前後のヤマハ製ダンパーと、荷台の扉のアシストが付いているかで確かめます。' },
  { id: 'garage', t: '車庫の実測', d: '全長5,360mm・幅1,930mm・高さ1,815mm。ミラーを含む幅は約2.2m（図から読み取り）。最小回転半径6.2m。' },
  { id: 'vin', t: 'リコールの車台番号', d: '2024年7月23日〜12月13日に作られた297台が対象（LC2T-0000704〜0001909の一部）。改良前の中古は、対策済みかを確認。' },
  { id: 'one', t: '1ナンバーの決まり', d: '車検は最初2年、そのあと毎年。高速料金は中型車の区分で、休日割引の対象外。' },
  { id: 'drive', t: '試乗で見る所', d: '段差を越えたときの揺れ、後席の座り心地、バックでの取り回し。改良前と改良後を乗り比べられると違いが分かりやすい。' },
  { id: 'custom', t: 'カスタムの順番', d: '構造変更が要る用品は登録前に。タイヤの1cmまでのはみ出しを認める決まりは乗用車向けで、1ナンバーは対象外。' },
  { id: 'warranty', t: '保証の始まり', d: '未使用車は、登録した日から保証が減っています。残りの期間を書面で。' },
];

export const RIVALS = [
  { id: 'triton', name: 'トライトン GSR（改良後）', price: '551.87万円', size: '5,360×1,930×1,815', power: '204馬力／470N・m', eco: '11.3km/L', load: '500kg', seat: '5人' },
  { id: 'hilux', name: 'トヨタ ハイラックス（9代目）', price: '498.08万〜550万円', size: '5,325×1,885×1,865', power: '204馬力／500N・m', eco: '11.9km/L', load: '500kg', seat: '5人', d: '2026年5月発売。いちばん近い相手。発売直後は初回分が売り切れて注文が止まり、12月は工場出荷まで2〜3か月という情報があります。' },
  { id: 'pajero', name: '三菱 パジェロ（新型）', price: '619.3万〜795.08万円', size: '4,920×1,925×1,910', power: '204馬力／480N・m', eco: '12.1km/L', load: '—', seat: '7人', d: '2026年12月17日発売。同じ三菱の2.4Lディーゼル。荷台はいらないけれど人を多く乗せたい場合に。' },
  { id: 'gladiator', name: 'ジープ グラディエーター', price: '中古 528万〜1,218万円', size: '5,600×1,930×1,850', power: 'V6 3.6Lガソリン', eco: '—', load: '—', seat: '5人', d: 'この4台で唯一、屋根とドアが外せる。長さは5.6mで、トライトンよりさらに24cm長い。' },
];
export const EVENTS = [
  { t: 'ハイラックスも「買えない」から始まった', d: '新型は2026年5月の発売後、初回分がすぐ埋まって注文停止に。11月下旬には、状況を公開している販売会社13社で停止は0社まで戻ったという集計があります。会社ごとに状況が違うので、1社で断られても別の会社に聞く価値があります。' },
  { t: 'ジムニーノマドは1年後に抽選で再開', d: '2025年に注文が集中して受注停止。2026年1月30日に再開し、最初の1か月分は抽選で納車順を決めました。待つなら、再開日と受付の方法を先に聞いておくと出遅れません。' },
];

export const SOURCES = [
  ['改良後の変更点と価格（三菱自動車 2026年1月22日）', 'https://www.mitsubishi-motors.com/jp/newsroom/newsrelease/2026/20260122_1.html'],
  ['改良前の価格と変更点（三菱自動車 2025年4月3日）', 'https://www.mitsubishi-motors.com/jp/newsroom/newsrelease/2025/20250403_2.html'],
  ['BLACK Edition（三菱自動車 2025年9月25日）', 'https://www.mitsubishi-motors.com/jp/newsroom/newsrelease/2025/20250925_1.html'],
  ['GSRの装備・色・燃費（三菱自動車）', 'https://www.mitsubishi-motors.co.jp/lineup/triton/grade/gsr.html'],
  ['主要諸元と外観図（三菱自動車）', 'https://www.mitsubishi-motors.co.jp/lineup/triton/spec/pdf/triton_spec.pdf'],
  ['純正ホイールアーチモールの注意書き（三菱自動車）', 'https://www.mitsubishi-motors.co.jp/purchase/accessory/item/triton/triton_exterior_02.html'],
  ['純正アクセサリー一覧（三菱自動車）', 'https://www.mitsubishi-motors.co.jp/purchase/accessory/triton'],
  ['受注停止と再開時期の報道（carview!）', 'https://carview.yahoo.co.jp/article/detail/996f6356c31905d3c3d7267c8b3b6b86591ee2e9/'],
  ['未使用車の掲載例 総額455.0万円（carview!）', 'https://ucar.carview.yahoo.co.jp/model/mitsubishi/triton/3336203296UA/'],
  ['未使用車の掲載例 総額522.6万円（carview!）', 'https://ucar.carview.yahoo.co.jp/model/mitsubishi/triton/7999604507UA/'],
  ['中古の相場と台数（カーセンサー）', 'https://www.carsensor.net/usedcar/souba/MI_S088/'],
  ['改良前後で同じ型式（楽天Car）', 'https://car.rakuten.co.jp/maker/mitsubishi/triton/mi88993097746/'],
  ['リコール297台（レスポンス）', 'https://response.jp/article/2026/12/13/420141.html'],
  ['車高アップなど社外品（JAOS）', 'https://jaos.co.jp/product/type_search/triton/'],
  ['1ナンバーの自動車税（兵庫県）', 'https://web.pref.hyogo.lg.jp/kk22/2026jidousyazei.html'],
  ['高速の休日割引（NEXCO中日本）', 'https://highwaypost.c-nexco.co.jp/faq/rate/timediscount/446.html'],
  ['自賠責保険料 2026年11月の改定（インズウェブ）', 'https://www.insweb.co.jp/car/kisochishiki/kiso/jibaiseki-neage-202611.html'],
  ['実燃費の平均（ジムニーフリーク！）', 'https://jimm.hateblo.jp/entry/20250426/1745617863'],
  ['軽油価格（石油情報の集計）', 'https://pps-net.org/oilstand'],
  ['荷物の長さの決まり（大阪府警察）', 'https://www.police.pref.osaka.lg.jp/kotsu/kaisei/13057.html'],
  ['駐車枠の大きさ（東急リバブル Lnote）', 'https://www.livable.co.jp/l-note/question/s18559/'],
  ['ハイラックスの受注状況（販社別）', 'https://n-c-c.org/toyota-lab/hilux/'],
  ['新型ハイラックス（Car Watch）', 'https://car.watch.impress.co.jp/docs/news/photo/2115360.html'],
  ['新型パジェロ（Car Watch）', 'https://car.watch.impress.co.jp/docs/news/2152021.html'],
  ['グラディエーターの中古価格（グーネット）', 'https://www.goo-net.com/usedcar/brand-CHRYSLER_JEEP/car-JEEP_GLADIATOR/'],
  ['ジムニーノマドの受注再開（スズキ販売店）', 'https://www.suzuki.co.jp/dealer/08206025/blog/detail/?id=680067'],
];
