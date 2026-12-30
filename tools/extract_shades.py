"""Pair each south overhang with its window from the exported civil IFC.
The lesson uses the external glass face at the window centre, in section.
"""

from pathlib import Path
import csv, json
import numpy as np
import ifcopenshell as ifc
import ifcopenshell.geom as geom
from ifcopenshell.util.element import get_pset

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "quantities"


def bounds(obj, settings):
    shape = geom.create_shape(settings, obj)
    vertices = np.array(shape.geometry.verts).reshape(-1, 3) * 1000
    return np.rint(vertices.min(0)).astype(int), np.rint(vertices.max(0)).astype(int)


def extract():
    f = ifc.open(str(ROOT / "models" / "Faculty-Civil.ifc"))
    settings = geom.settings()
    settings.set("use-world-coords", True)
    window = {o.Tag: o for o in f.by_type("IfcWindow") if "-W-S" in o.Tag}
    with (OUT / "Faculty-civil.csv").open(encoding="utf-8-sig") as file:
        bill = {
            row["IFC tag"]: row
            for row in csv.DictReader(file)
            if row["Rate ID"] == "SH"
        }
    rows = []
    for o in sorted(f.by_type("IfcShadingDevice"), key=lambda o: o.Tag):
        w = window.pop(o.Tag.replace("-SH-", "-W-"))
        row = bill.pop(o.Tag)
        a, b = bounds(o, settings)
        lo, hi = bounds(w, settings)
        size = b - a
        area = get_pset(o, "BayLab_Takeoff", qtos_only=True)["Area"]
        assert a[0] == lo[0] - 150 and b[0] == hi[0] + 150 and b[1] == 0
        assert abs(area - size[0] * size[1] / 1e6) < 1e-7
        assert abs(float(row["Quantity"]) - area) < 1e-7
        assert (size[1], size[2], lo[1] - b[1], a[2] - hi[2], hi[2] - lo[2]) == (
            800,
            100,
            73,
            60,
            1800,
        )
        rows.append(
            {
                "window": w.Tag,
                "shade": o.Tag,
                "level": int(row["Level"]),
                "width": int(size[0]),
                "projection": int(size[1]),
                "thickness": int(size[2]),
                "recess": int(lo[1] - b[1]),
                "rise": int(a[2] - hi[2]),
                "height": int(hi[2] - lo[2]),
                "area": float(area),
                "rate": float(row["Sample HKD/unit"]),
                "amount": float(row["Sample HKD"]),
                "shadeGuid": o.GlobalId,
                "windowGuid": w.GlobalId,
            }
        )
    assert not window and not bill
    assert len(rows) == 76 and set(r["rate"] for r in rows) == {820}
    assert sum(r["width"] for r in rows) == 222400
    assert abs(sum(r["amount"] for r in rows) - 145894.40) < 0.001
    (OUT / "Shade-pairs.json").write_text(json.dumps(rows, indent=2) + "\n")
    with (OUT / "Shade-pairs.csv").open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(
            [
                "Window tag",
                "Shade tag",
                "Level",
                "Shade width mm",
                "Projection mm",
                "Thickness mm",
                "Glass recess mm",
                "Rise over head mm",
                "Glass height mm",
                "Plan area m2",
                "Sample HKD/m2",
                "Sample HKD",
                "Shade GlobalId",
                "Window GlobalId",
            ]
        )
        writer.writerows(r.values() for r in rows)
    print(
        "Matched 76 projected canopies to 76 windows. Total width 222.4 m, 177.92 m², HK$145,894.40."
    )


if __name__ == "__main__":
    extract()
