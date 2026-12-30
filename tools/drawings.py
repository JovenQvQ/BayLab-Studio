"""Draw the practice sheets from the same coordinates as the IFC exports.
All drafting methods accept paper millimetres. The DXF pair of coordinates
is mapped back to full-size model-space millimetres at the level origin.
"""

from pathlib import Path
import math
from collections import defaultdict
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
import ezdxf
from ezdxf.enums import TextEntityAlignment
from ezdxf import units
from faculty import ROOT, XS, YS, W, D, BAYS, STAIRS, SHAFTS, DETAIL, COLOURS, Faculty
import shutil

DARK = "183844"
TEAL = "006D69"
PALE = "DAF0EC"
MUTED = "4F6975"
LINE = "95AAB1"
HAIR = "D4DFE1"
ORANGE = "C85525"
BLUE = "487795"
STEEL = "576D80"
PLOT = (841, 594)
fonts = Path("/System/Library/Fonts/Supplemental")
for name, file in [
    ("R", "Arial.ttf"),
    ("B", "Arial Bold.ttf"),
    ("N", "DIN Alternate Bold.ttf"),
]:
    if (fonts / file).exists():
        pdfmetrics.registerFont(TTFont(name, str(fonts / file)))
    else:
        pdfmetrics.registerFont(
            pdfmetrics.Font(
                name,
                "Helvetica-Bold" if name != "R" else "Helvetica",
                "WinAnsiEncoding",
            )
        )


def wrap(text, width, size=3.1, f="R"):
    lines = []
    line = ""
    for word in text.split():
        s = (line + " " + word).strip()
        if line and pdfmetrics.stringWidth(s, f, size) > width:
            lines.append(line)
            line = word
        else:
            line = s
    return lines + [line]


