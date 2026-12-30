"""Read the triangles from the exported IFCs for the fly-through.
This is a render cache in metres. Keep the IFC files as the model of record.
"""

from pathlib import Path
import json, sys
import ifcopenshell as ifc
import ifcopenshell.geom as geom
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from faculty import Faculty, COLOURS, ROOT

m = Faculty()
lookup = {o.tag: o.material for o in m.site + m.civil + m.mep}
settings = geom.settings()
settings.set(settings.USE_WORLD_COORDS, True)
settings.set(settings.WELD_VERTICES, True)
cache = Path(sys.argv[1])
result = {"colours": COLOURS, "paths": m.paths, "models": {}}
for name in [
    "Faculty-Civil",
    "Faculty-Services",
    "Site-Logistics",
    "Core-before",
    "Core-after",
    "West-before",
    "West-drop",
    "West-least-cost",
    "West-shared",
    "East-copy",
    "East-least-cost",
    "East-shared",
]:
    path = (cache if name in ["West-drop", "East-copy"] else ROOT / "models") / (
        name + ".ifc"
    )
    f = ifc.open(str(path))
    objects = []
    for piece in f.by_type("IfcElement"):
        if piece.is_a("IfcFeatureElement"):
            continue
        tag = piece.Tag
        material = lookup.get(tag)
        if not material:
            material = {
                "SD": "duct",
                "FW": "hydrant",
                "B-": "spine" if tag == "B-01" else "beam",
                "F-": "slab",
            }[tag[:2]]
        shape = geom.create_shape(settings, piece)
        xyz = np.round(np.array(shape.geometry.verts), 6).tolist()
        objects.append([tag, material, xyz, shape.geometry.faces])
    result["models"][name] = objects
    print(name, len(objects), flush=True)
(cache / "mesh.json").write_text(json.dumps(result, separators=(",", ":")))
