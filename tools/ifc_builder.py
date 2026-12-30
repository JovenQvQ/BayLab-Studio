"""Write native IFC4 teaching models with stable IDs, properties and quantities."""

from collections import defaultdict
from functools import lru_cache
import math, uuid, json
import ifcopenshell as ifc
from faculty import Faculty, ROOT, COLOURS, RATES, H


def gid(key):
    return ifc.guid.compress(
        uuid.uuid5(uuid.NAMESPACE_URL, "baylab/teaching/v2/" + key).hex
    )


TYPES = {
    "IfcBeam": "BEAM",
    "IfcSlab": "FLOOR",
    "IfcColumn": "COLUMN",
    "IfcFooting": "PAD_FOOTING",
    "IfcWall": "STANDARD",
    "IfcWindow": "WINDOW",
    "IfcDoor": "DOOR",
    "IfcPipeSegment": "RIGIDSEGMENT",
    "IfcDuctSegment": "RIGIDSEGMENT",
    "IfcShadingDevice": "AWNING",
    "IfcUnitaryEquipment": "SPLITSYSTEM",
    "IfcStairFlight": "STRAIGHT",
    "IfcCableCarrierSegment": "CABLETRAYSEGMENT",
    "IfcElectricDistributionBoard": "DISTRIBUTIONBOARD",
    "IfcSolarDevice": "SOLARPANEL",
    "IfcBuildingElementProxy": "NOTDEFINED",
    "IfcSpace": "INTERNAL",
}