class Sheet:
    def __init__(self, c, key, title, subtitle, scale, cad=False, origin=(0, 0)):
        self.c = c
        self.key = key
        self.scale = scale
        self.ori = origin
        self.dxf = None
        if cad:
            self.dxf = ezdxf.new("R2013", setup=False, units=units.MM)
            self.dxf.linetypes.add(
                "BL-CENTRE",
                [540, 300, -90, 60, -90],
                description="Long dash / short dash, model millimetres",
            )
            self.dxf.header["$PSLTSCALE"] = 0
            self.dxf.header["$DIMSTYLE"] = "Standard"
            self.dxf.header["$MEASUREMENT"] = 1
            self.m = self.dxf.modelspace()
            self.dxf.styles.add("BL-ARIAL", font="Arial.ttf")
            for i, layer in enumerate(
                [
                    "A-WALL",
                    "S-COLUMN",
                    "A-DOOR",
                    "A-WIND",
                    "A-GRID",
                    "A-DIMS",
                    "A-ROOM",
                    "A-STAIR",
                    "A-TEXT",
                    "A-SHEET",
                    "M-ZONE",
                    "A-HATCH",
                ]
            ):
                self.dxf.layers.add(
                    layer, color=[7, 3, 42, 4, 8, 9, 7, 4, 7, 7, 3, 253][i]
                )
        self.layer = "A-SHEET"
        c.saveState()
        c.scale(mm, mm)
        self.box(14, 14, 813, 566, None, DARK, 0.35)
        self.box(14, 575, 813, 5, TEAL)
        self.t(25, 555, key, 7, "N", TEAL)
        self.t(77, 555, title, 8.3, "B")
        self.t(77, 545, subtitle, 3.4, "R", MUTED)
        self.t(815, 558, "FACULTY BUILDING    /    STUDY 02", 3.8, "B", TEAL, "right")
        self.t(
            815,
            546,
            "PRACTICE MODEL     |     A1     |     "
            + ("1 : " + str(scale) if scale else "AS SHOWN"),
            3.5,
            "B",
            DARK,
            "right",
        )
        self.line(14, 536, 827, 536, DARK, 0.4)
        self.line(14, 34, 827, 34, DARK, 0.4)
        self.t(
            25,
            22,
            "EDUCATIONAL EXAMPLE    /    Synthetic dimensions. Verify against the issued structure and services before project use.",
            3,
            "B",
            MUTED,
        )
        self.t(
            815,
            22,
            key
            + "    /    841 × 594 mm    /    Print at 100%    /    All dimensions in mm unless shown",
            3,
            "R",
            DARK,
            "right",
        )
        self.layer = "A-TEXT"

    def xy(self, x, y):
        return (
            round((x - self.ori[0]) * self.scale, 4),
            round((y - self.ori[1]) * self.scale, 4),
        )

    def cat(self, **kw):
        return dict(layer=self.layer, **kw)

    def t(self, x, y, txt, size=3.2, f="R", col=DARK, align="left", angle=0):
        txt = str(txt)
        self.c.saveState()
        self.c.translate(x, y)
        self.c.rotate(angle)
        if self.layer == "A-ROOM":
            tw = pdfmetrics.stringWidth(txt, f, size)
            self.c.setFillColor(HexColor("#FFFFFF"))
            self.c.rect(-tw / 2 - 0.4, -0.55, tw + 0.8, size + 1, stroke=0, fill=1)
        self.c.setFont(f, size)
        self.c.setFillColor(HexColor("#" + col))
        {
            "left": self.c.drawString,
            "mid": self.c.drawCentredString,
            "right": self.c.drawRightString,
        }[align](0, 0, txt)
        self.c.restoreState()
        if self.dxf:
            ent = self.m.add_text(
                txt.replace("×", "x").replace("’", "'"),
                dxfattribs=self.cat(
                    height=self.scale * size * 0.73, rotation=angle, style="BL-ARIAL"
                ),
            )
            ent.set_placement(
                self.xy(x, y),
                align={
                    "mid": TextEntityAlignment.CENTER,
                    "right": TextEntityAlignment.RIGHT,
                    "left": TextEntityAlignment.LEFT,
                }[align],
            )

    def para(self, x, y, msg, width, size=3.4, leading=5, col=MUTED, f="R"):
        for row in wrap(msg, width, size, f):
            self.t(x, y, row, size, f, col)
            y -= leading
        return y

    def line(self, x, y, u, v, col=LINE, w=0.22, dash=None):
        c = self.c
        c.saveState()
        c.setStrokeColor(HexColor("#" + col))
        c.setLineWidth(w)
        if dash:
            c.setDash(dash)
        c.line(x, y, u, v)
        c.restoreState()
        if self.dxf:
            self.m.add_line(
                self.xy(x, y),
                self.xy(u, v),
                dxfattribs=self.cat(
                    linetype="BL-CENTRE" if dash else "CONTINUOUS",
                    lineweight=min(
                        (5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 60, 70, 90),
                        key=lambda t: abs(t - w * 100),
                    ),
                ),
            )

    def box(self, x, y, w, h, fill=None, edge=None, stroke=0.22):
        if w <= 0 or h <= 0:
            return
        c = self.c
        c.saveState()
        if fill:
            c.setFillColor(HexColor("#" + fill))
        if edge:
            c.setStrokeColor(HexColor("#" + edge))
            c.setLineWidth(stroke)
        c.rect(x, y, w, h, fill=int(bool(fill)), stroke=int(bool(edge)))
        c.restoreState()
        if self.dxf:
            pts = [
                self.xy(x, y),
                self.xy(x + w, y),
                self.xy(x + w, y + h),
                self.xy(x, y + h),
            ]
            if edge or self.layer == "M-ZONE":
                self.m.add_lwpolyline(pts, close=True, dxfattribs=self.cat())
            if fill and self.layer in ["A-WALL", "S-COLUMN"]:
                self.m.add_solid(
                    [pts[0], pts[1], pts[3], pts[2]],
                    dxfattribs=dict(
                        layer="A-HATCH", color=253 if self.layer == "A-WALL" else 8
                    ),
                )

    def circle(self, x, y, r, edge=TEAL, fill="FFFFFF", w=0.22):
        c = self.c
        c.saveState()
        c.setStrokeColor(HexColor("#" + edge))
        c.setLineWidth(w)
        if fill:
            c.setFillColor(HexColor("#" + fill))
        c.circle(x, y, r, stroke=1, fill=int(bool(fill)))
        c.restoreState()
        if self.dxf:
            self.m.add_circle(self.xy(x, y), r * self.scale, dxfattribs=self.cat())

    def arc(self, x, y, r, a, b):
        self.c.setLineWidth(0.19)
        self.c.setStrokeColor(HexColor("#" + MUTED))
        self.c.arc(x - r, y - r, x + r, y + r, a, b - a)
        if self.dxf:
            self.m.add_arc(self.xy(x, y), r * self.scale, a, b, dxfattribs=self.cat())

    def arrow(self, x, y, u, v, col=TEAL, w=0.5, head=3):
        self.line(x, y, u, v, col, w)
        angle = math.atan2(v - y, u - x)
        for a in [angle + 0.48, angle - 0.48]:
            self.line(u, v, u - head * math.cos(a), v - head * math.sin(a), col, w)

    def dim(self, a, b, y, vertical=False, txt=None, size=2.8):
        def q(x, y, u, v):
            self.line(y, x, v, u, MUTED, 0.22) if vertical else self.line(
                x, y, u, v, MUTED, 0.22
            )

        q(a, y, b, y)
        for v in [a, b]:
            q(v, y - 2.1, v, y + 2.1)
            q(v - 1.15, y - 1.15, v + 1.15, y + 1.15)
        t = txt if txt is not None else str(round((b - a) * self.scale))
        if vertical:
            self.t(y - 1.4, (a + b) / 2, t, size, "R", DARK, "mid", 90)
        else:
            self.t((a + b) / 2, y + 1.5, t, size, "R", DARK, "mid")

    def heading(self, x, y, title, w):
        self.t(x, y, title, 4.2, "B", TEAL)
        self.line(x, y - 4, x + w, y - 4, LINE, 0.28)

    def north(self, x, y):
        self.t(x, y + 13, "N", 3.9, "B", TEAL, "mid")
        self.arrow(x, y - 9, x, y + 10, DARK, 0.6, 4)
        self.circle(x, y, 6, MUTED, None)

    def scale_bar(self, x, y, each=25):
        for j in range(4):
            self.box(
                x + j * each, y, each, 2.5, DARK if j % 2 == 0 else "FFFFFF", DARK, 0.2
            )
            self.t(
                x + j * each,
                y - 5,
                "%.1f" % (each * j * self.scale / 1000),
                2.8,
                "R",
                MUTED,
                "mid",
            )
        self.t(
            x + each * 4,
            y - 5,
            ("%g" % (4 * each * self.scale / 1000)) + " m",
            2.8,
            "R",
            MUTED,
            "mid",
        )

    def finish(self):
        if self.dxf:
            doc = self.dxf
            layout = doc.layouts.get("Layout1")
            layout.page_setup(
                size=(841, 594), margins=(0, 0, 0, 0), units="mm", scale=(1, 1)
            )
            doc.layers.add("P-VIEW", color=8, plot=False)
            doc.layers.add("VIEWPORTS", color=8, plot=False)
            layout.add_viewport(
                center=(420.5, 297),
                size=(825, 578),
                view_center_point=self.xy(420.5, 297),
                view_height=578 * self.scale,
                dxfattribs={"layer": "P-VIEW"},
            )
            doc.set_modelspace_vport(
                height=650 * self.scale, center=self.xy(420.5, 297)
            )
            self.m.dxf.extmin = (*self.xy(0, 0), 0)
            self.m.dxf.extmax = (*self.xy(841, 594), 0)
            path = ROOT / "drawings" / "A401-Level04.dxf"
            doc.saveas(path)
            check = ezdxf.readfile(path)
            assert not check.audit().errors
            print(path.name, len(check.modelspace()), "entities")
        self.c.restoreState()
        self.c.showPage()


