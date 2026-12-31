// photos.js — 実車写真とクレジット（Wikimedia Commons）
const C0 = 'https://creativecommons.org/publicdomain/zero/1.0/deed.ja', SA = 'https://creativecommons.org/licenses/by-sa/4.0/deed.ja', BY = 'https://creativecommons.org/licenses/by/4.0/deed.ja', W = 'https://commons.wikimedia.org/wiki/File:';
export const PHOTOS = [
  { f: 'gsr-front.jpg', alt: 'オレンジのトライトンGSRを前ななめから見た写真', cap: '標準のGSR、ヤマブキオレンジ。黒い前バンパーと、暗いチタン色の枠が目印。', by: 'Oq10pass', lic: 'CC0', licurl: C0, page: W + 'Mitsubishi_Triton_Double_Cab_GSR_%2724_(1).jpg' },
  { f: 'gsr-rear.jpg', alt: 'オレンジのトライトンGSRを後ろななめから見た写真', cap: '後ろ姿。窓の後ろの黒い枠がスタイリングバーで、改良後は無くなった部分。', by: 'Oq10pass', lic: 'CC0', licurl: C0, page: W + 'Mitsubishi_Triton_Double_Cab_GSR_%2724_(2).jpg' },
  { f: 'package.jpg', alt: '黒い用品を付けたオレンジのトライトンの後ろ姿', cap: '張り出し型のモール、ドア下の黒い板、給油口の飾りを付けた例。', by: 'Tokumeigakarinoaoshima', lic: 'CC0', licurl: C0, page: W + 'Mitsubishi_TRITON_GSR_(3DF-LC2T)_rear.jpg' },
  { f: 'white-wheels.jpg', alt: '黒い5本スポークのホイールを履いた白いトライトン', cap: '白のGSRに社外ホイール（BRADLEY V）を履いた例。', by: 'Tokumeigakarinoaoshima', lic: 'CC BY-SA 4.0', licurl: SA, page: W + 'Mitsubishi_TRITON_GSR_(3DF-LC2T-JLPRD)_with_BRADLEY_V_wheel.jpg' },
  { f: 'camp.jpg', alt: 'ルーフテントを開いたオレンジのトライトン', cap: 'ルーフテントとフロントバーを付けたautoflagsの展示車（大阪オートメッセ2025）。', by: 'Tokumeigakarinoaoshima', lic: 'CC0', licurl: C0, page: W + 'Osaka_Auto_Messe_2025_(100)_-_Mitsubishi_TRITON_GSR_(3DF-LC2T-JLPRD)_tuned_by_autoflags.jpg' },
  { f: 'carrier.jpg', alt: '屋根に荷物箱を載せた白いトライトンの後ろ姿', cap: '屋根にキャリアを載せたCOLT SPEEDの展示車。', by: 'Tokumeigakarinoaoshima', lic: 'CC BY-SA 4.0', licurl: SA, page: W + 'The_rearview_of_Mitsubishi_TRITON_GSR_(3DF-LC2T-JLPRD)_tuned_by_COLT_SPEED.jpg' },
  { f: 'cockpit.jpg', alt: 'トライトンの運転席まわり', cap: '運転席まわり。改良後は、中央のコンソールとドアハンドルまわりがダークチタン色になる。', by: 'Oq10pass', lic: 'CC0', licurl: C0, page: W + 'Mitsubishi_Triton_Double_Cab_GSR_%2724_(3).jpg' },
  { f: 'seats.jpg', alt: 'トライトンの前席', cap: '前席。GSRは革のシートにオレンジの縫い目。', by: 'Oq10pass', lic: 'CC0', licurl: C0, page: W + 'Mitsubishi_Triton_Double_Cab_GSR_%2724_(4).jpg' },
];
export const RIVAL_PHOTOS = {
  hilux: { f: 'hilux.jpg', alt: '9代目ハイラックスを前ななめから見た写真', by: 'Aos.1905', lic: 'CC BY 4.0', licurl: BY, page: W + 'Toyota_Hilux_Z_Adventure_(9th_generation)_(front_three-quarter_view)_in_Osaka,_Japan.jpg' },
  pajero: { f: 'pajero.jpg', alt: '新型パジェロを前ななめから見た写真（タイ仕様）', by: 'Chanokchon', lic: 'CC BY-SA 4.0', licurl: SA, page: W + '2026_Mitsubishi_Pajero_2.4_GSR.jpg' },
  gladiator: { f: 'gladiator.jpg', alt: '黒いジープ・グラディエーターを前ななめから見た写真（英国の車両）', by: 'Calreyn88', lic: 'CC BY-SA 4.0', licurl: SA, page: W + '2021_Jeep_Gladiator_Mojave.jpg' },
};
