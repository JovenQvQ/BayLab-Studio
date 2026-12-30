"""Read the three Level 04 parallel services used in the bay transfer check.

The combined model supplies the corridor and floor datum. Compare every
profile and placement with the separate services IFC before writing the
local Y/Z sections. All returned lengths are millimetres.
"""

import json
from pathlib import Path

import ifcopenshell as ifc
import numpy as np
from ifcopenshell import geom
from ifcopenshell.util.element import get_container, get_pset
from ifcopenshell.util.placement import get_axis2placement, get_local_placement
from ifcopenshell.util.unit import calculate_unit_scale

ROOT = Path(__file__).resolve().parents[1]
TAGS = ("04-CW-M", "04-SP-M", "04-CT-M")


def vertices(obj, settings):
    shape = geom.create_shape(settings, obj)
    return np.array(shape.geometry.verts).reshape(-1, 3) * 1000


def check(actual, expected, label):
    np.testing.assert_allclose(actual, expected, rtol=0, atol=1e-5, err_msg=label)


def read_model(name, settings):
    model = ifc.open(str(ROOT / "models" / name))
    check(calculate_unit_scale(model), 0.001, name + " length unit")
    (level,) = [s for s in model.by_type("IfcBuildingStorey") if s.Name == "Level 04"]
    ffl = get_local_placement(level.ObjectPlacement)[2, 3]
    check([level.Elevation, ffl], [11280, 11280], name + " Level 04")
    elements = {}
    for obj in model.by_type("IfcElement"):
        if obj.Tag and obj.Tag.startswith("04-"):
            if obj.Tag in elements:
                raise ValueError("Duplicate tag " + obj.Tag)
            elements[obj.Tag] = obj

    # The inlet and outlet faces delimit each 12 m bay in both IFCs.
    spans = []
    for bay, start in [("W", 12000), ("E", 36000)]:
        for service in ["SD", "FW"]:
            prefix = f"04-{bay}-{service}-04-"
            a = vertices(elements[prefix + "01"], settings)[:, 0].min()
            b = vertices(elements[prefix + "05"], settings)[:, 0].max()
            check([a, b], [start, start + 12000], prefix + "bay limits")
            spans.append((round(a), round(b)))

    if name == "Level04-Combined.ifc":
        (space,) = [s for s in model.by_type("IfcSpace") if s.Name == "04-C"]
        room = vertices(space, settings)
        floor = vertices(elements["04-SL"], settings)
        check([room[:, 2].min(), floor[:, 2].max()], [ffl, ffl], "Finished floor")
        check([room[:, 1].min(), room[:, 1].max()], [11000, 14000], "Corridor Y")

    rows = []
    for tag in TAGS:
        obj = elements[tag]
        if get_container(obj) != level:
            raise ValueError(tag + " belongs to a different storey")
        (body,) = obj.Representation.Representations
        (solid,) = body.Items
        if not solid.is_a("IfcExtrudedAreaSolid"):
            raise ValueError(tag + " must be a single extrusion")
        pose = get_local_placement(obj.ObjectPlacement) @ get_axis2placement(
            solid.Position
        )
        profile = solid.SweptArea
        check(get_axis2placement(profile.Position), np.eye(4), tag + " profile origin")
        check(
            solid.ExtrudedDirection.DirectionRatios, [0, 0, 1], tag + " local extrusion"
        )
        x, y, z = pose[:3, 3]
        mesh = vertices(obj, settings)
        props = get_pset(obj, "BayLab_Study")
        if tag == "04-CT-M":
            if not obj.is_a("IfcCableCarrierSegment") or not profile.is_a(
                "IfcRectangleProfileDef"
            ):
                raise ValueError("Expected rectangular tray " + tag)
            check(pose[:3, :3], np.eye(3), tag + " orientation")
            left, right = x - profile.XDim / 2, x + profile.XDim / 2
            width, height, radius = profile.YDim, solid.Depth, 0
            z += height / 2
            check(
                mesh.min(0), [left, y - width / 2, z - height / 2], tag + " lower bound"
            )
            check(
                mesh.max(0),
                [right, y + width / 2, z + height / 2],
                tag + " upper bound",
            )
            check(
                [width, height], [props["WidthMm"], props["HeightMm"]], tag + " profile"
            )
        else:
            if not obj.is_a("IfcPipeSegment") or not profile.is_a(
                "IfcCircleProfileDef"
            ):
                raise ValueError("Expected round pipe " + tag)
            check(pose[:3, 2], [1, 0, 0], tag + " axis")
            left, right = x, x + solid.Depth
            # Mesh bounds can miss the diameter. Use the analytic circle and
            # verify each tessellated vertex lies on its cylindrical surface.
            radius = profile.Radius
            width = height = 2 * radius
            check(np.hypot(mesh[:, 1] - y, mesh[:, 2] - z), radius, tag + " radius")
            check(width, props["DiameterMm"], tag + " diameter")
        check([left, right], [mesh[:, 0].min(), mesh[:, 0].max()], tag + " mesh span")
        check(
            [left, right, right - left],
            [1000, 59000, props["LengthMm"]],
            tag + " X span",
        )
        if any(left > a or right < b for a, b in spans):
            raise ValueError(tag + " does not span both bays")
        values = [y - 11000, z - ffl, width, height, radius]
        check(values, np.rint(values), tag + " whole millimetres")
        rows.append(
            {
                "tag": tag,
                "guid": obj.GlobalId,
                "name": obj.Name,
                "y": round(values[0]),
                "z": round(values[1]),
                "width": round(width),
                "height": round(height),
                "radius": round(radius),
            }
        )
    return rows


def extract():
    settings = geom.settings()
    settings.set("use-world-coords", True)
    rows = read_model("Level04-Combined.ifc", settings)
    if rows != read_model("Faculty-Services.ifc", settings):
        raise ValueError(
            "Level 04 service identities or sections differ between IFC exports"
        )
    out = ROOT / "quantities" / "Parallel-services.json"
    out.write_text(json.dumps(rows, indent=2) + "\n", encoding="utf-8")
    print(
        "Matched three parallel services in two IFC exports across both Level 04 bays."
    )


if __name__ == "__main__":
    extract()
