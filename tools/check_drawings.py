"""Read back the sheet geometry and schedules. Optional paths allow an
independent check of a DWG file that has been exported back to DXF.
"""

from collections import Counter
from pathlib import Path
import argparse
import csv
import math
import ezdxf
import pymupdf

ROOT = Path(__file__).resolve().parents[1]
XS = (200, 6000, 12000, 15400, 20600, 27000, 33000, 39400, 44600, 48000, 54000, 59800)
YS = (200, 5600, 10800, 14200, 19400, 24800)
SHAFTS = {"WT", "EL", "LV", "L1", "L2", "PA", "PB"}


def rows(topic):
    with (ROOT / "quantities" / f"Faculty-{topic}.csv").open(encoding="utf-8-sig") as f:
        return [r for r in csv.DictReader(f) if r["Level"] == "4"]


def xy(point):
    return tuple(round(float(z), 3) for z in list(point)[:2])


def outline(polyline):
    vertices = tuple(xy(p) for p in polyline.get_points("xy"))
    xs, ys = zip(*vertices)
    assert len(vertices) == 4 and polyline.closed
    return min(xs), min(ys), max(xs), max(ys)


def check_cad(path):
    doc = ezdxf.readfile(path)
    auditor = doc.audit()
    assert not auditor.errors, auditor.errors
    assert doc.header["$INSUNITS"] == 4, "Model units must be millimetres."
    m = doc.modelspace()

    def entities(layer, kind):
        return [e for e in m if e.dxftype() == kind and e.dxf.layer == layer]

    def labels(layer):
        return Counter(e.dxf.text for e in entities(layer, "TEXT"))

    grids = entities("A-GRID", "LINE")
    gx = sorted(
        round(e.dxf.start.x) for e in grids if math.isclose(e.dxf.start.x, e.dxf.end.x)
    )
    gy = sorted(
        round(e.dxf.start.y) for e in grids if math.isclose(e.dxf.start.y, e.dxf.end.y)
    )
    assert len(grids) == 18 and tuple(gx) == XS and tuple(gy) == YS
    tags = [str(x) for x in range(1, 13)] + list("ABCDEF")
    assert labels("A-GRID") == Counter(tags * 2)
    assert len(entities("A-GRID", "CIRCLE")) == 36
    assert {outline(e) for e in entities("S-COLUMN", "LWPOLYLINE")} == {
        (x - 200, y - 200, x + 200, y + 200) for x in gx for y in gy
    }
    assert len(entities("A-WALL", "LWPOLYLINE")) == 172
    assert {outline(e) for e in entities("M-ZONE", "LWPOLYLINE")} == {
        (12000, 11000, 24000, 14000),
        (36000, 11000, 48000, 14000),
    }
    dimensions = [60000, 25000, 10600, 3000, 10600] + [6000] * 10
    for axes in (XS, YS):
        dimensions.extend(b - a for a, b in zip(axes, axes[1:]))
    assert labels("A-DIMS") == Counter(map(str, dimensions))
    doors, windows, rooms = map(rows, ("doors", "windows", "rooms"))
    for name, data in [("A-DOOR", doors), ("A-WIND", windows)]:
        assert labels(name) == Counter(row["Tag"][3:] for row in data)
    door_arcs = {
        (xy(a.dxf.center), round(a.dxf.radius)) for a in entities("A-DOOR", "ARC")
    }
    for row in doors:
        if row["Tag"].startswith("04-D-HL"):
            continue
        w = float(row["Width mm"])
        centre = (float(row["X mm"]) - w / 2, float(row["Y mm"]))
        assert (centre, w) in door_arcs, row
    window_lines = {
        (xy(a.dxf.start), xy(a.dxf.end)) for a in entities("A-WIND", "LINE")
    }
    for row in windows:
        x, y, w = (float(row[k + " mm"]) for k in ["X", "Y", "Width"])
        assert ((x - w / 2, y), (x + w / 2, y)) in window_lines, row
    texts = Counter()
    for row in rooms:
        name = row["Room ID"]
        if name[3:] in SHAFTS:
            texts[name[3:]] += 1
        else:
            texts[name] += 1
            texts[row["Name"].replace("’", "'")] += 1
    assert labels("A-ROOM") == texts
    views = [
        e
        for layout in doc.layouts
        if not layout.is_modelspace
        for e in layout
        if e.dxftype() == "VIEWPORT" and e.dxf.layer == "P-VIEW"
    ]
    assert len(views) == 1, "Expected one plotted view."
    v = views[0].dxf
    assert math.isclose(v.height / v.view_height, 0.01, abs_tol=1e-7)
    assert xy(v.view_center_point) == (30000, 7800) and xy(v.center) == (420.5, 297.0)
    print(
        f"{path.name} | {len(m)} entities, {len(auditor.fixes)} reader fixes, 18 axes and 72 columns."
    )
    print(
        f"{len(rooms)} room/shaft labels, {len(doors)} doors, {len(windows)} windows, two bays and 1:100 viewport checked."
    )


def check_pdf(path):
    # Measure vector objects in points, not just their printed dimension strings.
    pages = [
        ("A-401", [600, 250, 120, 30], ["1 : 100", "60000", "25000"]),
        ("M-401", [300, 75, 120, 144], ["1 : 40", "1 : 25", "18,202.88"]),
        ("M-402", [160, 90], ["1 : 10"]),
        ("C-101", [560, 400, 480, 200], ["1 : 125", "38.9", "67.7"]),
    ]

    def mm(value):
        return round(abs(value) * 25.4 / 72, 1)

    with pymupdf.open(path) as doc:
        assert len(doc) == len(pages)
        for page, (code, sizes, tokens) in zip(doc, pages):
            assert (mm(page.rect.width), mm(page.rect.height)) == (841, 594)
            txt = " ".join(page.get_text().split())
            assert txt.startswith(code) and all(k in txt for k in tokens), code
            lengths = set()
            for g in page.get_drawings():
                for item in g["items"]:
                    if item[0] == "l":
                        _, a, b, *_ = item
                        if abs(a.x - b.x) < 0.01 or abs(a.y - b.y) < 0.01:
                            lengths.add(mm(a.distance_to(b)))
                    if item[0] == "re":
                        lengths.update([mm(item[1].width), mm(item[1].height)])
            assert set(sizes) <= lengths, (code, set(sizes) - lengths)
            print(code, "A1, verified paper lengths in mm", sizes)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--dxf", type=Path, default=ROOT / "drawings" / "A401-Level04.dxf")
    ap.add_argument(
        "--pdf", type=Path, default=ROOT / "learning" / "BayLab-drawings.pdf"
    )
    args = ap.parse_args()
    check_cad(args.dxf)
    check_pdf(args.pdf)
