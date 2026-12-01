"""使い方動画の読み上げ（scenes.json の narr）を VOICEVOX で声にする。

使い方（VOICEVOX を起動しておく。http://127.0.0.1:50021 で待っている状態）:
    python tts_voicevox.py <出力フォルダ> [話者の番号=11] [速さ=1.12]
    例: python tts_voicevox.py out 11 1.12      … 玄野武宏（ノーマル）・速さ1.12
出力: <出力フォルダ>/voice/<動画の番号>_<字幕の順番>.wav
このあと record.cjs → build.cjs を動かすと、声の長さに合わせて画面を止め、声を重ねた動画になる。
VOICEVOX の決まりにより、動画には「VOICEVOX:玄野武宏」と表記する（build.cjs が入れる）。
標準のライブラリだけで動く（追加のインストールなし）。
"""
import json
import pathlib
import sys
import urllib.parse
import urllib.request

ENGINE = "http://127.0.0.1:50021"


def post(path, params, body=None):
    url = f"{ENGINE}{path}?{urllib.parse.urlencode(params)}"
    data = json.dumps(body).encode("utf-8") if body is not None else b""
    req = urllib.request.Request(url, data=data, method="POST", headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def main():
    out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "out")
    speaker = int(sys.argv[2]) if len(sys.argv) > 2 else 11
    speed = float(sys.argv[3]) if len(sys.argv) > 3 else 1.12
    scenes = json.loads((pathlib.Path(__file__).parent / "scenes.json").read_text(encoding="utf-8"))
    voice = out / "voice"
    voice.mkdir(parents=True, exist_ok=True)
    for v in scenes["videos"]:
        for i, s in enumerate(v["steps"]):
            q = json.loads(post("/audio_query", {"text": s["narr"], "speaker": speaker}))
            q["speedScale"] = speed
            q["prePhonemeLength"] = 0.05
            q["postPhonemeLength"] = 0.1
            wav = post("/synthesis", {"speaker": speaker}, q)
            f = voice / f"{v['id']}_{i}.wav"
            f.write_bytes(wav)
            print(f, len(wav) // 1024, "KB")


if __name__ == "__main__":
    main()
