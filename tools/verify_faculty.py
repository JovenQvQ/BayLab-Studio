"""Check the delivered IFC files and quantity extracts after serialization.
Solids come from IfcOpenShell, not the generator's in-memory geometry.
"""

import csv, json
from collections import Counter
from pathlib import Path
import ifcopenshell as ifc
from ifcopenshell.util.element import get_pset
import ifcopenshell.geom as geom
from audit_ifc import volume_shape
from ifcopenshell.util.placement import get_local_placement, get_axis2placement
import manifold3d as manifold
import numpy as np

ROOT = Path(__file__).resolve().parent.parent


def planned_joint(a, b):
    """Allow only named, connected tees and elbow cores. No blanket exemption."""
    if a[:2] != b[:2]:
        return False
    pair = {a[3:], b[3:]}
    for code in ["FW", "SP", "CW"]:
        main = code + ("-2" if code == "FW" else "-M")
        if pair in [
            {code + "-V", main},
            {code + "-V", code + "-B"},
            {code + "-B", code + "-R"},
        ]:
            return True
    for n in [1, 2]:
        stem = f"HY-B{n}-"
        if pair in [
            {stem + "1", "FW-" + ("1" if n == 1 else "3")},
            {stem + "1", stem + "2"},
            {stem + "2", stem + "3"},
        ]:
            return True
    return "SP-M" in pair and any(t.startswith("SP-D") for t in pair)


def review_openings(settings):
    events = []
    for rev in ["before", "after"]:
        f = ifc.open(str(ROOT / "models" / f"Core-{rev}.ifc"))
        solids = {o.Tag: volume_shape(o, settings) for o in f.by_type("IfcElement")}
        checks = []
        for tag, solid in solids.items():
            if not tag.endswith("-B"):
                continue
            for wall, b in solids.items():
                if "WALL-" in wall and (solid ^ b).volume() > 1e-7:
                    checks.append((tag, wall))
        assert len(checks) == (4 if rev == "before" else 0)
        events.extend(checks)
    print("Level 04 wall intersections before and after", len(events), 0)
    return events


def measure_void(wall, branch, accepted):
    """Find four edges of a rectangular opening from exported panel extents.
    This method assumes the unrotated, vertical Y-normal walls in this example.
    """
    # Use the analytic extrusion. A faceted circular mesh does not always
    # include both diametric extrema, even when its IFC centre is exact.
    (piece,) = branch.Representation.Representations[0].Items
    pose = get_local_placement(branch.ObjectPlacement) @ get_axis2placement(
        piece.Position
    )
    x, y, h = pose[:3, 3]
    if piece.SweptArea.is_a("IfcCircleProfileDef"):
        assert np.allclose(pose[:3, 2], (0, 1, 0))
        rw = rh = piece.SweptArea.Radius
        b, d = y, y + piece.Depth
    else:
        assert piece.SweptArea.is_a("IfcRectangleProfileDef") and np.allclose(
            pose[:3, :3], np.eye(3)
        )
        rw, rh = piece.SweptArea.XDim / 2, piece.Depth / 2
        h += rh
        b, d = y - piece.SweptArea.YDim / 2, y + piece.SweptArea.YDim / 2
    a, c, z, t = x - rw, x + rw, h - rh, h + rh
    location = get_local_placement(wall.ObjectPlacement)
    assert np.allclose(location[:3, :3], np.eye(3))
    panels = []
    for item in wall.Representation.Representations[0].Items:
        assert item.is_a("IfcExtrudedAreaSolid") and item.SweptArea.is_a(
            "IfcRectangleProfileDef"
        )
        transform = location @ get_axis2placement(item.Position)
        assert np.allclose(transform[:3, :3], np.eye(3))
        X, Y, Z = transform[:3, -1]
        w, v = item.SweptArea.XDim / 2, item.SweptArea.YDim / 2
        assert b < Y - v < Y + v < d
        panels.append((X - w, Z, X + w, Z + item.Depth))
    left = max(p[2] for p in panels if p[2] < x and p[1] <= h <= p[3])
    right = min(p[0] for p in panels if p[0] > x and p[1] <= h <= p[3])
    bottom = max(p[3] for p in panels if p[3] < h and p[0] <= x <= p[2])
    top = min(p[1] for p in panels if p[1] > h and p[0] <= x <= p[2])
    assert (right - left, top - bottom) == (accepted, accepted)
    assert abs(x - (left + right) / 2) < 1e-5 and abs(h - (top + bottom) / 2) < 1e-5
    assert a > left and c < right and z > bottom and t < top
    return [
        int(right - left),
        int(top - bottom),
        round((left + right) / 2),
        round((top + bottom) / 2 - location[2, 3]),
    ]