def floor(c, m):
    ox, oy = 120.5, 219
    s = Sheet(
        c,
        "A-401",
        "Level 04   /   Architectural plan",
        "A double-loaded teaching floor with two coordination bays. North is assumed for this exercise.",
        100,
        True,
        (ox, oy),
    )
    X = lambda x: ox + x / 100
    Y = lambda y: oy + y / 100
    s.north(793, 489)
    s.scale_bar(657, 177)
    s.layer = "A-GRID"
    for i, x in enumerate(XS):
        xp = X(x)
        s.line(xp, Y(-2700), xp, Y(29400), "B8C8CD", 0.13, [3, 0.9, 0.6, 0.9])
        for pos in (Y(-2900), Y(29700)):
            s.circle(xp, pos, 4.2, TEAL)
            s.t(xp, pos - 1.22, i + 1, 3.4, "B", TEAL, "mid")
    for i, y in enumerate(YS):
        yp = Y(y)
        s.line(X(-3880), yp, X(W + 2950), yp, "B8C8CD", 0.13, [3, 0.9, 0.6, 0.9])
        for pos in [X(-4200), X(W + 3400)]:
            s.circle(pos, yp, 4.2, TEAL)
            s.t(pos, yp - 1.2, chr(65 + i), 3.4, "B", TEAL, "mid")
    s.layer = "A-DIMS"
    for a, b in zip(XS, XS[1:]):
        s.dim(X(a), X(b), Y(27100))
    for a, b in zip(YS, YS[1:]):
        s.dim(Y(a), Y(b), X(-2050), True)
    for k in range(10):
        s.dim(X(k * 6000), X((k + 1) * 6000), Y(-1450))
    s.dim(X(0), X(W), Y(28400))
    s.dim(Y(0), Y(D), X(-3070), True)
    for y, z in [
        (0, 200),
        (200, 10800),
        (10800, 11000),
        (11000, 14000),
        (14000, 14200),
        (14200, 24800),
        (24800, 25000),
    ]:
        if z - y > 200:
            s.dim(Y(y), Y(z), X(61600), True)
        s.line(X(60000), Y(y), X(61800), Y(y), LINE, 0.12)
    for x in [0, 60000]:
        s.line(X(x), Y(25000), X(x), Y(28600), LINE, 0.14)
    s.layer = "M-ZONE"
    for t, x in BAYS.items():
        s.box(X(x), Y(11000), 120, 30, "E6F5F1", TEAL, 0.28)
        s.t(
            X(x + 6000),
            Y(12400),
            t.upper() + " BAY    /    M-401",
            2.9,
            "B",
            TEAL,
            "mid",
        )
    s.layer = "A-WALL"
    for o in m.civil:
        if o.level != 4 or o.ifc not in ("IfcWall", "IfcColumn"):
            continue
        s.layer = "A-WALL" if o.ifc == "IfcWall" else "S-COLUMN"
        for x, y, z, u, v, w in o.boxes:
            if z <= 1300 < w:
                s.box(
                    X(x),
                    Y(y),
                    (u - x) / 100,
                    (v - y) / 100,
                    "D6E0E1" if o.ifc == "IfcWall" else DARK,
                    DARK,
                    0.25,
                )
    s.layer = "A-WIND"
    for w in [o for o in m.windows if o["level"] == 4]:
        x, y, width = w["x"], w["y"], w["width"]
        x0 = X(x - width / 2)
        y0 = Y(y)
        s.box(x0, y0 - 1, width / 100, 2, "F2F9FF", BLUE, 0.15)
        s.line(x0, y0, x0 + width / 100, y0, BLUE, 0.3)
        s.t(
            X(x),
            Y(25540 if y > 12000 else -680),
            "W-" + w["key"],
            2.5,
            "B",
            BLUE,
            "mid",
        )
        if w["sill"] > 1300:
            s.line(x0, y0 + 1.8, x0 + width / 100, y0 + 1.8, BLUE, 0.16, [1.2, 0.7])
    s.layer = "A-DOOR"
    for opening in [o for o in m.doors if o["level"] == 4]:
        x, y, width, key = [opening[k] for k in ["x", "y", "width", "key"]]
        swing = (
            -1
            if y == 10900 or (key.startswith("H") and not key.startswith("HP"))
            else 1
        )
        base = Y(y)
        left = X(x - width / 2)
        dist = width / 100
        if key in ["HL1", "HL2"]:
            s.line(left, base - 0.37, left + dist, base - 0.37, DARK, 0.24)
            s.line(left, base + 0.37, left + dist, base + 0.37, DARK, 0.24)
            s.t(X(x), base + 2, "D-" + key, 2, "B", MUTED, "mid")
            continue
        s.line(left, base, left, base + swing * dist, DARK, 0.36)
        s.arc(left, base, dist, 0 if swing == 1 else -90, 90 if swing == 1 else 0)
        if key in ("HWT", "HEL", "HLV"):
            s.t(X(x), base + 2, "D-" + key, 1.95, "B", MUTED, "mid")
        elif key.startswith("H"):
            s.t(
                X(x),
                base + swing * (dist + 2.2) - 0.6,
                "D-" + key,
                1.95,
                "B",
                MUTED,
                "mid",
            )
        elif key in ("S01", "S10", "N05", "N06"):
            s.t(X(x) + 8, base + swing * 6 - 0.7, "D-" + key, 2.3, "B", MUTED)
        elif key in ("N03C", "N04C"):
            s.t(X(x) - 6.6, base + 4, "D-" + key, 2.25, "B", MUTED, "right")
        else:
            s.t(
                X(x) + 1.6,
                base + swing * (dist + 2.7) - 0.7,
                "D-" + key,
                2.3,
                "B",
                MUTED,
                "mid",
            )
    s.layer = "A-STAIR"
    for a, b, c1, d in STAIRS:
        s.box(X(a), Y(b), (c1 - a) / 100, (d - b) / 100, "FFFFFF", MUTED)
        s.line(X(a), Y(b + 1100), X(c1), Y(b + 1100), MUTED)
        s.line(X(a + 1800), Y(b + 1100), X(a + 1800), Y(d), MUTED, 0.42)
        for step in range(1, 10):
            s.line(X(a), Y(7200 + step * 240), X(c1), Y(7200 + step * 240), LINE, 0.13)
        s.arrow(X(a + 875), Y(9350), X(a + 875), Y(7400), TEAL, 0.35, 2)
        s.arrow(X(c1 - 875), Y(7400), X(c1 - 875), Y(9350), TEAL, 0.35, 2)
        s.t(X(a + 1800), Y(6500), "UP   /   20R", 2.25, "B", TEAL, "mid")
    s.layer = "A-ROOM"
    for r in m.rooms:
        if r["level"] != 4:
            continue
        a, b, c1, d = r["xy"]
        key = r["id"][3:]
        x = X((a + c1) / 2)
        y = Y((b + d) / 2)
        if key in ["S01", "S10"]:
            y = Y(4275)
        elif key.startswith("S"):
            y = Y(4500)
        elif key in ["N05", "N06"]:
            y = Y(21700)
        elif key == "C":
            y = Y(12500)
        elif key.endswith("C"):
            y = Y(22200)
        elif key.endswith(("A", "B")):
            y = Y(16750)
        elif key.startswith("N"):
            y = Y(20750)
        if key in [z[0] for z in SHAFTS]:
            s.t(x, Y((b + d) / 2) - 0.8, key, 2.25, "B", TEAL, "mid")
        else:
            txt = r["name"]
            small = (c1 - a) < 3200
            size = 2.65 if small or key == "C" else 3.25
            s.t(x, y + 1.4, r["id"], 2.15 if small else 2.5, "R", MUTED, "mid")
            s.t(x, y - 3.2, txt, size, "B", DARK, "mid")
    s.layer = "A-TEXT"
    # Width and pier notes are linked to the model-space grid references.
    s.heading(33, 160, "01    Setting out and reading the plan", 215)
    for i, (k, desc) in enumerate(
        [
            ("Datum", "Level 04 FFL = +11.280 m. Storey rise = 3,760."),
            (
                "Structure",
                "Columns 400 × 400, centred on all numbered / lettered axes.",
            ),
            (
                "Exterior",
                "200 thick. Outer faces define the 60,000 × 25,000 rectangle.",
            ),
            ("Corridor", "Wall faces at Y = 11,000 and 14,000. Wall thickness 200."),
            (
                "Partitions",
                "150 thick on 6,000 centres. Shaft enclosures are 100 thick.",
            ),
            (
                "Support rooms",
                "N03 and N04 splits at X = 15,000 and 21,000. Cross-wall Y = 18,300.",
            ),
            (
                "Shaft IDs",
                "WT wet, EL power, LV data, PA and PB stair air, L1 and L2 lifts.",
            ),
            (
                "Stairs",
                "Two flights per storey. 20 rises of 188, treads of 240. Diagrammatic.",
            ),
            (
                "Opening tags",
                "Prefix 04- to match the IFC tag. D-S01 becomes 04-D-S01.",
            ),
            (
                "Basis",
                "Illustrative geometry only. Verify access, egress and fire separation.",
            ),
        ]
    ):
        yy = 144 - i * 9.3
        s.t(33, yy, k, 3.1, "B")
        s.t(75, yy, desc, 3.1, "R", MUTED)
    for x, caption, rows, code in [
        (266, "02    Door schedule", m.doors, "D"),
        (538, "03    Window schedule", m.windows, "W"),
    ]:
        s.heading(x, 160, caption, 255)
        groups = defaultdict(list)
        for o in rows:
            if o["level"] == 4:
                groups[o["width"], o["height"], o["sill"]].append(o["key"])
        for dx, nm in [
            (0, "Size W × H"),
            (37, "Sill"),
            (57, "No."),
            (76, "Tags with " + code + "- prefix"),
        ]:
            s.t(x + dx, 146, nm, 3.1, "B")
        yy = 136
        for (w, h, sill), names in sorted(groups.items(), reverse=True):
            s.line(x, yy + 6, x + 255, yy + 6, HAIR, 0.2)
            s.t(x, yy, f"{w} × {h}", 3.15, "B")
            s.t(x + 37, yy, sill, 3.15)
            s.t(x + 57, yy, len(names), 3.15)
            yy = s.para(x + 76, yy, ",  ".join(names), 177, 3.1, 4.8) - 6
        s.t(
            x,
            48,
            "Total    " + str(sum(map(len, groups.values()))) + " openings on Level 04",
            3.2,
            "B",
            TEAL,
        )
    s.finish()


