"""Parametric teaching building. All geometry uses storey-local millimetres.
The sample is independent of any issued structure or licensed authoring file.
"""

from pathlib import Path
from dataclasses import dataclass, field
from itertools import product
from collections import Counter
import json, math, csv

ROOT = Path(__file__).resolve().parent.parent
W, D, H = 60000, 25000, 3760
XS = (200, 6000, 12000, 15400, 20600, 27000, 33000, 39400, 44600, 48000, 54000, 59800)
YS = (200, 5600, 10800, 14200, 19400, 24800)
BAYS = {"West": 12000, "East": 36000}
DETAIL = {
    key: json.loads((ROOT / "studies" / f"{key}-detail.json").read_text())
    for key in BAYS
}
STAIRS = [(1000, 6100, 4600, 9600), (55400, 6100, 59000, 9600)]
SHAFTS = [
    ("L1", "Lift 1", (24400, 16400, 26500, 18700)),
    ("L2", "Lift 2", (27500, 16400, 29600, 18700)),
    ("WT", "Wet riser", (30300, 16600, 31900, 18100)),
    ("EL", "Power riser", (33400, 16600, 34300, 18100)),
    ("LV", "Data riser", (34600, 16600, 35700, 18100)),
    ("PA", "Air shaft A", (650, 2400, 1450, 3300)),
    ("PB", "Air shaft B", (58550, 2400, 59350, 3300)),
]
COLOURS = {
    "column": "8999a6",
    "beam": "9aabb9",
    "spine": "516d87",
    "slab": "d9e0e3",
    "footing": "6e838e",
    "wall": "ecebe5",
    "inside": "e1e6e4",
    "shaft": "9dabb1",
    "door": "af7145",
    "lift": "687986",
    "glass": "468497",
    "shade": "d58b4a",
    "frame": "265362",
    "stair": "adbcc0",
    "rail": "334f5c",
    "duct": "119d97",
    "hydrant": "ed6538",
    "sprinkler": "be4261",
    "power": "c99824",
    "board": "99771e",
    "cold": "3a8cca",
    "rain": "658898",
    "waste": "635748",
    "ac": "96b9c0",
    "press": "577fa2",
    "ground": "d2d9cf",
    "road": "71828b",
    "reserve": "bdcab7",
    "temp": "e9ebdf",
    "tempRoof": "286c80",
    "storage": "cb813f",
    "crane": "edaf29",
    "cab": "325063",
    "fence": "537772",
    "cargo": "607784",
    "stripe": "f4edcf",
    "safety": "cb4b3e",
    "green": "79ad81",
    "solar": "195871",
    "paving": "b9c4c0",
    "route": "f4cf63",
    "letter": "e4f7f7",
    "axle": "303945",
}
# Unit rates are teaching values shared with the editable workbook.
RATES = {
    "FND": ("Isolated footings", "m3", 1160),
    "COL": ("Concrete columns", "m3", 1320),
    "BM": ("Concrete beams", "m3", 1410),
    "SL": ("Slabs less modelled openings", "m3", 1130),
    "ST": ("Stair flights and landings", "m3", 1650),
    "EW": ("External wall panels", "m2", 690),
    "IW": ("Internal walls and shaft panels", "m2", 415),
    "DR": ("Door openings with leaf", "no.", 3950),
    "WD": ("Glazing and frames", "m2", 1240),
    "SH": ("External shade projection", "m2", 820),
    "DU": ("Smoke duct skin", "m2", 520),
    "FW": ("Fire main, OD 160", "m", 380),
    "DB": ("Duct turn allowance", "no.", 480),
    "FB": ("Fire main turn allowance", "no.", 150),
    "CW": ("Cold water, OD 60", "m", 166),
    "HY80": ("Hydrant branch, OD 80", "m", 218),
    "SP40": ("Sprinkler drops, OD 40", "m", 132),
    "SO": ("Soil riser, OD 110", "m", 240),
    "RW": ("Rainwater, OD 120", "m", 202),
    "SP": ("Sprinkler main, OD 90", "m", 248),
    "CT": ("Power cable tray", "m", 238),
    "BD": ("Distribution board", "no.", 3640),
    "AC": ("Wall-mounted AC unit", "no.", 5300),
    "PR": ("Stair air riser skin", "m2", 510),
    "HY": ("Hydrant cabinet", "no.", 1850),
    "HS": ("Sprinkler head", "no.", 160),
}


