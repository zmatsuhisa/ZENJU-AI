// 部屋の名前 → 種類（塗り方）と、手書き風の書き方（英語の略し方）
// 部屋名は半角カナ・全角英数をそろえてから比べる

export const norm = (s) => s.normalize('NFKC').replace(/[\s　]+/g, '');

/** [名前の形, 種類, 英語の略した書き方] 上から順に見る。名前のあとに続いてよい字は AFTER */
const ROOMS = [
  [/^(?:(?:玄関|勝手口)?ポーチ|アプローチ|PORCH)/, 'porch', 'Porch'],
  [/^(?:(?:玄関|エントランス|階段|[1-3]階)?ホール|EH|HALL)/, 'hall', 'HALL'],
  [/^(?:玄関土間|玄関|エントランス|ENTRANCE|ENT|風除室)/, 'entrance', 'ENT'],
  [/^(?:LDK|L\.D\.K|リビングダイニングキッチン)/, 'ldk', 'LDK'],
  [/^(?:LD|L\.D|リビングダイニング|居間食堂)/, 'ld', 'LD'],
  [/^(?:(?:ファミリー|セカンド)?リビング|居間|LIVING|L$)/, 'living', 'LIV'],
  [/^(?:DK$|D\.K|ダイニングキッチン|食堂台所)/, 'dining', 'DK'],
  [/^(?:ダイニング|食堂|DINING|D$)/, 'dining', 'Din'],
  [/^(?:キッチン|台所|厨房|KITCHEN|K$)/, 'kitchen', 'Kit'],
  [/^(?:和室|小上が?り(?:和室|畳)?|畳|タタミ|茶の間|客間|仏間|座敷)/, 'tatami', 'J'],
  [/^(?:床の間|床脇|板の間|板間)/, 'closet', ''],
  [/^(?:広縁|縁側|サンルーム|インナーテラス|土間サロン)/, 'sunroom', 'Sun Room'],
  [/^(?:主寝室|寝室|MBR|M\.B\.R|MASTERBEDROOM|BEDROOM)/, 'bed', 'M.B.R'],
  [/^(?:(?:子供|子ども|こども|キッズ)(?:室|部屋|ルーム|スペース|コーナー)|個室)/, 'kids', 'C.R'],
  [/^(?:洋室|ベッドルーム|居室|予備室|ゲストルーム)/, 'room', 'Room'],
  [/^(?:フリー(?:ルーム|スペース)|多目的(?:室|ルーム|スペース)|プレイルーム|ホビールーム|音楽室|ピアノ室|防音室|シアタールーム|ペット(?:ルーム|スペース|コーナー)|犬部屋|猫部屋|スキップフロア)/, 'free', 'Free'],
  [/^(?:書斎|ワーク(?:スペース|コーナー|ルーム)|テレワーク|スタディー?|仕事部屋|趣味室|書庫|ライブラリー|図書|PC(?:コーナー|スペース)|DEN$|WORK|STUDY)/, 'study', 'Study'],
  [/^(?:ヌック|こもり|NOOK)/, 'nook', 'Nook'],
  [/^(?:トイレ|便所|化粧室|WC|W\.C|TOILET)/, 'wc', 'WC'],
  [/^(?:浴室|バスルーム|お?風呂|UB|ユニットバス|シャワー(?:室|ルーム|ブース)|BATH)/, 'bath', 'UB'],
  [/^(?:脱衣ランドリー|ランドリー|洗濯(?:脱衣|室|コーナー|スペース)|家事|ユーティリティー?|脱衣|(?:室内)?物干し?(?:場|室|スペース|コーナー|ルーム)|室内干し(?:スペース|コーナー|場)|LAUNDRY|UTILITY)/, 'utility', 'Laundry'],
  [/^(?:洗面脱衣|洗面|手洗い?|パウダー|サニタリー|SANITARY|SANI)/, 'sanitary', 'SANI'],
  [/^(?:SIC|S\.I\.C|SCL|SWC|SC$|シューズ(?:イン)?(?:クローゼット|クロゼット|クローク|クロ|収納)?|土間収納|玄関収納|下足)/, 'shoes', 'SIC'],
  [/^土間/, 'doma', 'Doma'],
  [/^(?:ファミリー(?:クローゼット|クロゼット|クローク|クロ|収納)|FCL|FC$|FIC|F\.C)/, 'wic', 'FCL'],
  [/^(?:WIC|WCL|WTC|W\.I\.C|ウ[ォオ]ーク(?:イン|スルー)(?:クローゼット|クロゼット|クローク|クロ|収納)?|衣装室|衣裳)/, 'wic', 'WIC'],
  [/^(?:パントリー|食品庫|PANTRY|PT$|PAN$)/, 'pantry', 'PT'],
  [/^(?:納戸|物置|外部(?:物置|収納)|倉庫|小屋裏(?:収納|物入)|ストレージ|STORAGE)/, 'storage', 'ST'],
  [/^(?:収納|物入れ?|押入れ?|クローゼット|クロゼット|CL$|リネン|クローク|階段下(?:収納|物入)れ?|布団収納|CLOSET)/, 'closet', ''],
  [/^(?:階段|STAIRS?$)/, 'stairs', ''],
  [/^(?:(?:上部)?吹き?抜け?|VOID)/, 'void', 'VOID'],
  [/^(?:廊下|通路)/, 'corridor', 'HALL'],
  [/^(?:ウッドデッキ|デッキ|濡れ?縁|ぬれ縁|DECK)/, 'deck', 'DECK'],
  [/^(?:タイルデッキ|(?:タイル|屋根付き?)?テラス|パティオ|アウトドアリビング|TERRACE)/, 'terrace', 'TERRACE'],
  [/^(?:(?:インナー|ルーフ)?バルコニー|ベランダ|BALCONY)/, 'balcony', 'BAL'],
  [/^(?:中庭|坪庭|庭|アウトドア|GARDEN)/, 'garden', 'Garden'],
  [/^(?:(?:ビルトイン|インナー)?ガレージ|車庫|駐車|カーポート|駐輪|自転車置き?|サイクルポート|GARAGE)/, 'garage', 'Garage'],
  [/^(?:ロフト|小屋裏部屋|LOFT)/, 'free', 'Loft'],
];
/** 名前のあとに続いてよい字：「〜コーナー」「〜室」など、番号、方角。「洗面台」「玄関ドア」「収納用建具」は部屋名ではない */
const AFTER = /^(?:コーナー|スペース|ルーム|エリア|室|所|場|庫)?[①-⑳0-9A-Z()東西南北・\-_.]*$/, JO = /(\d+(?:\.\d+)?)(?:帖|畳|J)/;

