"""ガムラン風BGMをnumpyで合成する（著作権フリーの自作音源）。
python3 gamelan.py 秒数 出力.wav
120BPM。鉄琴は倍音がずれた金属音、2台を少しずらして「オンバッ（うなり）」を出す。
"""
import sys, wave
import numpy as np

SR = 44100
L = float(sys.argv[1]); OUT = sys.argv[2]
BPM = 120; B = 60 / BPM
n = int(SR * (L + 3))
mixL = np.zeros(n); mixR = np.zeros(n)
rng = np.random.default_rng(7)

# バリのスレンドロ/ペロッグ風5音（Eb系 selisir 近似）
SCALE = np.array([311.1, 329.6, 370.0, 466.2, 493.9])
def note(i):  # i: 0..  音階番号→周波数（オクターブまたぎ）
    o, k = divmod(i, 5)
    return SCALE[k] * (2 ** o)

def metal(f, dur, amp, partials=((1, 1), (2.76, .45), (5.40, .22), (8.93, .1)), decay=3.0, detune=0.0):
    t = np.arange(int(SR * dur)) / SR
    s = np.zeros_like(t)
    for m, a in partials:
        s += a * np.sin(2 * np.pi * f * m * t + rng.random() * 6) * np.exp(-t * decay * (1 + m * .35))
        if detune:
            s += a * np.sin(2 * np.pi * (f * m + detune) * t) * np.exp(-t * decay * (1 + m * .35))
    att = np.minimum(1, t / 0.004)
    return s * att * amp

def add(sig, at, pan=0.0):
    i = int(at * SR)
    if i >= n: return
    sig = sig[: n - i]
    mixL[i:i + len(sig)] += sig * (1 - pan) / 2 * 2 ** .5
    mixR[i:i + len(sig)] += sig * (1 + pan) / 2 * 2 ** .5

def gong(at, amp=0.9):
    t = np.arange(int(SR * 7)) / SR
    f = 69.3
    wob = 1 + 0.004 * np.sin(2 * np.pi * 2.5 * t)
    s = (np.sin(2 * np.pi * f * t * wob) + .5 * np.sin(2 * np.pi * f * 2.01 * t) + .2 * np.sin(2 * np.pi * f * 2.93 * t)) * np.exp(-t * .55)
    s *= np.minimum(1, t / 0.03)
    add(s * amp, at)

def kajar(at, amp=.12):
    t = np.arange(int(SR * .12)) / SR
    s = (np.sin(2 * np.pi * 1150 * t) + .6 * np.sin(2 * np.pi * 2600 * t)) * np.exp(-t * 60)
    add(s * amp, at, .3)

def kendang(at, low=True, amp=.35):
    t = np.arange(int(SR * .25)) / SR
    if low:
        f = 95 * np.exp(-t * 8) + 60
        s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 18)
    else:
        s = (rng.standard_normal(len(t)) * .5 + np.sin(2 * np.pi * 420 * t)) * np.exp(-t * 45)
    add(s * amp, at, -.2)

# 8拍のメロディ（音階番号）。セクションごとに変える
MEL = [[2, 1, 2, 4, 3, 2, 1, 0], [1, 2, 3, 4, 6, 4, 3, 2], [4, 3, 1, 2, 3, 1, 0, 1], [2, 3, 4, 6, 7, 6, 4, 3]]
# コテカン（16分の掛け合い）: polos と sangsih が交互に埋める
POLOS = [0, None, 1, 0, None, 1, None, 0]
SANGSIH = [None, 2, None, None, 2, None, 3, None]

beats = int(L / B) + 1
for b in range(beats):
    t = b * B
    sec = (b // 16) % 4
    mel = MEL[sec]
    m = mel[b % 8]
    prog = min(1, t / (L * .25))           # だんだん盛り上がる
    fade = max(0, min(1, (L - t) / 6))     # 最後はフェード
    if b % 16 == 0: gong(t, .8 * max(fade, .3))
    if b % 4 == 0:  # ジェゴガン（低音）
        add(metal(note(m) / 4, 2.5, .35 * fade, decay=1.2, detune=3), t)
    # 中音の旋律（2台でうなり）
    add(metal(note(m) / 2, 1.4, .22 * fade, decay=2.2, detune=5.5), t, -.3)
    kajar(t, .10 * fade)
    if t > L * .12:  # コテカン
        for k in range(4):
            st = t + k * B / 4
            pi = POLOS[(b * 4 + k) % 8]; si = SANGSIH[(b * 4 + k) % 8]
            if pi is not None: add(metal(note(m + pi), .45, .11 * prog * fade, decay=7), st, -.6)
            if si is not None: add(metal(note(m + si), .45, .11 * prog * fade, decay=7, detune=6), st, .6)
    if t > L * .2:  # クンダン（太鼓）
        pat = [1, 0, 2, 0, 1, 2, 0, 2]
        for k in range(2):
            p = pat[(b * 2 + k) % 8]
            if p: kendang(t + k * B / 2, p == 1, (.3 if p == 1 else .16) * fade)

# 残響っぽさ（簡単なフィードバックディレイ）
for d, g in [(0.113, .25), (0.179, .18), (0.311, .12)]:
    k = int(d * SR)
    mixL[k:] += mixL[:-k] * g
    mixR[k:] += mixR[:-k] * g * 1.05
st = np.stack([mixL, mixR], 1)[: int(SR * L)]
fi = int(SR * 1.5)
st[:fi] *= np.linspace(0, 1, fi)[:, None]
st /= np.max(np.abs(st)) * 1.12
pcm = (st * 32767).astype('<i2')
with wave.open(OUT, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print('wav', OUT, L)