def rect(xy, z0, z1):
    x, y, u, v = xy
    return (x, y, z0, u, v, z1)


def subtract(b, cut):
    """Disjoint boxes covering b minus a rectangular opening."""
    lo = list(b[:3])
    hi = list(b[3:])
    if any(cut[i] >= hi[i] or cut[i + 3] <= lo[i] for i in range(3)):
        return [b]
    pieces = []
    for i in [0, 1, 2]:
        if lo[i] < cut[i]:
            end = hi.copy()
            end[i] = cut[i]
            pieces.append(tuple(lo + end))
            lo[i] = cut[i]
        if hi[i] > cut[i + 3]:
            start = lo.copy()
            start[i] = cut[i + 3]
            pieces.append(tuple(start + hi))
            hi[i] = cut[i + 3]
    return pieces


def carve(parts, cuts):
    for cut in cuts:
        parts = [piece for b in parts for piece in subtract(b, cut)]
    return parts


def volume(boxes):
    return sum(math.prod(b[i + 3] - b[i] for i in range(3)) for b in boxes) / 1e9


def square(x, y, s):
    return (x - s / 2, y - s / 2, x + s / 2, y + s / 2)


@dataclass
class Item:
    level: int
    code: str
    title: str
    ifc: str
    material: str
    boxes: list = field(default_factory=list)
    pipe: tuple = None
    pieces: dict = None
    bill: str = ""
    quantity: float = 0
    system: str = ""
    extra: dict = field(default_factory=dict)

    @property
    def tag(self):
        return f"{self.level:02d}-{self.code}"

    @property
    def z(self):
        return max(0, self.level - 1) * H


