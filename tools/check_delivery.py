"""Read-only checks on the distributed files. Use with the model and browser tests."""

import argparse
import csv
import json
import math
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

import openpyxl
import pymupdf

ROOT = Path(__file__).resolve().parents[1]
LEARN = ROOT / "learning"
QTY = ROOT / "quantities"


def workbook():
    path = LEARN / "BayLab-cost-study.xlsx"
    raw = openpyxl.load_workbook(path)
    values = openpyxl.load_workbook(path, data_only=True)
    assert raw.sheetnames == [
        "Decision",
        "Rates",
        "Routes",
        "Bills",
        "Elements",
        "Audit",
    ]
    formulas = 0
    for tab in raw:
        for row in tab:
            for cell in row:
                if cell.data_type != "f":
                    continue
                cached = values[tab.title][cell.coordinate]
                assert (
                    "#REF!" not in cell.value
                    and cached.value is not None
                    and cached.data_type != "e"
                ), cell
                formulas += 1
    rates = json.loads((QTY / "Rate-library.json").read_text())

    def unit(u):
        return u.replace("m2", "m²").replace("m3", "m³")

    rate_rows = {r[1]: r for r in list(values["Rates"].values)[8:34]}
    assert rate_rows.keys() == rates.keys()
    for code, (_, u, price) in rates.items():
        row = rate_rows[code]
        assert row[3:8] == (unit(u), price, None, price, "Sample"), (code, row)
    all_rows = {}
    for scope in ("civil", "services"):
        with (QTY / f"Faculty-{scope}.csv").open(
            encoding="utf-8-sig", newline=""
        ) as stream:
            for r in csv.DictReader(stream):
                key = r["IFC tag"], r["Rate ID"]
                assert key not in all_rows, key
                all_rows[key] = (
                    int(r["Level"]),
                    r["Element"],
                    float(r["Quantity"]),
                    unit(r["Unit"]),
                    r["Bay"] or None,
                    scope,
                )
                assert float(r["Sample HKD/unit"]) == rates[r["Rate ID"]][2]
    assert len(all_rows) == 3131
    for _, tag, level, name, code, quantity, u, bay, scope in list(
        values["Elements"].values
    )[7:]:
        expected = all_rows.pop((tag, code))
        assert expected[:2] + expected[3:] == (level, name, u, bay, scope), (
            tag,
            code,
            expected,
        )
        assert math.isclose(expected[2], quantity, abs_tol=1e-8), (tag, code)
    assert not all_rows and formulas == 392
    for i, cost in {9: 35936.16, 10: 36344.96, 11: 36405.76}.items():
        assert abs(values["Decision"][f"E{i}"].value - cost) < 0.005
    bill = json.loads((QTY / "model-audit.json").read_text())["SampleHKD"]
    for row, v in [
        (24, bill["civil"]),
        (25, bill["services"]),
        (26, sum(bill.values())),
    ]:
        assert abs(values["Decision"][f"D{row}"].value - v) < 0.005
    assert all(values["Audit"][f"H{n}"].value == "OK" for n in [*range(9, 17), 23])
    assert abs(values["Audit"]["G23"].value - 5657.60) < 0.005
    print(
        f"Workbook: 3,131 matched rows, {len(rates)} rates, {formulas} formula caches checked."
    )


def pdfs(folder):
    path = LEARN / "BayLab-learning-guide.pdf"
    with pymupdf.open(path) as d:
        assert len(d) == len(d.get_toc()) == 10
        for page in d:
            assert all(0 <= link["page"] < len(d) for link in page.get_links())
        fields = {}
        page = d[7]
        for w in page.widgets():
            assert not w.field_value and w.field_name not in fields
            fields[w.field_name] = "Test " + str(len(fields) + 1)
            w.field_value = fields[w.field_name]
            w.update()
        assert len(fields) == 9
        d.save(folder / "worksheet.pdf")
    with pymupdf.open(folder / "worksheet.pdf") as copy:
        assert {w.field_name: w.field_value for w in copy[7].widgets()} == fields
    with pymupdf.open(LEARN / "BayLab-drawings.pdf") as d:
        assert len(d) == 4
        for page, code in zip(d, ("A-401", "M-401", "M-402", "C-101")):
            assert code in page.get_text()
            assert abs(page.rect.width * 25.4 / 72 - 841) < 0.1
            assert abs(page.rect.height * 25.4 / 72 - 594) < 0.1
    print(
        "Guide: nine fields filled and reopened in a temporary copy. Four A1 sheets identified."
    )


