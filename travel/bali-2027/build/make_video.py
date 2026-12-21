"""旅のしおり① 王道バリ のイメージ動画をFFmpegで作る。
python3 make_video.py → ../bali-plan-a.mp4
- 写真: ケンバーンズ（ゆっくりズーム・パン）
- 動画: 現地のCC素材から場面を切り出し
- 切り替え: xfade（120BPMの拍に合わせる）
- BGM: gamelan.py で合成
"""
import os, subprocess, json, math

HERE = os.path.dirname(os.path.abspath(__file__))
IMG = os.path.join(HERE, '..', 'img')
VID = os.path.join(HERE, 'video')
TMP = os.path.join(HERE, 'tmp'); os.makedirs(TMP, exist_ok=True)
FONT_B = os.path.join(HERE, 'fonts', 'ZenMaruGothic-Bold.ttf')
FONT_K = os.path.join(HERE, 'fonts', 'ZenMaruGothic-Black.ttf')
W, H, FPS = 1280, 720, 30
BEAT, T = 0.5, 0.4   # 1拍0.5秒、切り替え0.4秒
SRC = {'travel': 'travel.webm', 'bali2014': 'bali2014.mov', 'surf_ulu': 'surf_ulu.mov', 'beach': 'beach.mp4', 'moto': 'moto.avi', 'ubudwalk': 'ubudwalk.mp4'}

DAY = {
    'd1': ('DAY 1', '2.16 Tue  岐阜からバリへ'),
    'd2': ('DAY 2', '2.17 Wed  海と断崖の南部'),
    'd3': ('DAY 3', '2.18 Thu  聖なる泉と棚田'),
    'd4': ('DAY 4', '2.19 Fri  ウブドの暮らし'),
    'd5': ('DAY 5', '2.20 Sat  また来るね'),
}
# (種類, 素材, 開始, 終了, 拍数, ラベル, 速度)
S = [
    ('v', 'travel', 159.85, 161.0, 4, 'title', 1),
    ('p', 'centrair', 0, 0, 4, 'd1', 0),
    ('v', 'travel', 168.3, 170.05, 3, None, 1),
    ('p', 'dps', 0, 0, 3, 'デンパサール空港', 1),
    ('v', 'travel', 11.85, 13.25, 3, None, 1),
    ('v', 'travel', 20.85, 21.55, 2, None, 1),
    ('v', 'bali2014', 0.5, 6.5, 4, 'd2', 1),
    ('p', 'seminyak', 0, 0, 3, 'スミニャック', 2),
    ('v', 'travel', 51.0, 53.0, 3, None, 1),
    ('v', 'surf_ulu', 0, 8.5, 4, '断崖の海', 1),
    ('p', 'uluwatu', 0, 0, 4, 'ウルワツ寺院', 3),
    ('v', 'travel', 114.95, 115.7, 2, None, 1),
    ('v', 'travel', 115.75, 116.9, 2, None, 1),
    ('p', 'kecak', 0, 0, 4, 'ケチャダンス', 0),
    ('v', 'beach', 17, 27, 6, '夕暮れのビーチ', 1),
    ('v', 'moto', 16, 26, 4, 'd3', 2),
    ('p', 'tirta', 0, 0, 3, 'ティルタ・エンプル', 1),
    ('v', 'travel', 83.2, 85.35, 3, None, 1),
    ('v', 'travel', 82.2, 83.1, 2, None, 1),
    ('p', 'cover', 0, 0, 4, 'テガララン棚田', 3),
    ('v', 'travel', 85.45, 86.15, 2, None, 1),
    ('p', 'ubud', 0, 0, 3, 'モンキーフォレスト', 0),
    ('v', 'travel', 111.85, 112.85, 2, None, 1),
    ('p', 'palace', 0, 0, 3, 'ウブド王宮', 2),
    ('p', 'legong', 0, 0, 3, 'レゴンダンス', 0),
    ('v', 'travel', 101.75, 103.55, 3, 'd4', 1),
    ('p', 'market', 0, 0, 3, 'ウブドの町', 1),
    ('p', 'cooking', 0, 0, 3, 'バリ料理教室', 0),
    ('v', 'travel', 72.65, 73.95, 2, None, 1),
    ('p', 'bebek', 0, 0, 3, 'ベベッ（アヒル料理）', 2),
    ('v', 'travel', 26.55, 28.2, 3, None, 1),
    ('v', 'travel', 28.25, 29.35, 2, None, 1),
    ('v', 'travel', 58.05, 59.2, 2, 'd5', 1),
    ('v', 'travel', 61.05, 62.3, 2, None, 1),
    ('p', 'tanahlot', 0, 0, 4, 'タナロット寺院', 3),
    ('v', 'travel', 170.15, 171.75, 3, None, 1),
    ('p', 'cover', 0, 0, 8, 'end', 1),
]
TRANS = ['fade', 'smoothleft', 'circleopen', 'slideleft', 'dissolve', 'wiperight', 'circlecrop', 'smoothup', 'radial', 'smoothdown', 'slideup', 'diagtl']

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode: print(' '.join(cmd)); print(r.stderr[-3000:]); raise SystemExit(1)

def tf(text, name):
    p = os.path.join(TMP, name + '.txt')
    open(p, 'w', encoding='utf-8').write(text)
    return p.replace(':', r'\:')

