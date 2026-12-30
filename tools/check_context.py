"""Independently measure three routing cases against the Level 04 IFC solids.

Run from BayLab with python tools/check_context.py. Node supplies the same IFC
export as the lab for the two trials. No building files are edited.
"""

import json
import subprocess
from pathlib import Path

import ifcopenshell as ifc
from audit_ifc import volume_shape
from extract_context import TAGS
from ifcopenshell import geom

ROOT = Path(__file__).resolve().parents[1]


def trial(bay, offset):
    # Construct only the replacement services. Never combine alternative
    # revisions when billing the original Level 04 model.
    js = """
    import { study } from './src/core.mjs';
    import { review, east } from './src/search.mjs';
    import { exportModel } from './src/exchange.mjs';
    const p=process.argv[1]==='West'?review:east;
    const v=Number(process.argv[2]);
    process.stdout.write(exportModel(p,study(p,3,[v,v])));
    """
    text = subprocess.check_output(
        ["node", "--input-type=module", "-e", js, bay, str(offset)],
        text=True,
        cwd=ROOT,
    )
    return ifc.file.from_string(text)


def inspect():
    settings = geom.settings()
    settings.set("use-world-coords", True)
    settings.set("weld-vertices", True)
    level = ifc.open(str(ROOT / "models" / "Level04-Combined.ifc"))
    objects = {o.Tag: o for o in level.by_type("IfcElement")}
    fixed = {tag: volume_shape(objects[tag], settings) for tag in TAGS}
    measured = {}
    for bay, x in (("West", 12), ("East", 36)):
        cases = {
            "shared": ifc.open(str(ROOT / "models" / (bay + "-shared.ifc"))),
            "620": trial(bay, 620),
            "800": trial(bay, 800),
        }
        for name, model in cases.items():
            runs = {"SD": [], "FW": []}
            for item in model.by_type("IfcElement"):
                if item.Tag[:2] not in runs:
                    continue
                # Shape coordinates are in metres after IfcOpenShell conversion.
                placed = volume_shape(item, settings).translate((x, 11, 11.28))
                if name == "shared":
                    key = "04-" + bay[0] + "-" + item.Tag
                    original = volume_shape(objects[key], settings)
                    # Compare the transformed run with the building's actual segment.
                    delta = (original - placed).volume() + (placed - original).volume()
                    assert delta < 0.000005, (key, delta)
                runs[item.Tag[:2]].append(placed)
            assert all(len(v) == 5 for v in runs.values())
            gaps, hits = {}, set()
            for kind, segments in runs.items():
                for tag, obstacle in fixed.items():
                    key = kind + "/" + tag
                    if sum((s ^ obstacle).volume() for s in segments) > 1e-7:
                        hits.add(key)
                    gaps[key] = min(s.min_gap(obstacle, 4) for s in segments) * 1000
            if name == "800":
                assert hits == {"SD/04-CW-M", "FW/04-SP-M"}, hits
            else:
                assert not hits, hits
                # IFC pipes use polygon facets. Allow 1 mm against analytic circles.
                expected = 170 if name == "shared" else 25.333
                assert abs(min(gaps.values()) - expected) < 1, gaps
            measured[bay + " " + name] = {
                pair: "Overlap" if pair in hits else round(gap, 2)
                for pair, gap in gaps.items()
            }
    return measured


if __name__ == "__main__":
    print(json.dumps(inspect(), indent=2))