def captions(ffmpeg, folder):
    def read(path):
        def ms(s):
            h, m, t, f = map(int, re.split("[:,]", s))
            return ((h * 60 + m) * 60 + t) * 1000 + f

        blocks = path.read_text(encoding="utf-8-sig").strip().split("\n\n")
        result = []
        for i, block in enumerate(blocks, 1):
            n, t, *lines = block.splitlines()
            assert int(n) == i
            a, b = map(ms, t.split(" --> "))
            assert a < b and lines
            result.append((a, b, "\n".join(lines)))
        return result

    offset = 0
    cues = []
    timeline = json.loads(
        (ROOT / "tools/film/timeline.json").read_text(encoding="utf-8")
    )
    for duration, _, rows in timeline:
        for start, stop, en, zh in rows:
            cues.append(
                (offset + round(start * 1000), offset + round(stop * 1000), en, zh)
            )
        offset += round(duration * 1000)
    assert len(timeline) == 10 and len(cues) == 41 and offset == 172000
    for i, lang in enumerate(["en", "zh-Hant"]):
        expected = [(a, b, t[i]) for a, b, *t in cues]
        actual = read(LEARN / f"BayLab-walkthrough.{lang}.srt")
        assert actual == expected, (
            lang,
            next((x for x in zip(actual, expected) if x[0] != x[1]), None),
        )
    if not ffmpeg:
        print(
            "Both caption files matched. Pass --ffmpeg to decode and check the video too."
        )
        return
    source = LEARN / "BayLab-walkthrough.mp4"
    cmd = [ffmpeg, "-nostdin", "-v", "error", "-xerror"]
    subprocess.run(
        [*cmd, "-i", source, "-map", "0:s:0", folder / "track.srt"], check=True
    )
    assert read(folder / "track.srt") == actual
    progress = subprocess.check_output(
        [
            *cmd,
            "-progress",
            "pipe:1",
            "-nostats",
            "-i",
            source,
            "-map",
            "0:v:0",
            "-map",
            "0:a:0",
            "-f",
            "null",
            "-",
        ],
        text=True,
    )
    out = dict(line.split("=", 1) for line in progress.splitlines() if "=" in line)
    assert out["progress"] == "end" and int(out["frame"]) == 4128
    assert abs(int(out["out_time_us"]) - offset * 1000) < 25000
    print(
        "Film: 4,128 frames and narration decoded. Both SRTs and 41 embedded cues matched."
    )


def packages():
    for name in ("BayLab-IFC-CAD", "BayLab-Revit-2026"):
        path = ROOT / f"downloads/{name}.zip"
        prefix = name + "/"
        with ZipFile(path) as z:
            assert z.testzip() is None
            manifest = z.read(prefix + "SHA256SUMS.txt").decode().splitlines()
            names = [line.split("  ", 1)[1] for line in manifest]
            assert sorted(prefix + k for k in names + ["SHA256SUMS.txt"]) == sorted(
                z.namelist()
            )
            assert len({k.casefold() for k in names}) == len(names)
            for line in manifest:
                digest, k = line.split("  ", 1)
                assert not k.startswith("/") and ".." not in Path(k).parts
                data = z.read(prefix + k)
                assert sha256(data).hexdigest() == digest, k
                if k.startswith(("Models/", "Addin/BayLab2026/")):
                    continue
                source = {
                    "START-HERE.html": "revit/Start.html",
                    "package.json": "revit/kit-package.json",
                    "Addin/BayLab2026.addin": "revit/Addin/BayLab2026.addin",
                    "READ-ME.txt": "revit/IFC-README.txt",
                }
                relative = k.removeprefix("Source/").removeprefix("Reference/")
                assert data == (ROOT / source.get(relative, relative)).read_bytes(), k
            assert sum(k.endswith(".ifc") for k in names) == 12
            if name.endswith("2026"):
                assert sum(k.endswith(".revit.json") for k in names) == 13
                assert [k for k in names if k.lower().endswith(".dll")] == [
                    "Addin/BayLab2026/BayLab.Revit.dll"
                ]
        version = sha256(path.read_bytes()).hexdigest()[:12]
        assert f"downloads/{name}.zip?v={version}" in (ROOT / "index.html").read_text()
        print(
            f"{name}: {len(names)} hashes, source files, and website version verified."
        )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--ffmpeg", help="FFmpeg executable or name on PATH")
    args = cli.parse_args()
    if not __debug__:
        raise RuntimeError("Checks need Python assertions enabled.")
    assert (ROOT / "START-HERE.html").read_bytes() == (ROOT / "index.html").read_bytes()
    for svg in (ROOT / "drawings").glob("*.svg"):
        assert ET.parse(svg).getroot().tag.endswith("svg"), svg
    with tempfile.TemporaryDirectory() as folder:
        workbook()
        pdfs(Path(folder))
        captions(args.ffmpeg, Path(folder))
        packages()