def service_plan(s, x, y, name, detail):
    # Scale 1:40, yielding a 300 × 75 mm footprint.
    s.heading(
        x,
        y + 108,
        ("01" if name == "West" else "02")
        + "    "
        + name
        + " bay    /    Repeated route    /    1 : 40",
        300,
    )
    s.t(
        x,
        y + 93,
        "Building X = "
        + f"{BAYS[name]:,}"
        + " to "
        + f"{BAYS[name] + 12000:,}"
        + "    /    corridor Y = 11,000 to 14,000",
        3.3,
        "R",
        MUTED,
    )
    s.box(x, y, 300, 75, "F6F9F9", MUTED, 0.3)
    toXY = lambda a, b: (x + a / 40, y + b / 40)
    for a, b, u, v in [
        (3200, 0, 3600, 3000),
        (8400, 0, 8800, 3000),
        (*detail["beam"]["min"][:2], *detail["beam"]["max"][:2]),
    ]:
        s.box(*toXY(a, b), (u - a) / 40, (v - b) / 40, "DDE5EA", STEEL)
    for r in detail["routes"]:
        colour = TEAL if r["kind"] == "duct" else ORANGE
        pieces = r["pieces"]
        path = [toXY(*k["start"][:2]) for k in pieces] + [
            toXY(12000, pieces[-1]["start"][1])
        ]
        for start, stop in zip(path, path[1:]):
            s.line(*start, *stop, colour, r["width"] / 40)
        for centre in path[1:-1]:
            half = r["width"] / 80
            s.box(centre[0] - half, centre[1] - half, 2 * half, 2 * half, colour)
        for start, stop in zip(path, path[1:]):
            s.line(*start, *stop, "FFFFFF", 0.25, [2, 1])
    s.t(x + 150, y + 36, "B-01", 3.6, "B", DARK, "mid")
    s.t(x + 112, y + 6, "SD-04     500 × 300     /     CL +2,880", 3.15, "B", TEAL)
    s.t(x + 111, y + 63, "FW-04     OD 160     /     CL +2,860", 3.15, "B", ORANGE)
    for dx, lab in [(85, "B-02"), (215, "B-03")]:
        s.t(x + dx, y + 79, lab, 3.2, "B", STEEL, "mid")
    for a, b in [(0, 2600), (2600, 9400), (9400, 12000)]:
        s.dim(x + a / 40, x + b / 40, y - 9, txt=f"{b - a:,}")
    s.dim(x, x + 300, y - 20, txt="12,000")
    s.dim(y, y + 75, x - 10, True, txt="3,000")
    s.t(
        x,
        y - 31,
        "Shift from initial centreline    /    duct 520 south    /    pipe 360 north",
        3.35,
        "B",
        TEAL,
    )
    s.t(x + 297, y + 80, "N", 3.2, "B", DARK, "right")
    s.line(x + 299, y + 79, x + 299, y + 84, DARK, 0.35)
    for dx in [-1, 1]:
        s.line(x + 299, y + 84, x + 299 + dx, y + 82.5, DARK, 0.35)


