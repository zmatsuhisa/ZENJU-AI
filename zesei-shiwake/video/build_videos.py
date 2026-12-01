"""使い方動画（縦 1080×1920）を作り直す。

使い方:
  VOICEVOX_DIR=<声のデータのフォルダ> VOICEVOX_PY=<VOICEVOX を入れた python> \\
    python3 video/build_videos.py <作業フォルダ> [動画の番号 ...]

流れ: 1) サンプル写真を絵で作る → 2) 台本（scenes.json）の文を VOICEVOX で読み上げる
      → 3) 本物のアプリを動かして画面を撮る（record.cjs）→ 4) 画面と声を合わせて mp4 にする
出力: public/videos/<番号>.mp4 と、一覧に出す表紙 <番号>.jpg
"""
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OUT = ROOT / "public" / "videos"
SPEED = 1.12  # 玄野武宏 1.12
PLAYBACK = 1.25  # でき上がりの動画を、声も動きもこの速さにする（1.25倍速をふつうとする）


def sh(*args, **kw):
    subprocess.run([str(a) for a in args], check=True, **kw)


def duration(f):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)],
                       check=True, capture_output=True, text=True)
    return float(r.stdout.strip())


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    work = Path(sys.argv[1]).resolve()
    only = sys.argv[2:]
    work.mkdir(parents=True, exist_ok=True)
    scenes = json.loads((HERE / "scenes.json").read_text(encoding="utf-8"))
    videos = [v for v in scenes["videos"] if not only or v["file"] in only]

    # 1) サンプル写真
    sh(sys.executable, HERE / "make_samples.py", work / "samples")

    # 2) 読み上げ（同じ文は作り直さない）
    voice = work / "voice"
    voice.mkdir(exist_ok=True)
    todo, durations, plan = [], {}, {}
    for v in scenes["videos"]:
        for i, s in enumerate(v["steps"]):
            text = (s.get("say") or s.get("sub") or "").replace("\n", "")
            if not text:
                continue
            wav = voice / (hashlib.sha1(f"{SPEED}:{text}".encode()).hexdigest()[:16] + ".wav")
            plan[f"{v['file']}-{i}"] = wav
            if not wav.exists():
                todo.append(f"{wav}\t{text}")
    if todo:
        tsv = work / "say.tsv"
        tsv.write_text("\n".join(todo), encoding="utf-8")
        sh(os.environ.get("VOICEVOX_PY", "python3"), HERE / "tts_voicevox.py", SPEED, tsv)
    for k, wav in plan.items():
        durations[k] = duration(wav)
    (work / "durations.json").write_text(json.dumps(durations, indent=1), encoding="utf-8")

    # 3) 撮る
    sh("node", HERE / "record.cjs", work, work / "samples", *[v["file"] for v in videos])

    # 4) 合わせる
    OUT.mkdir(parents=True, exist_ok=True)
    for v in videos:
        d = work / v["file"]
        tl = json.loads((d / "timeline.json").read_text(encoding="utf-8"))
        frames = tl["frames"]
        start = frames[0]["t"]
        end = tl["tEnd"] + 0.3
        lines = []
        for a, b in zip(frames, frames[1:] + [{"t": end}]):
            lines.append(f"file 'frames/{a['name']}'\nduration {max(0.001, b['t'] - a['t']):.4f}")
        lines.append(f"file 'frames/{frames[-1]['name']}'")
        (d / "list.txt").write_text("\n".join(lines), encoding="utf-8")
        total = end - start

        # 声：各場面の始まりに置く
        inputs, filters = [], []
        for m in tl["marks"]:
            wav = plan.get(f"{v['file']}-{m['i']}")
            if not wav:
                continue
            at = max(0, tl["t0"] + m["t"] - start + 0.15)
            inputs += ["-i", str(wav)]
            filters.append(f"[{len(filters)}:a]adelay={int(at * 1000)}:all=1[a{len(filters)}]")
        mix = "".join(f"[a{i}]" for i in range(len(filters)))
        filters.append(f"{mix}amix=inputs={len(filters)}:normalize=0,apad,atrim=0:{total:.3f},loudnorm=I=-16:TP=-1.5:LRA=11[out]")
        sh("ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", ";".join(filters), "-map", "[out]", "-ar", "48000", d / "voice.wav")

        mp4 = OUT / f"{v['file']}.mp4"
        sh("ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", "list.txt", "-i", "voice.wav",
           "-filter_complex", f"[0:v]setpts=PTS/{PLAYBACK},fps=30,scale=1080:1920:flags=lanczos,format=yuv420p[v];[1:a]atempo={PLAYBACK}[a]", "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "slow", "-crf", "27",
           "-c:a", "aac", "-b:a", "96k", "-shortest", "-movflags", "+faststart", mp4, cwd=d)
        sh("ffmpeg", "-v", "error", "-y", "-ss", "1.0", "-i", mp4, "-frames:v", "1", "-vf", "scale=540:960", "-q:v", "4", OUT / f"{v['file']}.jpg")
        print(f"{mp4.name}: {duration(mp4):.1f} 秒・{mp4.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
