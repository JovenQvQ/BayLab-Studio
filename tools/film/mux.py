"""Join ten rendered chapters with the reviewed narration and Chinese captions."""

import json, sys, os, subprocess
from pathlib import Path

src = Path(__file__).resolve()
timeline = json.loads(src.with_name("timeline.json").read_text())
dst = src.parents[2] / "learning"
work = Path(sys.argv[1])
items = work / "items.ffconcat"
items.write_text(
    "ffconcat version 1.0\n"
    + "".join(f"file chapter-{j}.mp4\n" for j in range(len(timeline)))
)
chapters = [
    "Entrance",
    "Two corridor bays",
    "Original clashes",
    "Headroom",
    "Independent routes",
    "East bay",
    "Repeating the detail",
    "Quantities",
    "Shaft openings",
    "Site and next steps",
]
meta = [
    ";FFMETADATA1",
    "title=BayLab / One beam, two services",
    "comment=Teaching model with illustrative rates. English narration and captions.",
]
begin = 0
for i, (d, *_) in enumerate(timeline):
    end = begin + round(d * 1000)
    meta.extend(
        [
            "[CHAPTER]",
            "TIMEBASE=1/1000",
            f"START={begin}",
            f"END={end}",
            "title=" + chapters[i],
        ]
    )
    begin = end
(work / "film.ffmeta").write_text("\n".join(meta) + "\n")
target = dst / "BayLab-walkthrough.mp4"
cmd = [
    os.environ.get("FFMPEG", "ffmpeg"),
    "-nostdin",
    "-v",
    "warning",
    "-y",
    "-f",
    "concat",
    "-i",
    str(items),
    "-i",
    str(work / "voice.wav"),
    "-i",
    str(dst / "BayLab-walkthrough.zh-Hant.srt"),
    "-f",
    "ffmetadata",
    "-i",
    str(work / "film.ffmeta"),
    "-map",
    "0:v:0",
    "-map",
    "1:a:0",
    "-map",
    "2:s:0",
    "-map_chapters",
    "3",
    "-map_metadata",
    "3",
    "-c:v",
    "copy",
    "-c:a",
    "aac",
    "-b:a",
    "144k",
    "-af",
    "loudnorm=I=-16:TP=-1.8:LRA=8",
    "-ar",
    "48000",
    "-c:s",
    "mov_text",
    "-metadata:s:s:0",
    "language=zho",
    "-metadata:s:s:0",
    "handler_name=繁體中文",
    "-disposition:s:0",
    "0",
    "-metadata:s:a:0",
    "language=eng",
    "-movie_timescale",
    "1000",
    "-movflags",
    "+faststart",
    str(target),
]
subprocess.run(cmd, check=True)
assert begin <= 300000 and target.stat().st_size < 400000000
print(
    target.name, begin / 1000, "seconds,", round(target.stat().st_size / 10**6, 2), "MB"
)