def section_study(s, x, y, n, title, name, spec, caption):
    # 1:25 cross section at x=6,000.
    detail = DETAIL[name]
    bx = detail["beam"]
    a, b = bx["min"], bx["max"]
    s.heading(x - 10, y + 181, f"0{n}    " + title, 169)
    s.t(
        x - 10,
        y + 168,
        "Beam "
        + str(b[1] - a[1])
        + " × "
        + str(b[2] - a[2])
        + "    /    soffit +"
        + f"{a[2]:,}",
        3.6,
        "R",
        MUTED,
    )
    X = lambda m: x + m / 25
    Y = lambda m: y + m / 25
    s.box(x, y - 6.4, 120, 6.4, "E2E9EB", LINE)
    s.box(x, y + 144, 120, 6.4, "E2E9EB", LINE)
    s.box(
        X(a[1]), Y(a[2]), (b[1] - a[1]) / 25, (3600 - a[2]) / 25, "CEDBE2", STEEL, 0.33
    )
    s.t(x + 60, y + 137, "B-01", 3.1, "B", DARK, "mid")
    for at in [x, x + 120]:
        s.line(at, y, at, y + 144, LINE, 0.22, [2, 1])
    low = a[2]
    for k, (v, r) in enumerate(zip(spec, detail["routes"])):
        _, fy, z = r["pieces"][0]["start"]
        fy += (-1 if not k else 1) * max(0, v)
        z += min(0, v)
        low = min(low, z - r["height"] / 2)
        if k == 0:
            col = "BA3851" if not v else TEAL
            s.box(
                X(fy - 250),
                Y(z - 150),
                20,
                12,
                "FACAD5" if not v else "CEEEEA",
                col,
                0.55,
            )
            for sign in [-1, 1]:
                s.line(
                    X(fy - 250),
                    Y(z - 150 * sign),
                    X(fy + 250),
                    Y(z + 150 * sign),
                    col,
                    0.25,
                )
            s.line(X(fy), Y(z - 150), x + 23, y + 83, col, 0.25)
            s.t(x + 23, y + 78, "SD-04", 3.25, "B", col, "mid")
        else:
            col = "BA3851" if not v else ORANGE
            s.circle(X(fy), Y(z), 3.2, col, "FFE3D3", 0.75)
            s.line(X(fy), Y(z - 80), x + 97, y + 83, col, 0.25)
            s.t(x + 97, y + 78, "FW-04", 3.25, "B", col, "mid")
    s.line(x, y + 96, x + 120, y + 96, "AC7825", 0.35, [2, 1])
    s.t(x + 60, y + 89, "Target +2,400", 3.1, "R", "875A1B", "mid")
    s.line(x, Y(low), x + 133, Y(low), TEAL, 0.28, [1.4, 0.8])
    s.dim(y, Y(low), x + 130, True, txt=f"{int(low):,} clear", size=3.5)
    s.t(x + 1, y + 3, "FFL ±0", 3.2, "R", MUTED)
    s.dim(x, x + 120, y - 16, txt="3,000")
    s.para(x - 10, y - 30, caption, 163, 3.9, 5.65, DARK)