/** 広さやかっこ書きを外した名前（「和室(6帖)」「6帖洋室」「LDK(吹抜)」「1616UB」）。全体がかっこの「(主寝室)」は、室外機の行き先などの注記なのでそのまま */
const tidy = (s) => s.replace(/^([^()]+)\([^()]*\)$/, '$1').replace(/^\d+(?:\.\d+)?(?:帖|畳)(?:の)?(.)/, '$1').replace(/^(\D+)\d+(?:\.\d+)?(?:帖|畳)$/, '$1').replace(/^\d{4}(UB|ユニットバス)/i, '$1').replace(/([^\x00-\x7f])[・･]([^\x00-\x7f])/g, '$1$2');

/** 部屋の名前なら { kind, en, ja, jo }、ちがえば null */
export function roomName(raw) {
  const n = norm(raw); if (!n || n.length > 20) return null;
  const t = tidy(n), s = t.toUpperCase(); if (s.length > 15) return null;
  for (const [re, kind, en] of ROOMS) {
    const m = s.match(re); if (!m) continue;
    const rest = s.slice(m[0].length); if (rest.length > 6 || !AFTER.test(rest)) continue;
    const no = (raw.normalize('NFC').match(/[①-⑳]/) || [''])[0], jo = n.match(JO), o = { kind, en: en ? en + (no ? ' ' + no : '') : '', ja: t, no };
    if (jo) o.jo = +jo[1]; return o;
  }
  return null;
}

/** 床の仕上げの言葉 → 材料 */
export function floorOf(s) {
  const t = norm(s);
  if (/畳|タタミ/.test(t)) return 'tatami';
  if (/同仕様|同材|同じ/.test(t)) return 'same';
  if (/フロアタイル|FT|クッションフロア|CF|塩ビ|リノリウム/i.test(t)) return 'vinyl';
  if (/モルタル|コンクリ|金鏝|刷毛|洗い出し|洗出/.test(t)) return 'concrete';
  if (/タイル|石|モザイク/.test(t)) return 'tile';
  if (/カーペット|絨毯/.test(t)) return 'carpet';
  if (/フロ[ーア]|フローリング|オーク|メープル|パイン|ナラ|楢|栗|チーク|杉|桧|ウォル|ライブ|タフトップ|ラスティック|無垢|張|ウッド|合板/.test(t)) return 'wood';
  return null;
}

/** 種類ごとの、何も書いていないときの床 */
export const DEFAULT_FLOOR = {
  porch: 'tile', entrance: 'tile', shoes: 'tile', doma: 'concrete', hall: 'wood', corridor: 'wood', ldk: 'wood', ld: 'wood', living: 'wood', dining: 'wood', kitchen: 'wood',
  tatami: 'tatami', bed: 'wood', kids: 'wood', room: 'wood', free: 'wood', study: 'wood', nook: 'wood', sunroom: 'wood', wc: 'vinyl', bath: 'bath', utility: 'vinyl', sanitary: 'vinyl',
  wic: 'wood', pantry: 'wood', closet: 'plain', storage: 'wood', stairs: 'stairs', void: 'void', deck: 'deck', terrace: 'tile', balcony: 'tile', garden: 'grass', garage: 'concrete', other: 'plain',
};
export const OUTDOOR = new Set(['porch', 'deck', 'terrace', 'balcony', 'garden', 'garage']);