class Faculty:
    def __init__(self, shaft_openings=True):
        self.shaft_openings = shaft_openings
        self.civil = []
        self.mep = []
        self.rooms = []
        self.doors = []
        self.windows = []
        self.site = []
        self.cols = [rect(square(x, y, 400), 0, 3140) for x, y in product(XS, YS)]
        self.lvl = 0
        self.frame_base()
        for i in range(1, 9):
            self.lvl = i
            self.slab(i)
            self.frame()
            self.program()
            self.architecture()
            self.services()
        self.lvl = 9
        self.slab(9)
        self.roof()
        self.lvl = 0
        self.logistics()
        codes = [o.tag for o in self.civil + self.mep + self.site]
        assert len(set(codes)) == len(codes), [
            k for k, v in Counter(codes).items() if v > 1
        ]

    def add(
        self,
        group,
        code,
        title,
        ifc,
        mat,
        boxes,
        bill="",
        qty=None,
        system="",
        extra=None,
        **kw,
    ):
        assert mat in COLOURS
        for box in boxes:
            assert len(box) == 6 and all(box[i] < box[i + 3] for i in range(3)), (
                code,
                box,
            )
        obj = Item(
            self.lvl,
            code,
            title,
            ifc,
            mat,
            boxes,
            bill=bill,
            quantity=volume(boxes) if qty is None else qty,
            system=system,
            extra=extra or {},
            **kw,
        )
        group.append(obj)
        return obj

    def frame_base(self):
        for i, x in enumerate(XS):
            for j, y in enumerate(YS):
                gid = str(i + 1) + chr(65 + j)
                self.add(
                    self.civil,
                    "FD-" + gid,
                    "Pad " + gid,
                    "IfcFooting",
                    "footing",
                    [rect(square(x, y, 1800), -960, -160)],
                    "FND",
                )

    def slab(self, num):
        cuts = [rect(h, -160, 0) for h in STAIRS] if 1 < num < 9 else []
        if 1 < num < 9:
            cuts += [rect(h, -160, 0) for _, _, h in SHAFTS]
        boxes = carve([(0, 0, -160, W, D, 0)], cuts)
        self.add(
            self.civil,
            "SL",
            "Roof slab" if num == 9 else "Floor slab",
            "IfcSlab",
            "slab",
            boxes,
            "SL",
            extra={"ThicknessMm": 160},
        )

    def frame(self):
        for i, x in enumerate(XS):
            for j, y in enumerate(YS):
                gid = str(i + 1) + chr(65 + j)
                self.add(
                    self.civil,
                    "C-" + gid,
                    "Column " + gid,
                    "IfcColumn",
                    "column",
                    [rect(square(x, y, 400), 0, 3140)],
                    "COL",
                )
            self.add(
                self.civil,
                f"BY-{i + 1:02d}",
                f"Cross-beam {i + 1}",
                "IfcBeam",
                "beam",
                [(x - 200, 0, 3140, x + 200, D, 3600)],
                "BM",
                extra={"WidthMm": 400, "DepthBelowSlabMm": 460},
            )
            if i == len(XS) - 1:
                continue
            for j, y in enumerate(YS):
                gid = str(i + 1) + chr(65 + j)
                self.add(
                    self.civil,
                    "BX-" + gid,
                    "Longitudinal beam " + gid,
                    "IfcBeam",
                    "beam",
                    [(x + 200, y - 200, 3140, XS[i + 1] - 200, y + 200, 3600)],
                    "BM",
                    extra={"WidthMm": 400, "DepthBelowSlabMm": 460},
                )
        for name, x in BAYS.items():
            beam = DETAIL[name]["beam"]
            off = (x, 11000, 0)
            bounds = tuple(
                pt[i] + off[i] for pt in (beam["min"], beam["max"]) for i in range(3)
            )
            self.add(
                self.civil,
                name[0] + "-B-01",
                name + " · B-01",
                "IfcBeam",
                "spine",
                [bounds],
                "BM",
                extra={
                    "Study": name,
                    "DepthBelowSlabMm": 3600 - bounds[2],
                    "WidthMm": bounds[4] - bounds[1],
                },
            )

    def program(self):
        n = self.lvl
        self.wall_lines = []
        self.apertures = []
        self.current_rooms = []

        def room(key, title, xy, door=None):
            r = {"level": n, "id": f"{n:02d}-{key}", "name": title, "xy": xy}
            self.current_rooms.append(r)
            self.rooms.append(r)
            if door:
                x, y, width = door
                self.opening(key, x, y, width, 2200, 0, "D")

        def div(box, external=False):
            self.wall_lines.append((box, external))

        room("C", "Main corridor", (200, 11000, 59800, 14000))
        # End and long perimeter walls, then corridor walls.
        for x in [0, 59800]:
            div((x, 0, 0, x + 200, D, 3140), True)
        for y in [0, 24800]:
            div((200, y, 0, 59800, y + 200, 3140), True)
        for y in [10800, 14000]:
            div((200, y, 0, 59800, y + 200, 3140))
        for x in range(6000, 60000, 6000):
            if not (n == 1 and x == 30000):
                div((x - 75, 200, 0, x + 75, 10800, 3140))
            div((x - 75, 14200, 0, x + 75, 24800, 3140))
        south = (
            [
                "Stair A",
                "Duty room",
                "Office",
                "Meeting room",
                "Entrance lobby",
                None,
                "Office",
                "Studio",
                "Training lab",
                "Stair B",
            ]
            if n == 1
            else [
                "Stair A",
                "Training lab",
                "Training lab",
                "Training lab",
                "Training lab",
                "Office",
                "Office",
                "Office",
                "Office",
                "Stair B",
            ]
        )
        north = [
            "Men’s WC",
            "Women’s WC",
            None,
            None,
            "Lift lobby",
            "Service access",
            "Network room" if n == 1 else "Lounge",
            "Meeting room" if n in (1, 2, 3) else "Training lab",
            "Office",
            "Studio" if n in (2, 4, 6) else "Meeting room",
        ]
        if n == 1:
            north[8] = "Training lab"
        dx = [3000, 7900, 13400, 19300, 25400, 31500, 37500, 43000, 49700, 57000]
        for i, x in enumerate(range(0, W, 6000)):
            a = 200 if i == 0 else x + 75
            b = x + 6000 - (200 if i == 9 else 75)
            if south[i]:
                lobby = n == 1 and i == 4
                room(
                    f"S{i + 1:02d}",
                    south[i],
                    (a, 200, 35925 if lobby else b, 10800),
                    (30000 if lobby else dx[i], 10900, 2400 if lobby else 1200),
                )
            if north[i]:
                room(
                    f"N{i + 1:02d}",
                    north[i],
                    (a, 14200, b, 24800),
                    (31500 if i == 5 else dx[i], 14100, 1200),
                )
        # Subdivide two north support modules. Back stores have separate internal doors.
        for k, base, names, centres in [
            ("03", 12000, ["Accessible WC", "Cleaner", "Supplies"], [13400, 16800]),
            (
                "04",
                18000,
                ["Drinking water", "Hot water", "Pantry store"],
                [19300, 22500],
            ),
        ]:
            div((base + 2925, 14200, 0, base + 3075, 18225, 3140))
            div((base + 75, 18225, 0, base + 5925, 18375, 3140))
            for i in range(2):
                room(
                    "N" + k + "AB"[i],
                    names[i],
                    (base + 75 + i * 3000, 14200, base + 2925 + i * 3000, 18225),
                    (centres[i], 14100, 1000),
                )
            room(
                "N" + k + "C",
                names[2],
                (base + 75, 18375, base + 5925, 24800),
                (centres[1], 18300, 900),
            )
        if n == 1:
            self.opening("MAIN", 30000, 100, 2400, 2600, 0, "D")
            for x in [3300, 56700]:
                self.opening("EXIT" + str(x // 1000), x, 100, 1200, 2200, 0, "D")
        for key, title, (a, b, c, d) in SHAFTS:
            div((a - 100, b - 100, 0, a, d + 100, 3140))
            div((c, b - 100, 0, c + 100, d + 100, 3140))
            div((a, b - 100, 0, c, b, 3140))
            div((a, d, 0, c, d + 100, 3140))
            isair = key[0] == "P"
            lift = key in ["L1", "L2"]
            width = 1100 if lift else 600
            self.opening(
                "H" + key,
                (a + c) / 2,
                d + 50 if isair else b - 50,
                width,
                2100 if lift else 1950,
                0,
                "D",
            )
            room(key, title, (a, b, c, d))
        # Select the widest opening in every bay that clears a column.
        for side, y in [("S", 100), ("N", 24900)]:
            for i in range(10):
                if side == "S" and i in (0, 4, 5, 9) and n == 1:
                    continue
                bounds = (
                    [i * 6000]
                    + [x for x in XS if i * 6000 < x < (i + 1) * 6000]
                    + [(i + 1) * 6000]
                )
                intervals = [(u + 400, v - 400) for u, v in zip(bounds, bounds[1:])]
                left, right = max(intervals, key=lambda q: q[1] - q[0])
                width = min(3600, math.floor((right - left) / 200) * 200)
                if side == "S" and i in (0, 9):
                    width = 2000
                high = side == "N" and i in (0, 1)
                self.opening(
                    f"{side}{i + 1:02d}",
                    (left + right) / 2,
                    y,
                    width,
                    900 if high else 1800,
                    1800 if high else 900,
                    "W",
                )

    def opening(self, key, x, y, width, height, sill, kind):
        n = self.lvl
        thickness = (
            100 if kind == "D" and key.startswith("H") else 150 if y == 18300 else 200
        )
        box = (
            x - width / 2,
            y - thickness / 2,
            sill,
            x + width / 2,
            y + thickness / 2,
            sill + height,
        )
        for c in self.cols:
            assert len(subtract(box, c)) == 1 and subtract(box, c)[0] == box, (
                "Column in opening",
                n,
                kind,
                key,
                box,
                c,
            )
        self.apertures.append(box)
        item = {
            "level": n,
            "tag": f"{n:02d}-{kind}-{key}",
            "key": key,
            "x": x,
            "y": y,
            "width": width,
            "height": height,
            "sill": sill,
        }
        (self.windows if kind == "W" else self.doors).append(item)
        tag = kind + "-" + key
        if kind == "D":
            self.add(
                self.civil,
                tag,
                "Door " + key,
                "IfcDoor",
                "door",
                [(box[0], y - 27, 0, box[3], y + 27, height)],
                "DR",
                1,
                extra={"WidthMm": width, "HeightMm": height},
            )
        else:
            self.add(
                self.civil,
                tag,
                "Window " + key,
                "IfcWindow",
                "glass",
                [(box[0], y - 27, sill, box[3], y + 27, sill + height)],
                "WD",
                width * height / 1e6,
                extra={"WidthMm": width, "HeightMm": height, "SillMm": sill},
            )
            if y == 100:
                self.add(
                    self.civil,
                    "SH-" + key,
                    "South overhang " + key,
                    "IfcShadingDevice",
                    "shade",
                    [(box[0] - 150, -800, 2760, box[3] + 150, 0, 2860)],
                    "SH",
                    (width + 300) * 0.0008,
                    extra={"ProjectionMm": 800},
                )

    def architecture(self):
        openings = self.apertures.copy()
        # Service penetrations through the north corridor wall in the core.
        for x, z, w in [
            (30600, 2470, 150),
            (30950, 2500, 265),
            (31300, 2570, 180),
            (33850, 2900, 280),
        ]:
            openings.append((x - w / 2, 14000, z - w / 2, x + w / 2, 14200, z + w / 2))
            if self.shaft_openings:
                openings.append(
                    (x - w / 2, 16500, z - w / 2, x + w / 2, 16600, z + w / 2)
                )
        for i, (wall, outside) in enumerate(self.wall_lines):
            parts = carve([wall], self.cols + openings)
            thickness = min(wall[4] - wall[1], wall[3] - wall[0])
            if parts:
                self.add(
                    self.civil,
                    f"WALL-{i + 1:02d}",
                    ("Exterior" if outside else "Partition") + f" {i + 1}",
                    "IfcWall",
                    "wall" if outside else "inside",
                    parts,
                    "EW" if outside else "IW",
                    volume(parts) * 1000 / thickness,
                    extra={"ThicknessMm": thickness},
                )
        for r in self.current_rooms:
            holes = self.cols.copy()
            if r["id"].split("-")[1] not in [k[0] for k in SHAFTS]:
                holes += [
                    (a - 100, b - 100, 0, c + 100, d + 100, 3140)
                    for _, _, (a, b, c, d) in SHAFTS
                ]
            boxes = carve([rect(r["xy"], 0, 3140)], holes)
            r["area"] = round(volume(boxes) / 3.14, 4)
            self.add(
                self.civil,
                "RM-" + r["id"].split("-")[1],
                r["name"],
                "IfcSpace",
                "slab",
                boxes,
                qty=r["area"],
                extra={"RoomID": r["id"], "AreaM2": r["area"]},
            )
        if self.lvl < 8:
            for j, (a, b, c, d) in enumerate(STAIRS):
                key = "AB"[j]
                self.add(
                    self.civil,
                    "MID-" + key,
                    "Half landing " + key,
                    "IfcSlab",
                    "stair",
                    [(a, b, 1720, c, b + 1100, 1880)],
                    "ST",
                )
                for flight in range(2):
                    steps = []
                    for step in range(10):
                        x = a + flight * 1850
                        y = 9360 - step * 240 if not flight else 7200 + step * 240
                        top = (flight * 10 + step + 1) * 188
                        # Simple contiguous stepping blocks with a profiled soffit.
                        steps.append((x, y, max(0, top - 290), x + 1750, y + 240, top))
                    self.add(
                        self.civil,
                        f"ST-{key}-{flight + 1}",
                        f"Flight {key}{flight + 1}",
                        "IfcStairFlight",
                        "stair",
                        steps,
                        "ST",
                    )

    def roof(self):
        parapets = [
            (0, 0, 0, W, 180, 1150),
            (0, D - 180, 0, W, D, 1150),
            (0, 180, 0, 180, D - 180, 1150),
            (W - 180, 180, 0, W, D - 180, 1150),
        ]
        self.add(
            self.civil,
            "PAR",
            "Roof edge",
            "IfcWall",
            "wall",
            parapets,
            "EW",
            volume(parapets) / 0.18,
            extra={"ThicknessMm": 180},
        )
        for i in range(12):
            x = 4000 + i * 4500
            self.add(
                self.civil,
                f"PV-{i + 1:02d}",
                "Illustrative roof panel group",
                "IfcSolarDevice",
                "solar",
                [
                    (x, 4500 + j * 2050, 240, x + 3700, 6420 + j * 2050, 320)
                    for j in range(3)
                ],
                qty=0,
                extra={"Status": "Concept only / no energy prediction"},
            )

    def line(self, code, title, typ, mat, a, b, size, bill, system):
        # Orthogonal nominal service envelopes with a recorded centreline.
        diff = [abs(v - u) for u, v in zip(a, b)]
        length = max(diff)
        assert sum(v != 0 for v in diff) == 1
        boxes = []
        pipe = None
        qty = length / 1000
        ext = {"LengthMm": length}
        if isinstance(size, tuple):
            w, h = size
            dims = [w, h] if diff[2] else [w, h]
            lo = []
            hi = []
            for u, v in zip(a, b):
                d = dims.pop(0) if u == v else 0
                lo.append(min(u, v) - d / 2)
                hi.append(max(u, v) + d / 2)
            boxes = [tuple(lo + hi)]
            if bill in ["DU", "PR"]:
                qty *= 2 * (w + h) / 1000
            ext.update(WidthMm=w, HeightMm=h)
        else:
            pipe = (a, b, size / 2)
            ext["DiameterMm"] = size
        self.add(
            self.mep,
            code,
            title,
            typ,
            mat,
            boxes,
            bill,
            qty,
            system,
            extra=ext,
            pipe=pipe,
        )

    def services(self):
        # All eight floors use the same pair of offsets. Read exact segment
        # polygons from the solved study instead of tracing a second layout.
        for key, x in BAYS.items():
            data = DETAIL[key]
            for route in data["routes"]:
                duct = route["kind"] == "duct"
                title = "Smoke extract" if duct else "Hydrant main"
                for j, piece in enumerate(route["pieces"]):
                    piece = dict(piece)
                    piece["start"] = [
                        v + w for v, w in zip(piece["start"], (x, 11000, 0))
                    ]
                    length = piece["length"]
                    qty = length / 1000
                    if duct:
                        qty *= 2 * (route["width"] + route["height"]) / 1000
                    self.add(
                        self.mep,
                        key[0]
                        + "-"
                        + piece["tag"].replace("-04-", f"-{self.lvl:02d}-"),
                        key + " " + title + f" {j + 1}",
                        "IfcDuctSegment" if duct else "IfcPipeSegment",
                        "duct" if duct else "hydrant",
                        [],
                        "DU" if duct else "FW",
                        qty,
                        title,
                        extra={
                            "Study": key,
                            "SourceTag": piece["tag"],
                            "LengthMm": length,
                            "WidthMm": route["width"],
                            "HeightMm": route["height"],
                            "BendAllowance": 1 if j < 4 else 0,
                        },
                        pieces=piece,
                    )
        for j, (l, r) in enumerate([(1000, 12000), (24000, 36000), (48000, 59000)]):
            self.line(
                f"SD-{j + 1}",
                "Smoke duct link",
                "IfcDuctSegment",
                "duct",
                (l, 12250, 2880),
                (r, 12250, 2880),
                (500, 300),
                "DU",
                "Smoke extract",
            )
            self.line(
                f"FW-{j + 1}",
                "Hydrant link",
                "IfcPipeSegment",
                "hydrant",
                (l, 12730, 2860),
                (r, 12730, 2860),
                160,
                "FW",
                "Hydrant main",
            )
        start = -160 if self.lvl > 1 else 0
        for ident, mat, x, y, z, z2, dia, bill, sys in [
            ("CW", "cold", 30600, 11280, 2820, 2470, 60, "CW", "Cold water"),
            ("FW", "hydrant", 30950, 12730, 2860, 2500, 160, "FW", "Hydrant main"),
            ("SP", "sprinkler", 31300, 13500, 2850, 2570, 90, "SP", "Sprinkler"),
        ]:
            if ident != "FW":
                self.line(
                    ident + "-M",
                    sys + " main",
                    "IfcPipeSegment",
                    mat,
                    (1000, y, z),
                    (59000, y, z),
                    dia,
                    bill,
                    sys,
                )
            self.line(
                ident + "-B",
                sys + " branch",
                "IfcPipeSegment",
                mat,
                (x, y, z2),
                (x, 17300, z2),
                dia,
                bill,
                sys,
            )
            self.line(
                ident + "-V",
                sys + " offset",
                "IfcPipeSegment",
                mat,
                (x, y, z2),
                (x, y, z),
                dia,
                bill,
                sys,
            )
            self.line(
                ident + "-R",
                sys + " riser",
                "IfcPipeSegment",
                mat,
                (x, 17300, start),
                (x, 17300, 3600),
                dia,
                bill,
                sys,
            )
        self.line(
            "SO-R",
            "Foul riser",
            "IfcPipeSegment",
            "waste",
            (31650, 17300, start),
            (31650, 17300, 3600),
            110,
            "SO",
            "Sanitary drainage",
        )
        for j, x in enumerate([300, 27000, 33000, 59700]):
            self.line(
                f"RW-{j + 1}",
                "External rainwater drop",
                "IfcPipeSegment",
                "rain",
                (x, 25140, 0),
                (x, 25140, H),
                120,
                "RW",
                "Rainwater",
            )
        self.line(
            "CT-M",
            "Power tray",
            "IfcCableCarrierSegment",
            "power",
            (1000, 13780, 2900),
            (59000, 13780, 2900),
            (200, 100),
            "CT",
            "Electrical distribution",
        )
        self.line(
            "CT-B",
            "Board feeder tray",
            "IfcCableCarrierSegment",
            "power",
            (33850, 13880, 2900),
            (33850, 17200, 2900),
            (200, 100),
            "CT",
            "Electrical distribution",
        )
        self.line(
            "CT-R",
            "Power riser tray",
            "IfcCableCarrierSegment",
            "power",
            (33850, 17250, start),
            (33850, 17250, 3600),
            (200, 100),
            "CT",
            "Electrical distribution",
        )
        self.add(
            self.mep,
            "DB",
            "Main board" if self.lvl == 1 else "Floor incoming board",
            "IfcElectricDistributionBoard",
            "board",
            [(34200, 15900, 400, 35400, 16300, 2000)],
            "BD",
            1,
            "Electrical distribution",
        )
        self.line(
            "CT-F",
            "Incoming board drop",
            "IfcCableCarrierSegment",
            "power",
            (33850, 16080, 1530),
            (33850, 16080, 2850),
            (200, 100),
            "CT",
            "Electrical distribution",
        )
        self.line(
            "CT-L",
            "Incoming board link",
            "IfcCableCarrierSegment",
            "power",
            (33950, 16080, 1580),
            (34200, 16080, 1580),
            (200, 100),
            "CT",
            "Electrical distribution",
        )
        for j, x in enumerate([1050, 58950]):
            self.line(
                f"PA-{j + 1}",
                "Stair air riser",
                "IfcDuctSegment",
                "press",
                (x, 2850, start),
                (x, 2850, 3600),
                (500, 600),
                "PR",
                "Smoke prevention",
            )
        for rm in self.current_rooms:
            if rm["name"] in [
                "Training lab",
                "Office",
                "Studio",
                "Meeting room",
                "Network room",
                "Lounge",
                "Duty room",
            ]:
                x1, y1, x2, y2 = rm["xy"]
                u = x2
                v = y1 + 2500
                self.add(
                    self.mep,
                    "AC-" + rm["id"][3:],
                    "Wall AC " + rm["id"],
                    "IfcUnitaryEquipment",
                    "ac",
                    [(u - 240, v, 2270, u, v + 1000, 2590)],
                    "AC",
                    1,
                    "Wall-mounted AC",
                )
        for n, x in enumerate(
            [4200, 9300, 14000, 18000, 23600, 30000, 36000, 41700, 46200, 50200, 56800]
        ):
            self.line(
                "SP-D" + str(n + 1),
                "Sprinkler drop",
                "IfcPipeSegment",
                "sprinkler",
                (x, 13500, 2600),
                (x, 13500, 2850),
                40,
                "SP40",
                "Sprinkler",
            )
            self.add(
                self.mep,
                "SP-H" + str(n + 1),
                "Illustrative sprinkler head",
                "IfcFireSuppressionTerminal",
                "sprinkler",
                [(x - 45, 13455, 2550, x + 45, 13545, 2600)],
                "HS",
                1,
                "Sprinkler",
            )
        for n, x in enumerate([1600, 58400]):
            for k, (a, b) in enumerate(
                [
                    ((x, 12730, 2460), (x, 12730, 2860)),
                    ((x, 11120, 2460), (x, 12730, 2460)),
                    ((x, 11120, 1450), (x, 11120, 2460)),
                ]
            ):
                self.line(
                    f"HY-B{n + 1}-{k + 1}",
                    "Hydrant branch",
                    "IfcPipeSegment",
                    "hydrant",
                    a,
                    b,
                    80,
                    "HY80",
                    "Hydrant main",
                )
            self.add(
                self.mep,
                "HY-" + str(n + 1),
                "Hydrant cabinet",
                "IfcFireSuppressionTerminal",
                "hydrant",
                [(x - 350, 11000, 450, x + 350, 11200, 1450)],
                "HY",
                1,
                "Hydrant main",
            )

    def logistics(self):
        from logistics import build_site

        build_site(self)

    def bill(self, kind):
        objects = self.civil if kind == "civil" else self.mep
        out = []
        for obj in objects:
            if not obj.bill:
                continue

            def emit(key, qty):
                title, unit, rate = RATES[key]
                out.append(
                    [
                        obj.tag,
                        obj.level,
                        obj.title,
                        obj.extra.get("Study", ""),
                        key,
                        title,
                        unit,
                        round(qty, 6),
                        rate,
                        round(rate * qty, 6),
                    ]
                )

            emit(obj.bill, obj.quantity)
            if obj.extra.get("BendAllowance"):
                emit("DB" if obj.bill == "DU" else "FB", 1)
        return out

    def schedules(self):
        (ROOT / "quantities" / "Rate-library.json").write_text(
            json.dumps(RATES, indent=2) + "\n"
        )
        for kind in ["civil", "services"]:
            data = self.bill(kind)
            with (ROOT / "quantities" / f"Faculty-{kind}.csv").open(
                "w", encoding="utf-8-sig", newline=""
            ) as file:
                w = csv.writer(file)
                w.writerow(
                    [
                        "IFC tag",
                        "Level",
                        "Element",
                        "Bay",
                        "Rate ID",
                        "Scope",
                        "Unit",
                        "Quantity",
                        "Sample HKD/unit",
                        "Sample HKD",
                    ]
                )
                w.writerows(data)
        for label, items in [
            ("rooms", self.rooms),
            ("windows", self.windows),
            ("doors", self.doors),
        ]:
            with (ROOT / "quantities" / f"Faculty-{label}.csv").open(
                "w", encoding="utf-8-sig", newline=""
            ) as file:
                w = csv.writer(file)
                if label == "rooms":
                    w.writerow(
                        [
                            "Level",
                            "Room ID",
                            "Name",
                            "West mm",
                            "South mm",
                            "East mm",
                            "North mm",
                            "Plan area m2",
                        ]
                    )
                    for r in items:
                        w.writerow(
                            [r["level"], r["id"], r["name"], *r["xy"], r["area"]]
                        )
                else:
                    w.writerow(
                        [
                            "Level",
                            "Tag",
                            "X mm",
                            "Y mm",
                            "Width mm",
                            "Height mm",
                            "Sill mm",
                        ]
                    )
                    for r in items:
                        w.writerow(
                            [
                                r[k]
                                for k in [
                                    "level",
                                    "tag",
                                    "x",
                                    "y",
                                    "width",
                                    "height",
                                    "sill",
                                ]
                            ]
                        )