def coordination(c, m):
    s = Sheet(
        c,
        "M-401",
        "Service routing   /   Two-bay comparison",
        "Position from the A-401 origin. Local elevations reference the finished floor. Nominal service profiles only.",
        0,
    )
    for i, name in enumerate(["West", "East"]):
        service_plan(s, 64 + i * 393, 399, name, DETAIL[name])
    s.line(33, 355, 808, 355, HAIR, 0.33)
    for i, (title, name, spec, caption) in enumerate(
        [
            (
                "West   /   Original",
                "West",
                [0, 0],
                "Two clashes with B-01. The duct top is 250 mm above the beam soffit. A good walking height alone cannot establish a fit.",
            ),
            (
                "West   /   Lowest cost",
                "West",
                [-320, 220],
                "Drop the duct 320 and shift the pipe 220. Minimum gap 70. At HK$17,763.68 this is the least expensive passing west layout.",
            ),
            (
                "West   /   Repeated",
                "West",
                DETAIL["West"]["offsets"],
                "Shift both services outward by different amounts. Minimum gap 110. The straight inlet at a cross-beam limits the duct gap.",
            ),
            (
                "East   /   Repeated",
                "East",
                DETAIL["East"]["offsets"],
                "The deeper beam controls the clear height. Its wider face leaves 110 to the pipe. Use the same two offsets as the west bay.",
            ),
        ]
    ):
        section_study(s, 52 + i * 196, 156, 3 + i, title, name, spec, caption)
    s.line(33, 86, 808, 86, HAIR, 0.33)
    s.t(33, 71, "SECTIONS 03-06    /    1 : 25 at local X = 6,000", 4, "B", TEAL)
    s.t(
        33,
        60,
        "View west along the corridor. South is on the left. Both bays use 50 mm minimum gap, 20 mm extra gap reserve and 20 mm between turns.",
        3.5,
    )
    s.t(
        33,
        50,
        "The shared layout costs HK$18,202.88 per bay, including four turns per service. Check actual fittings, supports, insulation and system performance separately.",
        3.5,
    )
    s.finish()


