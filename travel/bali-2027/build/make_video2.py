"""王道バリ ツアー紹介動画 v2（旅行会社のプロモ動画の型に沿って再構成）
構成: フック（見せ場の連打）→ タイトルドロップ → 地図で出発 → 各日（地図→体験→一言コピー）→ 食の3分割 → 夕日 → 振り返り連打 → 価格と行動喚起
python3 make_video2.py → ../bali-plan-a-v2.mp4
"""
import os, subprocess, json, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
IMG = os.path.join(HERE, '..', 'img'); VID = os.path.join(HERE, 'video')
TMP = os.path.join(HERE, 'tmp2'); os.makedirs(TMP, exist_ok=True)
FB = os.path.join(HERE, 'fonts', 'ZenMaruGothic-Bold.ttf'); FK = os.path.join(HERE, 'fonts', 'ZenMaruGothic-Black.ttf')
W, H, FPS, BEAT = 1280, 720, 30, 0.5
SRC = {'travel': 'travel.webm', 'bali2014': 'bali2014.mov', 'surf': 'surf_ulu.mov', 'beach': 'beach.mp4', 'moto': 'moto.avi'}
TEAL, SUN, INK = (11, 122, 117), (255, 209, 102), (19, 32, 31)
GRADE = "eq=saturation=1.22:contrast=1.06:brightness=0.02,colorbalance=rs=0.04:bs=-0.03:rm=0.03,vignette=PI/6"

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode: print(' '.join(map(str, cmd))[:600]); print(r.stderr[-2500:]); raise SystemExit(1)
def txtfile(s, name):
    p = os.path.join(TMP, name + '.txt'); open(p, 'w', encoding='utf-8').write(s); return p

# ---------- 文字（キネティック） ----------
def kin(texts, uid):
    """texts: [(文字, 開始秒, 終了秒, スタイル)] → drawtext 連結"""
    out = ''
    for j, (s, a, b, st) in enumerate(texts):
        f = txtfile(s, f'{uid}_{j}')
        al = f"alpha='min(1,max(0,(t-{a})/0.18))*min(1,max(0,({b}-t)/0.15))'"
        rise = f"(1-min(1,max(0,(t-{a})/0.28)))"
        en = f"enable='between(t,{a},{b})'"
        if st == 'big':      # 画面中央の大きな一言
            out += f",drawtext=fontfile={FK}:textfile={f}:fontsize=120:fontcolor=white:borderw=0:shadowcolor=black@0.55:shadowx=0:shadowy=6:x=(w-tw)/2:y='(h-th)/2+60*{rise}*{rise}':{al}:{en}"
        elif st == 'sticker':  # 黄色いステッカー風（左下）
            out += f",drawtext=fontfile={FK}:textfile={f}:fontsize=58:fontcolor=0x13201f:box=1:boxcolor=0xffd166@0.96:boxborderw=18:x='60-500*{rise}*{rise}*{rise}':y=h-150:{al}:{en}"
        elif st == 'sub':    # 小さめ白文字（中央下）
            out += f",drawtext=fontfile={FB}:textfile={f}:fontsize=40:fontcolor=white:shadowcolor=black@0.6:shadowy=3:x=(w-tw)/2:y='h/2+110+30*{rise}':{al}:{en}"
        elif st == 'title':  # BALI
            out += f",drawtext=fontfile={FK}:textfile={f}:fontsize='if(lt(t-{a}\,0.18)\,420-(t-{a})*1300\,186)':fontcolor=white:shadowcolor=black@0.5:shadowy=6:x=(w-tw)/2:y=(h-th)/2-60:{al}:{en}"
        elif st == 'price':
            out += f",drawtext=fontfile={FK}:textfile={f}:fontsize=110:fontcolor=0xffd166:shadowcolor=black@0.6:shadowy=5:x=(w-tw)/2:y='h/2-40+50*{rise}*{rise}':{al}:{en}"
        elif st == 'small':
            out += f",drawtext=fontfile={FB}:textfile={f}:fontsize=46:fontcolor=white:shadowcolor=black@0.6:shadowy=3:x=(w-tw)/2:y='h/2-150+20*{rise}':{al}:{en}"
        elif st == 'cta':
            out += f",drawtext=fontfile={FK}:textfile={f}:fontsize=64:fontcolor=0x13201f:box=1:boxcolor=white@0.95:boxborderw=22:x=(w-tw)/2:y='h/2+120+40*{rise}*{rise}':{al}:{en}"
    return out

