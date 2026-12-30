"""Audit extracted IFC solids, independently of the route-search code.

Run python tools/audit_ifc.py models/*.ifc from BayLab.
Only the isolated corridor files carry the BayLabStudy property.
"""

import argparse
from itertools import combinations
import json
from pathlib import Path
import numpy as np
import ifcopenshell as ifc
import ifcopenshell.geom as geom
import ifcopenshell.util.element as element
import ifcopenshell.validate as validation
import manifold3d as manifold


def volume_shape(obj, settings):
    shape = geom.create_shape(settings, obj)
    xyz = np.array(shape.geometry.verts, dtype=np.float32).reshape(-1, 3)
    faces = np.array(shape.geometry.faces, dtype=np.uint32).reshape(-1, 3)
    mesh = manifold.Mesh(xyz, faces)
    mesh.merge()
    solid = manifold.Manifold(mesh)
    if solid.status() != manifold.Error.NoError or solid.volume() <= 0:
        raise ValueError(f"Invalid solid for {obj.Name} ({obj.GlobalId})")
    return solid


def inspect(file, express=False):
    model = ifc.open(str(file))
    roots = model.by_type("IfcRoot")
    assert len(set(r.GlobalId for r in roots)) == len(roots), "Duplicate GlobalId"
    log = validation.json_logger()
    validation.validate(model, log, express_rules=express)
    if log.statements:
        print(log.statements[0])
        raise ValueError(f"{len(log.statements)} schema errors in {file.name}")
    settings = geom.settings()
    settings.set("use-world-coords", True)
    settings.set("weld-vertices", True)
    objects = model.by_type("IfcElement")
    result = dict(file=file.name, schema=model.schema, objects=len(objects))
    ref = next((o for o in objects if o.Tag == "B-01"), None)
    params = element.get_pset(ref, "CorridorStudy", "BayLabStudy") if ref else None
    if not params:
        return result
    state = json.loads(params)
    inputs = state["inputs"]
    shapes = {o.Name: volume_shape(o, settings) for o in objects}
    assert len(shapes) == len(objects)
    services = model.by_type("IfcPipeSegment") + model.by_type("IfcDuctSegment")
    beams = model.by_type("IfcBeam")
    gaps = []
    hits = []
    overlaps = []
    for a, b in combinations(objects, 2):
        if a not in services and b not in services:
            continue
        sa, sb = shapes[a.Name], shapes[b.Name]
        volume = (sa ^ sb).volume()
        if a.Name[:5] == b.Name[:5]:
            # Adjacent mitred pieces may touch but cannot share material.
            if volume > 1e-7:
                overlaps.append([a.Name, b.Name, round(volume, 8)])
            continue
        if volume > 1e-8:
            hits.append([a.Name, b.Name, round(volume, 7)])
        gaps.append(sa.min_gap(sb, 3.0) * 1000)
    if overlaps:
        raise ValueError(f"Overlapping same-service segments {overlaps}")
    headroom = min(
        min(shapes[o.Name].bounding_box()[2] * 1000 for o in beams),
        min(
            shapes[o.Name].bounding_box()[2] * 1000 - inputs["under"] for o in services
        ),
    )
    for o in services:
        box = shapes[o.Name].bounding_box()
        gaps.extend([box[1] * 1000, inputs["width"] - box[4] * 1000])
    result.update(
        intersections=hits, clear_mm=round(headroom, 2), gap_mm=round(min(gaps), 2)
    )
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="+", type=Path)
    parser.add_argument(
        "--express", action="store_true", help="Also evaluate IFC EXPRESS rules"
    )
    args = parser.parse_args()
    for path in args.files:
        print(json.dumps(inspect(path, args.express)), flush=True)