class Writer:
    def __init__(self, name):
        self.name = name
        self.f = ifc.file(schema="IFC4")
        self.f.header.file_name.name = name + ".ifc"
        self.f.header.file_name.author = ("Teaching example",)
        self.f.header.file_name.organization = ("BIM studio",)
        self.f.header.file_name.originating_system = "BayLab parametric case study"
        self.c = c = self.f.create_entity
        self.origin = self.axes((0, 0, 0))
        self.origin2 = c(
            "IfcAxis2Placement2D", self.point((0, 0)), self.direction((1, 0))
        )
        context = c(
            "IfcGeometricRepresentationContext",
            None,
            "Model",
            3,
            1e-5,
            self.origin,
            self.direction((0, 1)),
        )
        self.body = c(
            "IfcGeometricRepresentationSubContext",
            ContextIdentifier="Body",
            ContextType="Model",
            ParentContext=context,
            TargetView="MODEL_VIEW",
        )
        units = c(
            "IfcUnitAssignment",
            [
                c("IfcSIUnit", UnitType=u + "UNIT", Prefix=prefix, Name=kind)
                for u, prefix, kind in [
                    ("LENGTH", "MILLI", "METRE"),
                    ("AREA", None, "SQUARE_METRE"),
                    ("VOLUME", None, "CUBIC_METRE"),
                    ("PLANEANGLE", None, "RADIAN"),
                ]
            ],
        )
        self.project = c(
            "IfcProject",
            GlobalId=gid(name + "Project"),
            Name=name,
            Description="Synthetic faculty building. Concept study in mm.",
            Phase="Practice",
            RepresentationContexts=[context],
            UnitsInContext=units,
        )
        self.site = c(
            "IfcSite",
            GlobalId=gid(name + "Site"),
            Name="Practice plot",
            ObjectPlacement=self.place(None),
            CompositionType="ELEMENT",
        )
        self.building = c(
            "IfcBuilding",
            GlobalId=gid(name + "Faculty"),
            Name="Faculty building",
            ObjectPlacement=self.place(self.site),
            CompositionType="ELEMENT",
        )
        self.relate(self.project, [self.site], "toSite")
        self.relate(self.site, [self.building], "toBuilding")
        self.floors = {}
        self.instorey = defaultdict(list)
        self.rooms = defaultdict(list)
        self.systems = defaultdict(list)
        self.kinds = defaultdict(list)

    @lru_cache(None)
    def point(self, xyz):
        return self.c("IfcCartesianPoint", tuple(map(float, xyz)))

    @lru_cache(None)
    def direction(self, d):
        return self.c("IfcDirection", tuple(map(float, d)))

    @lru_cache(None)
    def axes(self, xyz, z=(0, 0, 1), x=(1, 0, 0)):
        return self.c(
            "IfcAxis2Placement3D", self.point(xyz), self.direction(z), self.direction(x)
        )

    def place(self, parent, point=(0, 0, 0)):
        return self.c(
            "IfcLocalPlacement",
            parent.ObjectPlacement if parent else None,
            self.axes(point),
        )

    def relate(self, parent, kids, key):
        self.c("IfcRelAggregates", gid(self.name + key), None, None, None, parent, kids)

    def floor(self, level):
        if level not in self.floors:
            label = (
                "Roof"
                if level == 9
                else ("Site and foundations" if not level else f"Level {level:02d}")
            )
            z = float(max(0, level - 1) * H)
            self.floors[level] = self.c(
                "IfcBuildingStorey",
                GlobalId=gid(self.name + "L" + str(level)),
                Name=label,
                Elevation=z,
                CompositionType="ELEMENT",
                ObjectPlacement=self.place(self.building, (0, 0, z)),
            )
        return self.floors[level]

    @lru_cache(None)
    def profile(self, w, h=None):
        if not h:
            return self.c(
                "IfcCircleProfileDef", "AREA", None, self.origin2, float(w / 2)
            )
        return self.c(
            "IfcRectangleProfileDef", "AREA", None, self.origin2, float(w), float(h)
        )

    @lru_cache(None)
    def style(self, mat):
        rgb = COLOURS[mat]
        col = self.c(
            "IfcColourRgb", None, *[int(rgb[k : k + 2], 16) / 255 for k in [0, 2, 4]]
        )
        shade = self.c("IfcSurfaceStyleShading", col, 0.16 if mat == "glass" else 0.0)
        return self.c("IfcSurfaceStyle", mat, "BOTH", [shade])

    def brep(self, part):
        points = [
            self.point(tuple(round(x + y, 6) for x, y in zip(part["start"], v)))
            for v in part["vertices"]
        ]
        faces = []
        for order in part["faces"]:
            loop = self.c("IfcPolyLoop", [points[j] for j in order])
            faces.append(self.c("IfcFace", [self.c("IfcFaceOuterBound", loop, True)]))
        return self.c("IfcFacetedBrep", self.c("IfcClosedShell", faces))

    def representation(self, o):
        solids = []
        kind = "SweptSolid"
        up = self.direction((0, 0, 1))
        for box in o.boxes:
            x, y, z, u, v, w = box
            pos = self.axes(((x + u) / 2, (y + v) / 2, z))
            solids.append(
                self.c(
                    "IfcExtrudedAreaSolid",
                    self.profile(u - x, v - y),
                    pos,
                    up,
                    float(w - z),
                )
            )
        if o.pipe:
            a, b, r = o.pipe
            length = math.dist(a, b)
            d = tuple((v - u) / length for u, v in zip(a, b))
            ref = (0, 1, 0) if abs(d[1]) < 0.001 else (1, 0, 0)
            if abs(d[0] * ref[0] + d[1] * ref[1]) > 0.001:
                norm = math.hypot(d[0], d[1])
                ref = (d[1] / norm, -d[0] / norm, 0)
            pos = self.axes(tuple(a), d, ref)
            solids.append(
                self.c(
                    "IfcExtrudedAreaSolid", self.profile(r * 2), pos, up, float(length)
                )
            )
        if o.pieces:
            kind = "Brep"
            solids.append(self.brep(o.pieces))
        assert solids, o.tag
        for s in solids:
            self.c("IfcStyledItem", s, [self.style(o.material)], None)
        rep = self.c("IfcShapeRepresentation", self.body, "Body", kind, solids)
        return self.c("IfcProductDefinitionShape", None, None, [rep])

    def properties(self, o, e):
        c = self.c
        values = {"Tag": o.tag, "PracticeModel": True, "Level": o.level, **o.extra}
        if o.system:
            values["Service"] = o.system
        if o.bill:
            values["RateID"] = o.bill
        props = []
        for key, v in values.items():
            if key.endswith("Mm"):
                val = c("IfcLengthMeasure", float(v))
            elif key.endswith("M2"):
                val = c("IfcAreaMeasure", float(v))
            elif isinstance(v, bool):
                val = c("IfcBoolean", v)
            elif type(v) in [int, float]:
                val = c("IfcReal", float(v))
            else:
                val = c("IfcLabel", str(v))
            props.append(c("IfcPropertySingleValue", key, None, val, None))
        ps = c("IfcPropertySet", gid("data" + o.tag), None, "BayLab_Study", None, props)
        c("IfcRelDefinesByProperties", gid("rel" + o.tag), None, None, None, [e], ps)
        if not o.bill:
            return
        title, unit, _ = RATES[o.bill]
        kind = {"m": "Length", "m2": "Area", "m3": "Volume", "no.": "Count"}[unit]
        quantity = float(o.quantity) * (1000 if unit == "m" else 1)
        q = c("IfcQuantity" + kind, kind, title, None, quantity, None)
        qset = c(
            "IfcElementQuantity",
            gid("qto" + o.tag),
            None,
            "BayLab_Takeoff",
            None,
            "Modelled scope only",
            [q],
        )
        c("IfcRelDefinesByProperties", gid("qr" + o.tag), None, None, None, [e], qset)

    def add(self, o):
        storey = self.floor(o.level)
        attrs = dict(
            GlobalId=gid("product" + o.tag),
            Name=o.title,
            ObjectPlacement=self.place(storey),
            Representation=self.representation(o),
        )
        if o.ifc == "IfcSpace":
            attrs.update(
                Name=o.extra["RoomID"], LongName=o.title, CompositionType="ELEMENT"
            )
        else:
            attrs.update(Tag=o.tag)
        if o.ifc in TYPES:
            attrs.update(PredefinedType=TYPES[o.ifc])
        if o.ifc == "IfcSlab" and o.level == 9:
            attrs["PredefinedType"] = "ROOF"
        if o.ifc == "IfcFireSuppressionTerminal":
            attrs["PredefinedType"] = (
                "SPRINKLER" if o.material == "sprinkler" else "FIREHYDRANT"
            )
        if o.ifc == "IfcStairFlight":
            attrs.update(
                NumberOfRisers=10,
                NumberOfTreads=10,
                RiserHeight=188.0,
                TreadLength=240.0,
            )
        if o.ifc in ["IfcWindow", "IfcDoor"]:
            attrs.update(
                OverallHeight=float(o.extra["HeightMm"]),
                OverallWidth=float(o.extra["WidthMm"]),
            )
        element = self.c(o.ifc, **attrs)
        self.properties(o, element)
        if o.ifc == "IfcSpace":
            self.rooms[o.level].append(element)
        else:
            self.instorey[o.level].append(element)
        if o.system:
            self.systems[o.system].append(element)

    def finish(self):
        self.relate(
            self.building, [self.floors[k] for k in sorted(self.floors)], "toFloors"
        )
        for level, objects in self.instorey.items():
            self.c(
                "IfcRelContainedInSpatialStructure",
                gid(self.name + "contain" + str(level)),
                None,
                None,
                None,
                objects,
                self.floors[level],
            )
        for level, objects in self.rooms.items():
            self.relate(self.floors[level], objects, "space" + str(level))
        for sys, objects in self.systems.items():
            group = self.c("IfcSystem", GlobalId=gid("sys" + sys), Name=sys)
            self.c(
                "IfcRelAssignsToGroup",
                gid(self.name + "members" + sys),
                None,
                None,
                None,
                objects,
                None,
                group,
            )
        dst = ROOT / "models" / (self.name + ".ifc")
        self.f.write(str(dst))
        print(self.name, dst.stat().st_size, flush=True)
        for fn in [self.point, self.direction, self.axes, self.profile, self.style]:
            fn.cache_clear()

    def save(self, objects):
        for obj in objects:
            self.add(obj)
        self.finish()