def openings(c, m):
    s = Sheet(
        c,
        "M-402",
        "Shaft penetrations   /   Level 04",
        "Coordination exercise at the north core. Looking north. Elevations measured from the local finished floor.",
        10,
    )
    x0 = 65
    y0 = 132
    X = lambda x: x0 + (x - 30200) / 10
    Y = lambda y: y0 + y / 10
    s.heading(
        x0,
        504,
        "01    Reserved openings through 100 thick shaft enclosures    /    1 : 10",
        420,
    )
    for x, u, tag in [
        (30300, 31900, "04-WALL-39   /   WT"),
        (33400, 34300, "04-WALL-43   /   EL"),
    ]:
        s.box(X(x), Y(0), (u - x) / 10, 314, "EDF1F4", STEEL, 0.4)
        s.t((X(x) + X(u)) * 0.5, 464, tag, 4.15, "B", DARK, "mid")
        s.dim(X(x), X(u), y0 - 12)
        s.t((X(x) + X(u)) / 2, y0 + 6, "FFL ±0", 3.25, "B", MUTED, "mid")
        centre = (x + u) / 2
        s.box(X(centre - 300), y0, 60, 195, "FFFFFF", LINE, 0.29)
        s.t(X(centre), y0 + 99, "600 × 1,950", 3.6, "B", MUTED, "mid")
        s.t(X(centre), y0 + 91, "Access panel", 3.1, "R", MUTED, "mid")
    info = [
        ("CW-B", 30600, 2470, 150, 60, BLUE),
        ("FW-B", 30950, 2500, 265, 160, ORANGE),
        ("SP-B", 31300, 2570, 180, 90, "A13C62"),
        ("CT-B", 33850, 2900, 280, None, "A37219"),
    ]
    for n, (tag, x, z, w, d, col) in enumerate(info):
        cx, cy = X(x), Y(z)
        s.box(cx - w / 20, cy - w / 20, w / 10, w / 10, "FFFFFF", DARK, 0.32)
        if d:
            s.circle(cx, cy, d / 20, col, col, 0.1)
        else:
            s.box(cx - 10, cy - 5, 20, 10, col)
        top = 446 if not d else 424
        s.line(cx, cy + w / 20, cx, top, col, 0.28)
        s.t(cx, top + 5, tag, 3.6, "B", col, "mid")
        s.t(cx, cy - w / 20 - 8, "+" + f"{z:,}", 3.1, "B", col, "mid")
    s.dim(y0, Y(3140), x0 - 12, True, "3,140")
    s.t(
        65,
        88,
        "Shaft face at Y = 16,500. Wall extends north to 16,600. Cut-outs centred on service runs. Opening widths are illustrative.",
        3.7,
    )
    s.t(
        65,
        76,
        "Both shafts continue through reserved slab holes. Shaft linings, actual support zones, sleeves and fire stopping require design review.",
        3.7,
    )
    s.heading(514, 504, "02    Opening register    /    04- prefix", 282)
    for dx, txt in [
        (0, "Branch"),
        (48, "Wall"),
        (95, "X"),
        (132, "CL"),
        (171, "Hole W × H"),
        (235, "Profile"),
    ]:
        s.t(514 + dx, 482, txt, 3.8, "B")
    for j, (tag, x, z, w, d, col) in enumerate(info):
        yy = 463 - j * 19
        s.line(514, yy + 11, 796, yy + 11, HAIR)
        for dx, txt in [
            (0, tag),
            (48, "WALL-43" if not d else "WALL-39"),
            (95, f"{x:,}"),
            (132, f"{z:,}"),
            (171, f"{w} × {w}"),
            (235, f"OD {d}" if d else "200 × 100"),
        ]:
            s.t(
                514 + dx,
                yy,
                txt,
                3.9,
                "B" if dx == 0 else "R",
                col if dx == 0 else DARK,
            )
    s.heading(514, 364, "03    What the missing wall check revealed", 282)
    for i, (k, desc) in enumerate(
        [
            (
                "01    Reproduce",
                "Open Shaft walls · Before openings. Restrict the screen to beams. It cannot report these four wall conflicts.",
            ),
            (
                "02    Broaden the check",
                "Switch to the wall test. Isolate each branch and note its tag. Three pipes enter the wet shaft. A cable tray enters the power shaft.",
            ),
            (
                "03    Check the revision",
                "Open Shaft walls · After openings. The same service centrelines now pass through the reserved volumes. The independent solid test confirms zero wall intersections.",
            ),
            (
                "04    Check every level",
                "Four branch pairs on eight levels gave 32 conflicts. The ground-floor wall tags differ because of the entrance lobby. Track revisions with the opening register and GlobalIds.",
            ),
            (
                "05    Review the connection",
                "A geometric void alone does not describe the sleeve or a tested fire-stopping assembly. The register keeps those items open for review.",
            ),
        ]
    ):
        yy = 339 - i * 54
        s.t(514, yy, k, 4.5, "B", TEAL)
        s.para(514, yy - 12, desc, 270, 4.05, 6.6, DARK)
    s.finish()


