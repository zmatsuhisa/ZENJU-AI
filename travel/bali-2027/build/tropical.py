"""明るいトロピカルポップ風BGM＋効果音をnumpyで合成する（オリジナル音源）。
python3 tropical.py cue.json out.wav
cue.json: {"length":秒, "drop":秒, "outro":秒, "whoosh":[秒...], "chime":[秒...], "waves":[[始,終]...], "pop":[秒...]}
118BPMではなく映像と合わせるため120BPM。コード進行 I–V–vi–IV（明るい長調）。
"""
import sys, json, wave
import numpy as np

SR = 44100
cue = json.load(open(sys.argv[1])); OUT = sys.argv[2]
L = cue['length']; DROP = cue.get('drop', 0); OUTRO = cue.get('outro', L)
BPM = 120; B = 60 / BPM
N = int(SR * (L + 2))
mus = np.zeros((N, 2)); sfx = np.zeros((N, 2))
rng = np.random.default_rng(3)

def lp(x, fc):  # 1次ローパス
    a = np.exp(-2 * np.pi * fc / SR); y = np.empty_like(x); s = 0.0
    for i in range(len(x)): s = (1 - a) * x[i] + a * s; y[i] = s
    return y
def hp(x, fc): return x - lp(x, fc)

def put(buf, sig, t, pan=0.0, gain=1.0):
    i = int(t * SR)
    if i >= N or i + len(sig) <= 0: return
    if i < 0: sig = sig[-i:]; i = 0
    sig = sig[: N - i] * gain
    buf[i:i + len(sig), 0] += sig * np.sqrt((1 - pan) / 2) * 1.41
    buf[i:i + len(sig), 1] += sig * np.sqrt((1 + pan) / 2) * 1.41

def tt(d): return np.arange(int(SR * d)) / SR
def env(t, a, d): return np.minimum(1, t / a) * np.exp(-t / d)
def mtof(m): return 440 * 2 ** ((m - 69) / 12)

# ---- 音色（あらかじめ作っておく） ----
t = tt(.35); KICK = np.sin(2 * np.pi * np.cumsum(50 + 110 * np.exp(-t * 28)) / SR) * env(t, .002, .12)
t = tt(.25); n = rng.standard_normal(len(t)); CLAP = hp(n, 900) * (np.exp(-t / .05) + .5 * np.exp(-np.maximum(0, t - .012) / .04) * (t > .012))
t = tt(.06); HAT = hp(rng.standard_normal(len(t)), 6000) * np.exp(-t / .015)
t = tt(.09); SHK = hp(rng.standard_normal(len(t)), 4000) * env(t, .01, .03)
def marimba(f, d=.45, a=.5):
    t = tt(d); return a * (np.sin(2 * np.pi * f * t) + .35 * np.sin(2 * np.pi * f * 4 * t) * np.exp(-t * 30)) * env(t, .002, .14)
def steel(f, d=.6, a=.5):  # スチールパン風（倍音は整数比で明るく）
    t = tt(d); s = np.sin(2 * np.pi * f * t) + .55 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t * 6) + .2 * np.sin(2 * np.pi * f * 3 * t) * np.exp(-t * 10)
    return a * s * env(t, .004, .22)
def bass(f, d=.22, a=.6):
    t = tt(d); s = np.sin(2 * np.pi * f * t) + .3 * np.sin(2 * np.pi * f * 2 * t)
    return a * s * np.minimum(1, t / .005) * np.exp(-t / .16)
def pad(fs, d, a=.08):
    t = tt(d); s = sum(np.sin(2 * np.pi * f * t + i) + .3 * np.sin(2 * np.pi * f * 1.003 * t) for i, f in enumerate(fs))
    return a * s * np.minimum(1, t / .3) * np.minimum(1, (d - t) / .4)

# コード（ルート, 和音）: C G Am F  （ハ長調）
CH = [(48, [60, 64, 67]), (43, [59, 62, 67]), (45, [60, 64, 69]), (41, [60, 65, 69])]
# 明るいメロディ（ペンタトニック C D E G A）。1小節=8分音符8つ、None=休み
MEL = [[76, None, 79, 76, 74, None, 72, 74], [76, None, 74, 72, 67, None, None, None],
       [72, None, 74, 76, 79, None, 81, 79], [76, None, 74, 76, 72, None, None, None]]
MEL2 = [[84, 81, 79, 81, 84, None, 86, 84], [81, 79, 76, 79, 81, None, None, None],
        [76, 79, 81, 84, 86, 84, 81, 79], [81, None, 79, 76, 79, None, None, None]]