def core_excerpt(m):
    tags = ["WALL-" + str(i) for i in range(37, 45)] + [
        "D-HWT",
        "D-HEL",
        "CW-B",
        "FW-B",
        "SP-B",
        "CT-B",
        "CW-R",
        "FW-R",
        "SO-R",
        "SP-R",
        "CT-R",
    ]
    return [o for o in m.civil + m.mep if o.level == 4 and o.code in tags]


def context_files(m):
    yield "Core-before", core_excerpt(Faculty(shaft_openings=False))
    yield "Core-after", core_excerpt(m)
    yield "Faculty-Civil", m.civil
    yield "Faculty-Services", m.mep
    yield "Level04-Combined", [o for o in m.civil + m.mep if o.level == 4]
    exterior = [
        o
        for o in m.civil
        if o.material in ("wall", "glass", "shade", "solar", "column")
        or o.code in ["SL", "D-MAIN"]
        or o.code.startswith("D-EXIT")
    ]
    yield "Site-Logistics", exterior + m.site


if __name__ == "__main__":
    from sys import argv

    model = Faculty()
    model.schedules()
    for name, objs in context_files(model):
        if len(argv) == 1 or name in argv[1:]:
            Writer(name).save(objs)
    ctx = [
        {
            "id": "floor",
            "path": "Level04-Combined.ifc",
            "name": "Level 04 · Combined model",
        },
        {
            "id": "site",
            "path": "Site-Logistics.ifc",
            "name": "Construction site · Layout",
        },
        {
            "id": "core-before",
            "path": "Core-before.ifc",
            "name": "Shaft walls · Before openings",
        },
        {
            "id": "core-after",
            "path": "Core-after.ifc",
            "name": "Shaft walls · After openings",
        },
    ]
    (ROOT / "models" / "context.json").write_text(json.dumps(ctx, indent=2) + "\n")
