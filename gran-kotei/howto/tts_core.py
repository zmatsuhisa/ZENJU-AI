"""使い方動画の読み上げを、VOICEVOX CORE（Python の voicevox_core）で直接声にする。VOICEVOX のアプリを起動できない場所（クラウドなど）用。

用意するもの（どれも VOICEVOX 公式の配布物）:
    pip install https://github.com/VOICEVOX/voicevox_core/releases/download/0.16.2/voicevox_core-0.16.2-cp310-abi3-manylinux_2_34_x86_64.whl
    <データのフォルダ>/4.vvm  … 玄野武宏が入った音声モデル（VOICEVOX/voicevox_vvm の Releases）
    <データのフォルダ>/voicevox_onnxruntime-linux-x64-1.17.3/  … VOICEVOX/onnxruntime-builder の Releases
    <データのフォルダ>/open_jtalk_dic_utf_8-1.11/  … 読み方の辞書（r9y9/open_jtalk の Releases）

使い方:
    python tts_core.py <出力フォルダ> <データのフォルダ> [話者の番号=11] [速さ=1.12]
出力は tts_voicevox.py と同じ <出力フォルダ>/voice/<動画の番号>_<字幕の順番>.wav。
玄野武宏の声を使うときは「VOICEVOX:玄野武宏」の表記が必要（build.cjs が動画の右下に入れる）。
"""
import json
import pathlib
import sys

from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile


def main():
    out = pathlib.Path(sys.argv[1])
    data = pathlib.Path(sys.argv[2])
    speaker = int(sys.argv[3]) if len(sys.argv) > 3 else 11
    speed = float(sys.argv[4]) if len(sys.argv) > 4 else 1.12
    so = next(data.glob("voicevox_onnxruntime-*/lib/libvoicevox_onnxruntime.so*"))
    syn = Synthesizer(Onnxruntime.load_once(filename=str(so)), OpenJtalk(str(next(data.glob("open_jtalk_dic_utf_8-*")))))
    with VoiceModelFile.open(str(data / "4.vvm")) as m:
        syn.load_voice_model(m)
    scenes = json.loads((pathlib.Path(__file__).parent / "scenes.json").read_text(encoding="utf-8"))
    voice = out / "voice"
    voice.mkdir(parents=True, exist_ok=True)
    for v in scenes["videos"]:
        for i, s in enumerate(v["steps"]):
            q = syn.create_audio_query(s["narr"], speaker)
            q.speed_scale = speed
            q.pre_phoneme_length = 0.05
            q.post_phoneme_length = 0.1
            f = voice / f"{v['id']}_{i}.wav"
            f.write_bytes(syn.synthesis(q, speaker))
            print(f.name, s["narr"])


if __name__ == "__main__":
    main()