def overlay(label, i, dur):
    """ラベル用 drawtext フィルタ（なければ空）"""
    if not label: return ''
    a = f"alpha='min(1,t/0.35)*min(1,({dur}-t)/0.3)'"
    if label == 'title':
        return (f",drawtext=fontfile={FONT_K}:textfile={tf('BALI', f't{i}a')}:fontsize=200:fontcolor=white:x=(w-tw)/2:y=(h-th)/2-50:shadowcolor=black@0.5:shadowx=0:shadowy=4:{a}"
                f",drawtext=fontfile={FONT_B}:textfile={tf('2027.2.16 – 2.20   王道バリ 4泊5日', f't{i}b')}:fontsize=38:fontcolor=white:x=(w-tw)/2:y=h/2+90:shadowcolor=black@0.6:shadowy=2:{a}")
    if label == 'end':
        return (f",drawtext=fontfile={FONT_K}:textfile={tf('Sampai jumpa, BALI', f't{i}a')}:fontsize=84:fontcolor=white:x=(w-tw)/2:y=(h-th)/2-30:shadowcolor=black@0.6:shadowy=4:alpha='min(1,max(0,(t-0.6)/0.8))'"
                f",drawtext=fontfile={FONT_B}:textfile={tf('またね、バリ。  岐阜から4人で', f't{i}b')}:fontsize=34:fontcolor=#ffd166:x=(w-tw)/2:y=h/2+60:shadowcolor=black@0.6:shadowy=2:alpha='min(1,max(0,(t-1.2)/0.8))'")
    if label in DAY:
        big, small = DAY[label]
        return (f",drawbox=x=0:y=h-150:w=iw:h=150:color=black@0.28:t=fill"
                f",drawtext=fontfile={FONT_K}:textfile={tf(big, f't{i}a')}:fontsize=64:fontcolor=#ffd166:x=56:y=h-132:{a}"
                f",drawtext=fontfile={FONT_B}:textfile={tf(small, f't{i}b')}:fontsize=32:fontcolor=white:x=60:y=h-58:{a}")
    return f",drawtext=fontfile={FONT_B}:textfile={tf(label, f't{i}a')}:fontsize=30:fontcolor=white:x=48:y=h-80:box=1:boxcolor=black@0.38:boxborderw=14:{a}"

GRADE = "eq=saturation=1.12:contrast=1.04,vignette=PI/5"
durs = []
for i, (kind, src, a, b, beats, label, mode) in enumerate(S):
    dur = beats * BEAT + T
    durs.append(dur)
    out = os.path.join(TMP, f'{i:02d}.mp4')
    fr = int(round(dur * FPS))
    if kind == 'p':
        img = os.path.join(IMG, src + '.jpg')
        z = {0: "1.0+0.12*on/{F}", 1: "1.12-0.12*on/{F}", 2: "1.12", 3: "1.12"}[mode].format(F=fr)
        x = {0: "iw/2-(iw/zoom/2)", 1: "iw/2-(iw/zoom/2)", 2: "(iw-iw/zoom)*on/{F}", 3: "(iw-iw/zoom)*(1-on/{F})"}[mode].format(F=fr)
        vf = (f"scale=2560:1440:force_original_aspect_ratio=increase,crop=2560:1440,"
              f"zoompan=z='{z}':x='{x}':y='ih/2-(ih/zoom/2)':d={fr}:s={W}x{H}:fps={FPS},{GRADE},setsar=1,format=yuv420p" + overlay(label, i, dur))
        run(['ffmpeg', '-v', 'error', '-y', '-i', img, '-vf', vf, '-frames:v', str(fr), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', out])
    else:
        speed = mode or 1
        need = dur * speed
        seg = b - a
        if seg < need: speed = max(0.6, seg / dur); need = dur * speed
        start = a + max(0, (seg - need) / 2)
        vf = (f"setpts=(PTS-STARTPTS)/{speed},fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},{GRADE},setsar=1,format=yuv420p" + overlay(label, i, dur))
        run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{start:.3f}', '-t', f'{need + 0.2:.3f}', '-i', os.path.join(VID, SRC[src]), '-an', '-vf', vf,
             '-frames:v', str(fr), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', out])
    print(i, kind, src, f'{dur:.1f}s', flush=True)

# 切り替えでつなぐ
total = sum(durs) - T * (len(durs) - 1)
inputs, fc, prev, off = [], [], '0:v', 0.0
for i in range(len(S)):
    inputs += ['-i', os.path.join(TMP, f'{i:02d}.mp4')]
for i in range(1, len(S)):
    off += durs[i - 1] - T
    tr = 'fadewhite' if S[i][5] in DAY else ('fadeblack' if S[i][5] == 'end' else TRANS[i % len(TRANS)])
    lab = f'x{i}'
    fc.append(f'[{prev}][{i}:v]xfade=transition={tr}:duration={T}:offset={off:.3f}[{lab}]')
    prev = lab
fc.append(f'[{prev}]fade=t=out:st={total - 1.2:.3f}:d=1.2[vout]')
wav = os.path.join(TMP, 'bgm.wav')
run(['python3', os.path.join(HERE, 'gamelan.py'), f'{total:.3f}', wav])
outp = os.path.join(HERE, '..', 'bali-plan-a.mp4')
run(['ffmpeg', '-v', 'error', '-y', *inputs, '-i', wav, '-filter_complex', ';'.join(fc), '-map', '[vout]', '-map', f'{len(S)}:a',
     '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', outp])
print('done', outp, f'{total:.1f}s')
