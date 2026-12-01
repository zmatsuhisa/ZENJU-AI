"""VOICEVOX（玄野武宏・ノーマル）で文を読み上げて wav にする。

使い方: <VOICEVOX を入れた python> video/tts_voicevox.py <速さ> <一覧.tsv>
  一覧.tsv は「出力.wav<TAB>読み上げる文」を1行ずつ。
  環境変数 VOICEVOX_DIR に、次の3つを置いたフォルダを指定する（README の「動画の作り直し方」参照）
    voicevox_onnxruntime-linux-x64-1.17.3/lib/libvoicevox_onnxruntime.so.1.17.3
    open_jtalk_dic_utf_8-1.11/
    4.vvm（玄野武宏が入っている声のデータ）
"""
import os
import sys
from pathlib import Path

from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile

VV = Path(os.environ["VOICEVOX_DIR"])
STYLE = 11  # 玄野武宏 ノーマル

ort = Onnxruntime.load_once(filename=str(VV / "voicevox_onnxruntime-linux-x64-1.17.3/lib/libvoicevox_onnxruntime.so.1.17.3"))
syn = Synthesizer(ort, OpenJtalk(str(VV / "open_jtalk_dic_utf_8-1.11")))
with VoiceModelFile.open(str(VV / "4.vvm")) as m:
    syn.load_voice_model(m)

speed = float(sys.argv[1])
for line in Path(sys.argv[2]).read_text(encoding="utf-8").splitlines():
    if "\t" not in line:
        continue
    out, text = line.split("\t", 1)
    q = syn.create_audio_query(text, STYLE)
    q.speed_scale = speed
    q.pre_phoneme_length = 0.05
    q.post_phoneme_length = 0.15
    Path(out).write_bytes(syn.synthesis(q, STYLE))