def verify():
    settings = geom.settings()
    settings.set("use-world-coords", True)
    settings.set("weld-vertices", True)
    systems = {}
    solids = {}
    walls = {}
    branches = {}
    records = {}
    guids = {}
    stats = Counter()
    rooms = {}
    for group in ["Civil", "Services"]:
        f = ifc.open(str(ROOT / "models" / ("Faculty-" + group + ".ifc")))
        if group == "Civil":
            rooms = {r.Name: r.LongName for r in f.by_type("IfcSpace")}
            with (ROOT / "quantities" / "Faculty-rooms.csv").open(
                encoding="utf-8-sig"
            ) as fp:
                schedule = {r["Room ID"]: r["Name"] for r in csv.DictReader(fp)}
            assert rooms == schedule
            for category, cls in [("doors", "IfcDoor"), ("windows", "IfcWindow")]:
                objects = {o.Tag: o for o in f.by_type(cls)}
                with (ROOT / "quantities" / ("Faculty-" + category + ".csv")).open(
                    encoding="utf-8-sig"
                ) as fp:
                    records_csv = list(csv.DictReader(fp))
                assert len(records_csv) == len(objects)
                for row in records_csv:
                    o = objects[row["Tag"]]
                    assert [o.OverallWidth, o.OverallHeight] == [
                        float(row["Width mm"]),
                        float(row["Height mm"]),
                    ]
        for obj in f.by_type("IfcElement"):
            t = obj.Tag
            assert t not in solids
            guids[t] = obj.GlobalId
            solids[t] = volume_shape(obj, settings)
            stats[group] += 1
            if obj.is_a("IfcWall"):
                walls[t] = obj
            if group == "Services" and t.endswith("-B"):
                branches[t] = obj
            ps = get_pset(obj, "BayLab_Study")
            systems[t] = ps.get("Service", "")
            if ps.get("RateID"):
                q = get_pset(obj, "BayLab_Takeoff", qtos_only=True)
                key = next(k for k in q if k != "id")
                qty = q[key] / (1000 if key == "Length" else 1)
                records[(t, ps["RateID"])] = qty
                if key == "Volume":
                    error = abs(solids[t].volume() - qty)
                    assert error < max(0.0008, qty * 0.00005), (t, error)
                if ps.get("BendAllowance"):
                    records[t, "DB" if ps["RateID"] == "DU" else "FB"] = ps[
                        "BendAllowance"
                    ]
    assert len(set(guids.values())) == len(guids)
    value = {}
    baycost = Counter()
    for scope in ["civil", "services"]:
        total = 0
        with (ROOT / "quantities" / ("Faculty-" + scope + ".csv")).open(
            encoding="utf-8-sig"
        ) as fp:
            for row in csv.DictReader(fp):
                key = row["IFC tag"], row["Rate ID"]
                qty = records.pop(key)
                assert abs(qty - float(row["Quantity"])) < 1e-6, (key, qty, row)
                cost = qty * float(row["Sample HKD/unit"])
                assert abs(cost - float(row["Sample HKD"])) < 1e-5
                total += cost
                if row["Level"] == "4" and row["Bay"] and scope == "services":
                    baycost[row["Bay"]] += cost
        value[scope] = round(total, 2)
    assert not records
    assert (
        all(round(cost, 2) == 18202.88 for cost in baycost.values())
        and len(baycost) == 2
    )
    level4 = ifc.open(str(ROOT / "models" / "Level04-Combined.ifc"))
    assert {o.Tag: o.GlobalId for o in level4.by_type("IfcElement")} == {
        k: v for k, v in guids.items() if k.startswith("04-")
    }
    # Sweep along Z and retain XY world-box intersections for solid testing.
    bounds = {tag: m.bounding_box() for tag, m in solids.items()}
    boxes = sorted(bounds, key=lambda k: bounds[k][2])
    active = []
    tests = Counter()
    intentional = Counter()
    hits = []
    for a in boxes:
        aa = bounds[a]
        active = [b for b in active if bounds[b][5] > aa[2] + 1e-5]
        for b in active:
            bb = bounds[b]
            if any(
                min(aa[j + 3], bb[j + 3]) - max(aa[j], bb[j]) < 1e-5 for j in (0, 1)
            ):
                continue
            sysA, sysB = systems[a], systems[b]
            zone = (
                "Services / civil"
                if bool(sysA) != bool(sysB)
                else ("Civil / civil" if not sysA else "Service / service")
            )
            tests[zone] += 1
            overlap = (solids[a] ^ solids[b]).volume()
            if overlap > 1e-7:
                same = sysA and sysA == sysB
                if same and planned_joint(a, b):
                    intentional[sysA] += 1
                else:
                    hits.append((a, b, round(overlap, 7), zone))
        active.append(a)
    events = review_openings(settings)
    reg = []
    for lvl in range(1, 9):
        for branch, wall in events:
            floor = f"{lvl:02d}-"
            tag = floor + branch[3:]
            # Match the wall by crossing geometry instead of a guessed sequence number.
            branch_box = bounds[tag]
            x = (branch_box[0] + branch_box[3]) / 2
            targets = [
                key
                for key in walls
                if key.startswith(floor)
                and bounds[key][0] < x < bounds[key][3]
                and abs(bounds[key][1] - 16.5) < 1e-4
                and abs(bounds[key][4] - 16.6) < 1e-4
            ]
            assert len(targets) == 1, (tag, targets)
            target = targets[0]
            if lvl == 4:
                assert target == wall
            box = bounds[target]
            uncut = manifold.Manifold.cube(
                [box[k + 3] - box[k] for k in range(3)]
            ).translate(box[:3])
            assert (uncut ^ solids[tag]).volume() > 1e-7
            assert (solids[target] ^ solids[tag]).volume() <= 1e-7
            size = {"CW-B": 150, "FW-B": 265, "SP-B": 180, "CT-B": 280}[tag[3:]]
            reg.append(
                [
                    f"OP-{len(reg) + 1:02d}",
                    lvl,
                    tag,
                    guids[tag],
                    target,
                    guids[target],
                    *measure_void(walls[target], branches[tag], size),
                    "Nominal solids clear",
                    "Check sleeve, fire stopping and authority requirements",
                ]
            )
    with (ROOT / "quantities" / "Opening-register.csv").open(
        "w", encoding="utf-8-sig", newline=""
    ) as fp:
        w = csv.writer(fp)
        w.writerow(
            [
                "Issue ID",
                "Level",
                "Branch tag",
                "Branch GlobalId",
                "Wall tag",
                "Wall GlobalId",
                "Opening width mm",
                "Height mm",
                "Centre X mm",
                "Centre Z above floor mm",
                "Geometry check",
                "Review still needed",
            ]
        )
        w.writerows(reg)
    print("Projected bill and entity verification", dict(stats), value, dict(baycost))
    print("Narrow phase tests", dict(tests), "same system junctions", dict(intentional))
    print("Other clashes", len(hits))
    for h in hits[:35]:
        print(h)
    result = {
        "Elements": dict(stats),
        "Spaces": len(rooms),
        "SampleHKD": value,
        "Level04BaysHKD": {k: round(v, 2) for k, v in baycost.items()},
        "SolidTests": dict(tests),
        "SameSystemJunctions": dict(intentional),
        "VerifiedShaftOpenings": len(reg),
        "OtherOverlaps": hits,
        "Scope": "Generated civil and services solids. Bounding overlap threshold 0.01 mm. Volume threshold 1e-7 m3. Site and IfcSpace volumes excluded. Nominal same-system connections reported separately. No compliance judgement.",
    }
    assert not hits, "Review the remaining intersections"
    (ROOT / "quantities" / "model-audit.json").write_text(
        json.dumps(result, indent=2) + "\n"
    )
    return result


if __name__ == "__main__":
    verify()
