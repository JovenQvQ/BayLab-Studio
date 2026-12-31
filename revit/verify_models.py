"""Compare .NET-parsed boxes, geometry and identities to independent IFC readback.

Usage: python revit/verify_models.py path/to/models path/to/dotnet-spans
This never starts Revit or substitutes for an in-Revit acceptance check.
"""

import argparse
import itertools
import json
import math
from pathlib import Path

import ifcopenshell as ifc
import numpy as np
from ifcopenshell import geom

ROOT = Path(__file__).resolve().parents[1]
# In the smaller kit the exchange files live next to the source tree.
IFC_ROOT = (
    ROOT / "models" if (ROOT / "models").is_dir() else ROOT.parent / "Reference/models"
)
STUDIES = [
    "Faculty-Civil",
    "Faculty-Services",
    "Core-before",
    "Core-after",
    "Level04-Combined",
    "Site-Logistics",
    *(
        b + "-" + r
        for b in ("West", "East")
        for r in ("before", "shared", "least-cost")
    ),
]


def volume(v, triangles):
    a, b, c = (v - v[0])[triangles].transpose((1, 0, 2))
    return abs(np.einsum("ij,ij->", a, np.cross(b, c))) / 6


def envelope(item):
    if "boxes" in item:
        boxes = np.array(item["boxes"]).reshape(-1, 2, 3)
        return (
            boxes.min(axis=(0, 1)),
            boxes.max(axis=(0, 1)),
            np.prod(boxes[:, 1] - boxes[:, 0], axis=1).sum(),
        )
    if "mesh" in item:
        mesh = item["mesh"]
        v = np.array(mesh["v"])
        faces = [
            [face[0], j, k] for face in mesh["f"] for j, k in itertools.pairwise(face)
        ]
        return v.min(axis=0), v.max(axis=0), volume(v, np.asarray(faces))
    c = np.array(item["cylinder"])
    a, b, r = c[:3], c[3:6], c[-1]
    length = np.linalg.norm(b - a)
    delta = np.sqrt(np.maximum(0, 1 - ((b - a) / length) ** 2)) * r
    return np.minimum(a, b) - delta, np.maximum(a, b) + delta, math.pi * r * r * length


def verify(folder, spans, trials=False):
    def data(name):
        model = json.loads(
            (folder / (name + ".revit.json")).read_text(encoding="utf-8")
        )
        assert model["schema"] == "BayLab.Revit/1" and model["units"] == "mm"
        items = {item["guid"]: item for item in model["items"]}
        assert len(items) == len(model["items"])
        return items

    def parsed(name):
        readback = json.loads((spans / (name + ".json")).read_text())
        result = {r["Guid"]: r for r in readback}
        assert len(readback) == len(result)
        return result

    settings = geom.settings()
    settings.set("use-world-coords", True)
    settings.set("weld-vertices", True)
    settings.set("mesher-linear-deflection", 0.000025)
    settings.set("mesher-angular-deflection", 0.12)
    combined, combined_spans = {}, {}
    names = sorted(f.stem for f in folder.glob("trial_*.ifc")) if trials else STUDIES
    assert names, "No trial IFCs found."
    root = folder if trials else IFC_ROOT
    count, maximum = 0, 0
    for name in names:
        parts, readback = data(name), parsed(name)
        model = ifc.open(str(root / (name + ".ifc")))
        elems = model.by_type("IfcElement")
        assert len(parts) == len(elems) and readback.keys() == parts.keys(), name
        assert {obj.GlobalId for obj in elems} == parts.keys(), name
        worst = 0
        for obj in elems:
            ident = obj.GlobalId
            item = parts[ident]
            tag = obj.Tag or obj.Name
            assert (
                tag == item["tag"] == readback[ident]["Tag"]
                and obj.is_a() == item["type"]
            ), (name, tag)
            shape = geom.create_shape(settings, obj)
            v = np.array(shape.geometry.verts).reshape(-1, 3) * 1000
            faces = np.array(shape.geometry.faces, dtype=int).reshape(-1, 3)
            low, high, vol = envelope(item)
            box = np.r_[low, high]
            assert np.allclose(box, readback[ident]["box"], atol=1e-5, rtol=0), (
                name,
                tag,
            )
            error = abs(box - np.r_[v.min(axis=0), v.max(axis=0)]).max()
            worst = max(worst, error)
            # IFC analytic circles become polygons when meshed for measurement.
            curved = "cylinder" in item
            assert error < (0.1 if curved else 0.002), (name, tag, error)
            measured = volume(v, faces)
            assert vol > 0 and math.isclose(
                measured, vol, rel_tol=0.004 if curved else 0.00001, abs_tol=1.0
            ), (name, tag, measured, vol)
        if trials:
            maximum = max(maximum, worst)
            count += len(parts)
            continue
        if name.startswith("Faculty-"):
            assert not (combined.keys() & parts.keys())
            combined.update(parts)
            combined_spans.update(readback)
        print(
            f"{name}: {len(parts)} identities, bounds and volumes. Max bound error {worst:.4f} mm"
        )
    if trials:
        print(
            f"{len(names)} trial IFCs, {count} objects. Max bound error {maximum:.4f} mm"
        )
        return
    assert data("Building") == combined and parsed("Building") == combined_spans
    assert data("Level04-Combined") == {
        k: v for k, v in combined.items() if v["tag"].startswith("04-")
    }
    print(
        f"Building: exact union of {len(combined)} elements. Level 04 is an exact subset."
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("spans", type=Path)
    cli.add_argument(
        "--trials",
        action="store_true",
        help="Compare trial_*.ifc files in the input folder.",
    )
    args = cli.parse_args()
    if not __debug__:
        cli.error("Verification needs Python assertions enabled.")
    verify(args.folder, args.spans, args.trials)