def logistics(c, m):
    s = Sheet(
        c,
        "C-101",
        "Construction logistics   /   Staging study",
        "Assumed 70 × 50 m plot. Compare inbound travel to two potential duct stores. The crane symbol is diagrammatic.",
        125,
    )
    X = lambda x: 50 + (x + 5000) / 125
    Y = lambda y: 81 + (y + 18000) / 125
    s.box(50, 81, 560, 400, "EFF3EC", DARK, 0.4)
    for item in m.site:
        if item.material not in (
            "road",
            "temp",
            "paving",
            "fence",
            "storage",
            "duct",
            "safety",
            "cargo",
            "footing",
        ) or item.code.startswith(("TRUCK", "GATE", "TC-HOOK")):
            continue
        for a, b, z, u, v, _ in item.boxes:
            s.box(
                X(a), Y(b), (u - a) / 125, (v - b) / 125, COLOURS[item.material], None
            )
    s.box(X(0), Y(0), 480, 200, "FDFDFB", DARK, 0.53)
    for a in XS:
        s.line(X(a), Y(0), X(a), Y(25000), HAIR, 0.16, [2, 0.8])
    for b in YS:
        s.line(X(0), Y(b), X(60000), Y(b), HAIR, 0.16, [2, 0.8])
    s.box(X(3000), Y(7800), 432, 76, "FDFDFB")
    s.t(X(30000), Y(14100), "FACULTY BUILDING", 6.3, "B", DARK, "mid")
    s.t(
        X(30000),
        Y(12100),
        "60 × 25 m  /  Eight storeys  /  Ground floor entrance to the south",
        4,
        "R",
        MUTED,
        "mid",
    )
    for n, (x, title) in enumerate(
        [(3800, "Site office"), (10350, "Welfare"), (16900, "Tools")]
    ):
        s.t(X(x), Y(-7100), title, 3.25, "B", DARK, "mid")
    for i, x in enumerate([25500, 54300]):
        s.box(X(x) - 20, Y(-5900), 40, 12, "FFFFFF")
        s.t(
            X(x),
            Y(-5400),
            "A. Near" if i == 0 else "B. Far",
            3.7,
            "B",
            TEAL if not i else ORANGE,
            "mid",
        )
    s.t(X(36550), Y(-6000), "Pipe rack", 3.6, "B", DARK, "mid")
    s.arrow(X(45100), Y(-6400), X(6100), Y(-6400), "D3A027", 1.2, 4)
    s.circle(X(45100), Y(-6400), 9, DARK, "FDEFB4", 0.4)
    s.t(X(45100), Y(-6650), "TC", 4, "B", DARK, "mid")
    for yy, x, col in [(-12400, 25500, "98F0CE"), (-14800, 54300, "FFCA77")]:
        s.line(X(-5000), Y(yy), X(x), Y(yy), col, 1.2)
        s.arrow(X(x), Y(yy), X(x), Y(-7200), TEAL if x == 25500 else ORANGE, 0.86, 4)
    s.t(45, Y(-13700), "IN", 4, "B", TEAL, "right")
    s.t(615, Y(-13700), "OUT", 4, "B", TEAL)
    s.t(
        X(30500),
        Y(-16500),
        "ONE-WAY HAUL ROAD    /    6,000",
        3.15,
        "B",
        "FFFFFF",
        "mid",
    )
    s.dim(X(-5000), X(65000), 499, txt="70,000")
    s.dim(Y(-18000), Y(32000), 36, True, txt="50,000")
    s.north(590, 451)
    s.scale_bar(51, 57, 20)
    s.t(
        600,
        55,
        "Coloured paths are separated for clarity. Both calculations use Y = -14,800.",
        3.25,
        "R",
        MUTED,
        "right",
    )
    s.heading(641, 497, "01    What is being compared?", 158)
    s.para(
        641,
        479,
        "Use the same west entry and the same turning assumption. Measure a one-way rectilinear distance from the gate to each candidate store centre.",
        151,
        4,
        6.4,
        DARK,
    )
    distances = []
    for i, (label, path) in enumerate(m.paths.items()):
        dist = sum(math.dist(a, b) for a, b in zip(path, path[1:])) / 1000
        distances.append(dist)
        y = 407 - i * 60
        s.t(
            641,
            y,
            "A    Duct store" if i == 0 else "B    Reassign formwork pad",
            4.15,
            "B",
            TEAL if i == 0 else ORANGE,
        )
        s.t(641, y - 20, f"{dist:.1f} m", 10, "N")
        s.t(
            641,
            y - 32,
            f"{(path[1][0] - path[0][0]) / 1000:.1f} m along road + 8.4 m to store",
            3.6,
            "R",
            MUTED,
        )
    s.heading(641, 279, "02    Choose the nearer store", 158)
    s.t(
        641,
        253,
        "%.1f m less per arrival" % (distances[1] - distances[0]),
        5,
        "B",
        DARK,
    )
    s.para(
        641,
        238,
        "The site IFC uses pad A for ducts. Pad B holds formwork. Reassigning B would require a new place for that material. No transport saving is included in the budget.",
        151,
        3.85,
        6.1,
    )
    s.heading(641, 162, "03    Checks still needed", 158)
    s.para(
        641,
        145,
        "Verify turning paths, unloading, delivery timing, pedestrian separation and lift access. The route comparison omits turning radii, return trips and lifts. The conceptual tower and boom show placement only. A lift plan needs actual loads, capacities, radius and exclusion zones.",
        151,
        3.85,
        6.15,
        DARK,
    )
    s.finish()


if __name__ == "__main__":
    model = Faculty()
    dest = ROOT.parent / "output" / "pdf" / "BayLab-drawings.pdf"
    dest.parent.mkdir(exist_ok=True, parents=True)
    doc = canvas.Canvas(str(dest), pagesize=(841 * mm, 594 * mm), pageCompression=1)
    doc.setTitle("BayLab | Faculty building practice sheets")
    doc.setAuthor("BIM teaching example")
    for fn in [floor, coordination, openings, logistics]:
        fn(doc, model)
    doc.save()
    (ROOT / "learning").mkdir(exist_ok=True)
    shutil.copyfile(dest, ROOT / "learning" / dest.name)
    print(dest)
