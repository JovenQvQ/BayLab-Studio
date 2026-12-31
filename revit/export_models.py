"""Export the authoring model, including native MEP axes, to Revit 2026 input.

The coordinates are absolute project millimetres. The level is a datum, never
an additional translation. Keep void profiles as well as the disjoint boxes
so native floors can use one sketch instead of a collection of fragments.
"""

import argparse
import json
import math
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from faculty import COLOURS, SHAFTS, STAIRS, XS, YS, D, Faculty, W
from ifc_builder import context_files, gid


def to_item(obj):
    def world(p):
        return [p[0], p[1], round(p[2] + obj.z, 6)]

    item = {
        "tag": obj.tag,
        "guid": gid("product" + obj.tag),
        "title": obj.title,
        "type": obj.ifc,
        "color": COLOURS[obj.material],
        "level": obj.z,
    }
    if obj.system:
        item["system"] = obj.system
    if obj.ifc == "IfcWall":
        item["thickness"] = obj.extra["ThicknessMm"]
    if obj.pieces:
        seg = obj.pieces
        v = [
            world([round(x + y, 6) for x, y in zip(seg["start"], q)])
            for q in seg["vertices"]
        ]
        item["mesh"] = {"v": v, "f": seg["faces"]}
        a = world(seg["start"])
        b = [x + seg["length"] * d for x, d in zip(a, seg["d"])]
        item["axis"] = a + b + [obj.extra["WidthMm"], obj.extra["HeightMm"]]
    elif obj.pipe:
        a, b, r = obj.pipe
        line = world(a) + world(b)
        item["cylinder"] = line + [r]
        if obj.ifc == "IfcPipeSegment":
            item["axis"] = line + [r * 2, r * 2]
    elif obj.boxes:
        item["boxes"] = [world(b[:3]) + world(b[3:]) for b in obj.boxes]
        if obj.code == "SL" and 1 < obj.level < 9:
            item["holes"] = STAIRS + [rect for _, _, rect in SHAFTS]
        if obj.ifc in ("IfcDuctSegment", "IfcCableCarrierSegment"):
            (box,) = item["boxes"]
            dims = [box[i + 3] - box[i] for i in range(3)]
            width, height, length = (
                obj.extra[k + "Mm"] for k in ("Width", "Height", "Length")
            )
            # Some short links are narrower than their height. Use the model's
            # actual recorded length and check both dimensions of the profile.
            axis = next(
                i
                for i in range(3)
                if dims[i] == length and dims[:i] + dims[i + 1 :] == [width, height]
            )
            a = [(box[i] + box[i + 3]) / 2 for i in range(3)]
            b = a.copy()
            a[axis], b[axis] = box[axis], box[axis + 3]
            item["axis"] = a + b + [width, height]
    else:
        raise ValueError("No solid for " + obj.tag)
    if "axis" in item:
        axis = item["axis"]
        assert math.isclose(math.dist(axis[:3], axis[3:6]), obj.extra["LengthMm"])
    return item


def export(out):
    out.mkdir(parents=True, exist_ok=True)
    m = Faculty()
    models = {"Building": m.civil + m.mep, **dict(context_files(m))}
    for name, source in models.items():
        items = [to_item(o) for o in source if o.ifc != "IfcSpace"]
        data = {
            "schema": "BayLab.Revit/1",
            "units": "mm",
            "model": name,
            "items": items,
        }
        if name in (
            "Building",
            "Level04-Combined",
            "Faculty-Civil",
            "Faculty-Services",
        ):
            data["grids"] = [[x, -1200, x, D + 1200] for x in XS] + [
                [-1200, y, W + 1200, y] for y in YS
            ]
        (out / (name + ".revit.json")).write_text(
            json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
            + "\n",
            encoding="utf-8",
        )
        print(f"{name}: {len(items)} elements")
    subprocess.run(["node", str(ROOT / "revit/export-bays.mjs"), str(out)], check=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("output", type=Path)
    export(cli.parse_args().output)