bars = int(L / (4 * B)) + 2
for bar in range(bars):
    t0 = bar * 4 * B
    if t0 > L: break
    root, tri = CH[bar % 4]
    after = t0 >= DROP - 1e-6
    outro = t0 >= OUTRO
    energy = 0.55 if not after else 1.0
    if outro: energy = .5
    put(mus, pad([mtof(m) for m in tri], 4 * B + .3), t0, 0, 1.0)
    for k in range(8):  # 8分
        t = t0 + k * B / 2
        if t > L: break
        # マリンバの分散和音
        m = tri[[0, 1, 2, 1, 2, 1, 0, 1][k]] + 12
        put(mus, marimba(mtof(m), a=.22 * energy), t, -.35 + .1 * k / 8)
        # シェイカー（16分）
        put(mus, SHK, t, .5, .045 * energy); put(mus, SHK, t + B / 4, .5, .025 * energy)
        if after and not outro:
            if k % 2 == 1: put(mus, HAT, t, .2, .11)
            # トロピカルハウス風ベース（裏拍）
            if k in (1, 3, 4, 6): put(mus, bass(mtof(root + (12 if k == 4 else 0))), t, 0, .55)
        # メロディ（ドロップ後は高い音でハモる）
        mel = (MEL2 if (after and (bar // 4) % 2 == 1) else MEL)[bar % 4][k]
        if mel and (after or bar % 2 == 0):
            put(mus, steel(mtof(mel), a=.30), t, .25)
            if after: put(mus, steel(mtof(mel - 12), a=.12), t + .004, -.25)
    for k in range(4):  # 拍
        t = t0 + k * B
        if after and not outro: put(mus, KICK, t, 0, .9)
        elif not after and k % 2 == 0: put(mus, KICK, t, 0, .5)
        if (after and not outro or not after) and k in (1, 3): put(mus, CLAP, t, .1, .22 * energy)

# ドロップ前のライザー
if DROP > 1.2:
    t = tt(1.8); n = rng.standard_normal(len(t))
    sweep = np.concatenate([lp(n[i:i + 2205], 200 + 7000 * (i / len(t)) ** 2) for i in range(0, len(t), 2205)])[:len(t)]
    put(sfx, sweep * (t / 1.8) ** 2 * .35, DROP - 1.8)
    put(sfx, KICK * 1.3 + hp(rng.standard_normal(len(KICK)), 3000) * np.exp(-tt(.35) / .3)[:len(KICK)] * .3, DROP)

# 効果音
def whoosh(d=.45):
    t = tt(d); n = rng.standard_normal(len(t)); out = np.zeros_like(n); seg = 441
    for i in range(0, len(t), seg):
        x = i / len(t); fc = 300 + 5000 * np.sin(np.pi * x)
        out[i:i + seg] = hp(lp(n[i:i + seg], fc), fc * .3)
    return out * np.sin(np.pi * t / d) ** 2
WH = whoosh()
for w in cue.get('whoosh', []): put(sfx, WH, w - .22, rng.uniform(-.6, .6), .28)
for c in cue.get('chime', []):  # 機内アナウンス風「ポーン」
    t = tt(1.6); put(sfx, (np.sin(2 * np.pi * 1046 * t) * np.exp(-t / .5) + .4 * np.sin(2 * np.pi * 2093 * t) * np.exp(-t / .2)), c, 0, .22)
    put(sfx, (np.sin(2 * np.pi * 784 * t) * np.exp(-t / .6)), c + .45, 0, .22)
for p in cue.get('pop', []):  # 文字が出るときの「ポン」
    t = tt(.12); put(sfx, np.sin(2 * np.pi * (600 + 900 * np.exp(-t * 40)) * t) * np.exp(-t / .03), p, 0, .18)
for a, b in cue.get('waves', []):  # 波の音
    d = b - a; t = tt(d); n = lp(rng.standard_normal(len(t)), 900)
    sw = .5 + .5 * np.sin(2 * np.pi * t / 3.2 - 1.5)
    put(sfx, n * sw * np.minimum(1, t / .4) * np.minimum(1, (d - t) / .4) * 3.0, a, 0, .35)

# エコー少し
for d, g in [(.375, .18), (.75, .08)]:
    k = int(d * SR); mus[k:] += mus[:-k] * g
mix = mus / (np.max(np.abs(mus)) + 1e-9) * .8 + sfx / (np.max(np.abs(sfx)) + 1e-9) * .32
mix = mix[: int(SR * L)]
fo = int(SR * 2.0); mix[-fo:] *= np.linspace(1, 0, fo)[:, None]
pcm = (mix / np.max(np.abs(mix)) * .95 * 32767).astype('<i2')
with wave.open(OUT, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print('wav ok', L)