# ---------- 素材クリップ ----------
def photo(name, dur, out, mode='in', texts=(), dim=0):
    fr = int(round(dur * FPS))
    z = {'in': f"1.0+0.10*on/{fr}", 'out': f"1.12-0.12*on/{fr}", 'punch': f"1.0+0.22*pow(1-on/{fr},3)", 'pan': "1.14", 'panr': "1.14"}[mode]
    x = {'pan': f"(iw-iw/zoom)*on/{fr}", 'panr': f"(iw-iw/zoom)*(1-on/{fr})"}.get(mode, "iw/2-(iw/zoom/2)")
    vf = (f"scale=2560:1440:force_original_aspect_ratio=increase,crop=2560:1440,zoompan=z='{z}':x='{x}':y='ih/2-(ih/zoom/2)':d={fr}:s={W}x{H}:fps={FPS},"
          f"{GRADE},setsar=1,format=yuv420p" + (f',drawbox=x=0:y=0:w=iw:h=ih:color=black@{dim}:t=fill' if dim else '') + kin(texts, os.path.basename(out)))
    run(['ffmpeg', '-v', 'error', '-y', '-i', os.path.join(IMG, name + '.jpg'), '-vf', vf, '-frames:v', str(fr), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', out])

def video(src, a, dur, out, speed=1.0, texts=(), punch=False):
    fr = int(round(dur * FPS))
    zoom = f",scale=w='trunc({W}*(1+0.15*pow(max(0,1-t/0.35),2))/2)*2':h=-2:eval=frame,crop={W}:{H}" if punch else ''
    vf = (f"setpts=(PTS-STARTPTS)/{speed},fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}{zoom},{GRADE},setsar=1,format=yuv420p" + kin(texts, os.path.basename(out)))
    run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{a:.3f}', '-t', f'{dur * speed + .3:.3f}', '-i', os.path.join(VID, SRC[src]), '-an', '-vf', vf,
         '-frames:v', str(fr), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', out])

def pipe_frames(frames_fn, n, out, texts=()):
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                          '-vf', 'format=yuv420p' + kin(texts, os.path.basename(out)), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', out], stdin=subprocess.PIPE)
    for i in range(n): p.stdin.write(frames_fn(i).tobytes())
    p.stdin.close(); p.wait()

def ease(x): x = max(0, min(1, x)); return 1 - (1 - x) ** 3
def pop(x):  # 少し行き過ぎて戻る
    x = max(0, min(1, x)); return 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2 if x > 0 else 0

PTS = json.load(open(os.path.join(TMP, 'mappts.json')))
def mapanim(key, order, labels, dur, out, tag, sub, flight=False, color=TEAL):
    base = Image.open(os.path.join(TMP, f'map_{key}.png')).convert('RGB')
    pts = [PTS[key][k] for k in order]
    # 経路（飛行機は弧、車は直線）を細かい点列に
    path, marks = [], [0]
    for i in range(len(pts) - 1):
        (x0, y0), (x1, y1) = pts[i], pts[i + 1]
        if flight:
            cx, cy = (x0 + x1) / 2 - (y1 - y0) * .25, (y0 + y1) / 2 + (x1 - x0) * .25
            seg = [((1 - s) ** 2 * x0 + 2 * (1 - s) * s * cx + s * s * x1, (1 - s) ** 2 * y0 + 2 * (1 - s) * s * cy + s * s * y1) for s in [k / 60 for k in range(61)]]
        else:
            seg = [(x0 + (x1 - x0) * k / 30, y0 + (y1 - y0) * k / 30) for k in range(31)]
        path += seg if not path else seg[1:]
        marks.append(len(path) - 1)
    fT, fs, fl = ImageFont.truetype(FK, 64), ImageFont.truetype(FB, 30), ImageFont.truetype(FK, 30)
    n = int(round(dur * FPS)); travel = .68
    def frame(i):
        t = i / FPS; z = 1 + .06 * t / dur
        img = base.resize((int(W * z), int(H * z)), Image.LANCZOS)
        ox, oy = (img.width - W) / 2, (img.height - H) / 2
        img = img.crop((ox, oy, ox + W, oy + H)); d = ImageDraw.Draw(img)
        T = lambda p: ((p[0] - W / 2) * z + W / 2, (p[1] - H / 2) * z + H / 2)
        prog = ease(t / (dur * travel)) * (len(path) - 1)
        k = int(prog); seen = [T(p) for p in path[:k + 1]]
        if len(seen) > 1:
            if flight:
                for j in range(0, len(seen) - 1, 2): d.line([seen[j], seen[j + 1]], fill=(255, 255, 255), width=7)
            else:
                d.line(seen, fill=(255, 255, 255), width=16, joint='curve'); d.line(seen, fill=color, width=9, joint='curve')
        # ピン
        for j, m in enumerate(marks):
            if prog + 1e-6 >= m:
                tr = (prog - m) / FPS if False else 0
                start = (dur * travel) * (m / (len(path) - 1)) if len(path) > 1 else 0
                s = pop((t - start) / .3)
                x, y = T(pts[j]); r = 16 * s
                if r > 0:
                    d.ellipse([x - r - 5, y - r - 5, x + r + 5, y + r + 5], fill=(255, 255, 255))
                    d.ellipse([x - r, y - r, x + r, y + r], fill=SUN if j in (0, len(marks) - 1) else color)
                    if s > .6:
                        lab = labels[j]; tw = d.textlength(lab, font=fl)
                        bx = x + 28 if x + 28 + tw + 30 < W else x - 28 - tw - 30
                        d.rounded_rectangle([bx, y - 25, bx + tw + 30, y + 25], 25, fill=(255, 255, 255))
                        d.text((bx + 15, y - 19), lab, font=fl, fill=INK)
        # 先頭（飛行機 or 車）
        if k < len(path) - 1 or t < dur * travel:
            hx, hy = T(path[min(k + 1, len(path) - 1)]); px, py = T(path[k])
            ang = math.atan2(hy - py, hx - px)
            if flight:
                sh = [(22, 0), (-14, 12), (-8, 0), (-14, -12)]
                poly = [(hx + a * math.cos(ang) - b * math.sin(ang), hy + a * math.sin(ang) + b * math.cos(ang)) for a, b in sh]
                d.polygon(poly, fill=(255, 255, 255), outline=INK)
            else:
                d.ellipse([hx - 12, hy - 12, hx + 12, hy + 12], fill=(255, 255, 255), outline=color, width=5)
        # 左上のタグ（スライドイン）
        sx = -500 * (1 - ease(t / .45))
        tw = max(d.textlength(tag, font=fT), d.textlength(sub, font=fs)) + 60
        d.rounded_rectangle([40 + sx, 36, 40 + sx + tw, 166], 22, fill=INK)
        d.text((70 + sx, 44), tag, font=fT, fill=SUN); d.text((72 + sx, 118), sub, font=fs, fill=(255, 255, 255))
        return img
    pipe_frames(frame, n, out)

def split3(names, dur, out, texts=()):
    ims = []
    for nm in names:
        im = Image.open(os.path.join(IMG, nm + '.jpg')).convert('RGB')
        pw = W // 3 + 2; s = max(pw * 1.15 / im.width, H * 1.15 / im.height)
        im = im.resize((int(im.width * s), int(im.height * s)), Image.LANCZOS); ims.append(im)
    n = int(round(dur * FPS))
    def frame(i):
        t = i / FPS; can = Image.new('RGB', (W, H), INK)
        for j, im in enumerate(ims):
            pw = W // 3 + 2; z = 1 + .06 * t / dur
            sm = im.resize((int(im.width * z / 1.0), int(im.height * z / 1.0)))
            cx, cy = (sm.width - pw) / 2, (sm.height - H) / 2
            tile = sm.crop((int(cx), int(cy), int(cx) + pw, int(cy) + H))
            off = int(H * (1 - ease((t - j * .15) / .4)))
            can.paste(tile, (j * (W // 3), off if j % 2 == 0 else -off))
        d = ImageDraw.Draw(can)
        for j in (1, 2): d.line([(j * W // 3, 0), (j * W // 3, H)], fill=(255, 255, 255), width=6)
        return can
    pipe_frames(frame, n, out, texts)

# ---------- タイムライン（拍数, 生成関数, 次への切り替え） ----------
B = lambda k: k * BEAT
CUT, WHIP, WHITE, CIRC, SLIDE, BLACK = ('fade', .04), ('smoothleft', .28), ('fadewhite', .3), ('circleopen', .4), ('slideup', .3), ('fadeblack', .5)
TL = [
    # フック：見せ場を拍ごとに連打
    (1, lambda d, o: photo('kecak', d, o, 'punch'), CUT, 'hook'),
    (1, lambda d, o: video('travel', 51.0, d, o, punch=True), CUT, None),
    (1, lambda d, o: video('travel', 26.6, d, o, punch=True), CUT, None),
    (1, lambda d, o: photo('uluwatu', d, o, 'punch'), CUT, None),
    (1, lambda d, o: video('travel', 61.1, d, o, punch=True), CUT, None),
    (1, lambda d, o: photo('tirta', d, o, 'punch'), CUT, None),
    (1, lambda d, o: photo('legong', d, o, 'punch'), CUT, None),
    (1, lambda d, o: video('surf', 1.0, d, o, punch=True), CUT, None),
    (4, lambda d, o: video('travel', 83.2, d, o, .8, [('5日間で、', .05, 1.0, 'big'), ('バリ、ぜんぶ。', 1.0, 2.2, 'big')]), WHITE, None),
    # タイトルドロップ
    (6, lambda d, o: video('travel', 159.9, d, o, .32, [('BALI', 0, 3.2, 'title'), ('2027.2.16 → 2.20　4人旅', .5, 3.2, 'sub')]), CIRC, 'drop'),
    # 地図で出発
    (8, lambda d, o: mapanim('flight', ['gifu', 'tpe', 'dps'], ['岐阜', '台北で乗継', 'バリ島'], d, o, 'DAY 1', '岐阜から、空の旅へ', flight=True), WHIP, 'chime'),
    (3, lambda d, o: video('travel', 168.3, d, o, .9), CUT, None),
    (3, lambda d, o: video('travel', 11.85, d, o, 1, [('ようこそ、バリへ！', .2, 1.5, 'sticker')]), CUT, None),
    (2, lambda d, o: video('travel', 20.85, d, o, .8), CIRC, None),
    # 2日目
    (6, lambda d, o: mapanim('day2', ['smv', 'ulu', 'jim'], ['スミニャック', 'ウルワツ寺院', 'ジンバラン'], d, o, 'DAY 2', '海と断崖の南部へ'), WHIP, None),
    (2, lambda d, o: photo('seminyak', d, o, 'pan'), CUT, 'wave'),
    (3, lambda d, o: video('bali2014', 2, d, o, 1, [('朝はビーチでのんびり', .2, 1.4, 'sticker')]), WHIP, 'wave'),
    (2, lambda d, o: video('travel', 51.0, d, o), CUT, 'wave'),
    (3, lambda d, o: video('surf', 0, d, o, 1, [('断崖。', .1, 1.4, 'big')]), SLIDE, 'wave'),
    (3, lambda d, o: photo('uluwatu', d, o, 'out'), CUT, None),
    (2, lambda d, o: video('travel', 114.95, d, o, .7), CUT, None),
    (3, lambda d, o: photo('kecak', d, o, 'in', [('夕日とケチャ。', .15, 1.4, 'big')]), WHIP, None),
    (4, lambda d, o: video('beach', 18, d, o, 1, [('夜は海辺でシーフード', .3, 1.9, 'sticker')]), CIRC, 'wave'),
    # 3日目
    (6, lambda d, o: mapanim('day3', ['smv', 'tirta', 'tegal', 'ubv'], ['スミニャック', 'ティルタ・エンプル', 'テガララン', 'ウブド'], d, o, 'DAY 3', '聖なる泉と棚田、ウブドへ'), WHIP, None),
    (4, lambda d, o: video('moto', 18, d, o, 3.0, [('田舎道をドライブ！', .2, 1.9, 'sticker')]), CUT, None),
    (3, lambda d, o: photo('tirta', d, o, 'panr', [('聖なる泉で、沐浴。', .15, 1.4, 'big')]), WHIP, None),
    (3, lambda d, o: video('travel', 83.2, d, o, .7), CUT, None),
    (3, lambda d, o: photo('cover', d, o, 'in', [('棚田。', .15, 1.4, 'big')]), CUT, None),
    (2, lambda d, o: video('travel', 85.45, d, o, .7), SLIDE, None),
    (2, lambda d, o: photo('ubud', d, o, 'punch'), CUT, None),
    (2, lambda d, o: video('travel', 111.85, d, o, .8, [('おさるに注意！', .1, .95, 'sticker')]), WHIP, None),
    (2, lambda d, o: photo('palace', d, o, 'out'), CUT, None),
    (3, lambda d, o: photo('legong', d, o, 'in', [('夜は伝統舞踊。', .15, 1.4, 'big')]), CIRC, None),
    # 4日目
    (6, lambda d, o: split3(['market', 'cooking', 'bebek'], d, o, [('DAY 4', .1, 2.9, 'sticker'), ('食べて、', .6, 2.9, 'big')]), WHIP, None),
    (2, lambda d, o: video('travel', 72.65, d, o, .7, [('つくって、', .1, .95, 'big')]), CUT, None),
    (3, lambda d, o: video('travel', 26.55, d, o, 1, [('遊んで、', .1, 1.4, 'big')]), CUT, None),
    (2, lambda d, o: video('travel', 28.25, d, o, .7), WHIP, None),
    (3, lambda d, o: video('travel', 101.75, d, o, .8, [('めぐって。', .1, 1.4, 'big')]), WHITE, None),
    # ラストは夕日
    (2, lambda d, o: video('travel', 58.05, d, o, .7), CUT, 'wave'),
    (3, lambda d, o: photo('tanahlot', d, o, 'in', [('最後は、夕日。', .15, 1.4, 'big')]), CUT, 'wave'),
    (3, lambda d, o: video('travel', 170.15, d, o, .7), WHITE, None),
    # 振り返り連打（半拍ずつ）
    *[(.5, (lambda nm: (lambda d, o: photo(nm, d, o, 'punch')))(nm), CUT, None) for nm in ['kecak', 'cover', 'uluwatu', 'tirta', 'legong', 'bebek', 'seminyak', 'palace']],
    # 締め：価格と行動喚起
    (16, lambda d, o: photo('cover', d, o, 'in', [('5日間 ／ 4人で', .2, 7.6, 'small'), ('1人 約20万円', 1.0, 7.6, 'price'), ('さあ、バリへ行こう。', 2.5, 7.6, 'cta')], dim=0.38), None, 'outro'),
]

if __name__ == '__main__':
    eff = [k * BEAT for k, *_ in TL]
    durs = [eff[i] + (TL[i][2][1] if TL[i][2] else 0) for i in range(len(TL))]
    for i, (k, fn, tr, tag) in enumerate(TL):
        fn(durs[i], os.path.join(TMP, f'c{i:02d}.mp4')); print(i, f'{durs[i]:.2f}', flush=True)
    starts = [sum(eff[:i]) for i in range(len(TL))]
    total = sum(eff)
    # 映像をつなぐ
    inp, fc, prev = [], [], '0:v'
    for i in range(len(TL)): inp += ['-i', os.path.join(TMP, f'c{i:02d}.mp4')]
    for i in range(1, len(TL)):
        name, td = TL[i - 1][2]
        fc.append(f'[{prev}][{i}:v]xfade=transition={name}:duration={td}:offset={starts[i] :.3f}[v{i}]'); prev = f'v{i}'
    fc.append(f'[{prev}]fade=t=in:st=0:d=0.3,fade=t=out:st={total - 1.5:.3f}:d=1.5[vout]')
    # 音のきっかけ
    cue = {'length': total, 'whoosh': [], 'chime': [], 'waves': [], 'pop': []}
    for i, (k, fn, tr, tag) in enumerate(TL):
        if tag == 'drop': cue['drop'] = starts[i]
        if tag == 'outro': cue['outro'] = starts[i]
        if tag == 'chime': cue['chime'].append(starts[i] + .2)
        if tag == 'wave': cue['waves'].append([starts[i], starts[i] + eff[i] + .4])
        if tr and tr[0] in ('smoothleft', 'slideup', 'circleopen', 'fadewhite'): cue['whoosh'].append(starts[i] + eff[i])
    # 一言コピーの「ポン」
    for i, (k, fn, tr, tag) in enumerate(TL):
        pass
    json.dump(cue, open(os.path.join(TMP, 'cue.json'), 'w'))
    wav = os.path.join(TMP, 'bgm.wav')
    run(['python3', os.path.join(HERE, 'tropical.py'), os.path.join(TMP, 'cue.json'), wav])
    out = os.path.join(HERE, '..', 'bali-plan-a-v2.mp4')
    run(['ffmpeg', '-v', 'error', '-y', *inp, '-i', wav, '-filter_complex', ';'.join(fc), '-map', '[vout]', '-map', f'{len(TL)}:a',
         '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out])
    print('done', out, f'{total:.1f}s')
