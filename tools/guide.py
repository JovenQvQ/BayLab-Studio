"""Create the illustrated, fillable BayLab learning guide.
Run after npm ci in a folder with the supplied teaching plates.
"""

import io, os, shutil
from pathlib import Path
from fontTools.ttLib import TTFont as Font
from fontTools.varLib.instancer import instantiateVariableFont
from reportlab.lib.colors import HexColor as colour
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]
LEARN = ROOT / "learning"
ASSETS = LEARN / "plates"
DEST = ROOT.parent / "output" / "pdf" / "BayLab-learning-guide.pdf"
MOD = Path(os.environ.get("BAYLAB_DEPS", ROOT / "node_modules"))
DEST.parent.mkdir(exist_ok=True, parents=True)
W, H = A4
L = 40
R = W - L
A = R - L
M = (R + L) / 2
HALF = (A - 22) / 2
INK = "#102F3B"
GREY = "#466069"
MUTE = "#617780"
TEAL = "#006E66"
LIGHT = "#E8F5F1"
PAPER = "#F0F5F5"
WHITE = "#FFFFFF"
LINE = "#D3E0E0"
WARM = "#FDF1E6"
RUST = "#A14816"
STEEL = "#526B7B"
ORANGE = "#E56232"
BLUE = "#087E9E"
PINK = "#C8384A"
glyphs = {}


def fonts():
    for code, weight in [("Book", 410), ("Medium", 560), ("Bold", 685), ("Mono", 500)]:
        filename = (
            "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2"
            if code == "Mono"
            else "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2"
        )
        f = Font(MOD / filename)
        if "fvar" in f:
            f = instantiateVariableFont(f, {"wght": weight}, inplace=True)
        glyphs[code] = f.getBestCmap()
        f.flavor = None
        # Distinguish table names when embedding three static variable-font instances.
        for id in [1, 4, 6]:
            f["name"].setName("BayLab" + code, id, 3, 1, 0x409)
        blob = io.BytesIO()
        f.save(blob)
        blob.seek(0)
        pdfmetrics.registerFont(TTFont(code, blob))


class Sheet:
    def __init__(self, c, n, group, title, where=""):
        self.c = c
        self.n = n
        self.bottom = 0
        c.bookmarkPage(f"p{n}")
        c.addOutlineEntry(f"{n:02d}  {title}", f"p{n}", level=0)
        self.text(L, 36, "BayLab", 14, "Bold")
        self.text(L + 65, 35, "/    " + group.upper(), 8.3, "Mono", TEAL)
        self.text(R, 35, where, 8.3, "Mono", GREY, "right")
        self.line(L, 49, R, 49)
        if n != 1:
            self.text(L, 91, title, 25.5, "Bold", INK, maxw=A)

    def text(
        self, x, y, value, size=10.3, font="Book", col=INK, align="left", maxw=None
    ):
        value = str(value)
        assert all(ord(s) in glyphs[font] for s in value), (font, value)
        width = pdfmetrics.stringWidth(value, font, size)
        if maxw and width > maxw + 0.1:
            raise ValueError((self.n, round(width, 1), round(maxw, 1), value))
        if align == "right":
            x -= width
        elif align == "centre":
            x -= width / 2
        assert x >= 15 and x + width < W - 15, (self.n, value, x + width)
        self.c.setFillColor(colour(col))
        self.c.setFont(font, size)
        self.c.drawString(x, H - y, value)
        self.bottom = max(self.bottom, y)
        return width

    def para(
        self, x, y, w, value, size=10.2, leading=15.1, col=GREY, font="Book", stop=None
    ):
        acc = ""
        for word in value.split():
            nxt = (acc + " " + word).strip()
            if acc and pdfmetrics.stringWidth(nxt, font, size) > w:
                self.text(x, y, acc, size, font, col, maxw=w)
                acc = word
                y += leading
            else:
                acc = nxt
        if acc:
            self.text(x, y, acc, size, font, col, maxw=w)
        if stop and y > stop:
            raise ValueError(("overflow", self.n, y, stop, value))
        return y

    def line(self, x, y, x2, y2, col=LINE, pen=0.75, dash=None):
        self.c.saveState()
        self.c.setStrokeColor(colour(col))
        self.c.setLineWidth(pen)
        if dash:
            self.c.setDash(dash)
        self.c.line(x, H - y, x2, H - y2)
        self.c.restoreState()

    def box(self, x, y, w, h, fill, stroke=None, pen=0.8):
        self.c.setFillColor(colour(fill))
        if stroke:
            self.c.setStrokeColor(colour(stroke))
            self.c.setLineWidth(pen)
        self.c.rect(x, H - y - h, w, h, stroke=bool(stroke), fill=1)

    def plate(self, key, x, y, w, h=None):
        if h is None:
            h = w * 9 / 16
        c = self.c
        c.saveState()
        clip = c.beginPath()
        clip.rect(x, H - y - h, w, h)
        c.clipPath(clip, stroke=0)
        scale = max(w / 16, h / 9)
        c.drawImage(
            str(ASSETS / (key + ".png")),
            x + w / 2 - 8 * scale,
            H - y - h / 2 - 4.5 * scale,
            16 * scale,
            9 * scale,
            mask="auto",
        )
        c.restoreState()

    def heading(self, x, y, value, maxw=A):
        self.text(x, y, value, 13.2, "Bold", maxw=maxw)

    def intro(self, value, stop=141):
        self.para(L, 118, A, value, 11.2, 16.8, GREY, stop=stop)

    def focus(self, y, title, value, warm=False):
        col = RUST if warm else TEAL
        self.line(L, y, R, y, col, 1.4)
        self.text(L, y + 21, title.upper(), 9, "Mono", col)
        self.para(L, y + 41, A, value, 10.2, 15, INK, "Medium", 786)

    def table(self, y, widths, heads, data, em=None, left=(0,), row=28, size=9.7):
        assert abs(sum(widths) - A) < 0.1
        for i, record in enumerate([heads, *data]):
            assert len(record) == len(widths)
            highlight = i > 0 and em is not None and i == em + 1
            self.box(L, y, A, row, INK if not i else LIGHT if highlight else WHITE)
            x = L
            for j, (w, v) in enumerate(zip(widths, record)):
                align = "left" if j in left else "right"
                font = (
                    "Medium"
                    if i == 0
                    else "Bold"
                    if highlight
                    else "Book"
                    if j in left
                    else "Mono"
                )
                self.text(
                    x + 8 if align == "left" else x + w - 8,
                    y + row / 2 + 3.3,
                    v,
                    size if i else 8.4,
                    font,
                    WHITE if not i else TEAL if highlight else INK,
                    align,
                    maxw=w - 14,
                )
                x += w
            y += row
            if i:
                self.line(L, y, R, y)
        return y

    def field(self, key, title, x, y, w, h, ml=False):
        self.text(x, y - 7, title, 9.3, "Medium", INK, maxw=w)
        self.c.acroForm.textfield(
            name=key,
            tooltip=title,
            x=x,
            y=H - y - h,
            width=w,
            height=h,
            borderColor=colour("#95ADAC"),
            borderWidth=0.65,
            fillColor=colour("#F4FAF9"),
            textColor=colour(INK),
            maxlen=270 if ml else 26,
            fontName="Helvetica",
            fontSize=10,
            fieldFlags="multiline" if ml else "",
            value="",
            forceBorder=True,
        )

    def finish(self, note):
        assert self.bottom < 794, (self.n, self.bottom)
        self.line(L, 800, R, 800)
        self.text(L, 818, note, 8.1, "Book", GREY, maxw=A - 65)
        self.text(R, 818, f"{self.n:02d} / 10", 8.4, "Mono", TEAL, "right")
        self.c.showPage()


def cover(c):
    s = Sheet(
        c, 1, "BIM coordination", "One beam, two services", "WORKED STUDY     /     02"
    )
    s.text(L, 107, "One beam, two services", 38.1, "Bold", maxw=A)
    s.text(
        L,
        136,
        "A practical guide to routing, pricing and testing a Level 04 corridor.",
        13.4,
        "Medium",
        GREY,
        maxw=A,
    )
    s.plate("corridor", L, 164, A, 257)
    s.text(
        L,
        440,
        "01   /   Look up. The blue duct and orange pipe turn either side of the grey beam.",
        9,
        "Mono",
        TEAL,
        maxw=A,
    )
    s.heading(L, 484, "Start with a prediction")
    s.para(
        L,
        506,
        A,
        "Open START-HERE.html from the extracted folder. Pause the film at 0:40. Both services drop 390 mm. Will the corridor still have 2,400 mm of clear height? Write down your estimate before you watch the next few seconds.",
        10.7,
        15.8,
        stop=544,
    )
    s.line(L, 564, R, 564)
    schedule = [
        ("01", "Film and eight exercises", "37 min", 2),
        ("02", "Trace the cost and check the building", "18 min", 5),
        ("03", "Try the new bay on your own", "15 min", 8),
        ("04", "Give a five-minute design review", "5 min", 10),
    ]
    for i, (num, label, mins, page) in enumerate(schedule):
        y = 585 + i * 30
        s.text(L, y, num, 9, "Mono", TEAL)
        s.text(L + 34, y, label, 10.4, "Medium")
        s.text(R - 88, y, mins, 9.4, "Mono", GREY, "right")
        s.text(R, y, "Page " + str(page), 9.4, "Mono", TEAL, "right")
        c.linkRect(
            "", f"p{page}", (L, H - y - 6, R, H - y + 14), relative=0, thickness=0
        )
        s.line(L, y + 10, R, y + 10)
    s.para(
        L,
        721,
        A,
        "This is a synthetic teaching building based on the 2025 student brief. The organiser’s structural drawings and verified rates were unavailable. The examples explain a method. Project use requires issued drawings, coordinated services and professional review.",
        9.9,
        14.8,
        GREY,
        stop=781,
    )
    s.finish(
        "75-minute studio   /   Work in millimetres and Hong Kong dollars. The answer key is on page 10."
    )


def locate(c):
    s = Sheet(
        c, 2, "Orientation", "Find the conflict on Level 04", "LESSON 1    /    A-401"
    )
    s.intro(
        "Open the Level 04 model beside sheet A-401. The two green rectangles on the plan mark the west and east bays. Each is 12 m long and 3 m wide."
    )
    s.plate("level04", L, 156, A, 227)
    s.text(
        L,
        401,
        "02   /   Looking down. The coloured service runs follow the central corridor.",
        8.9,
        "Mono",
        TEAL,
        maxw=A,
    )
    s.heading(L, 436, "Put all three views on one datum")
    s.para(
        L,
        456,
        A,
        "Use the south-west corner of the building as the plan origin. X increases east and Y increases north. The finished floor on Level 04 is 11,280 mm above the building datum. The isolated bay resets that floor to zero.",
        10.1,
        14.8,
        stop=490,
    )
    s.table(
        509,
        [122, 133, 136, A - 391],
        ["Model extent", "X range (mm)", "Y range (mm)", "Floor Z (mm)"],
        [
            ["West bay", "12,000–24,000", "11,000–14,000", "11,280"],
            ["East bay", "36,000–48,000", "11,000–14,000", "11,280"],
            ["Isolated study", "0–12,000", "0–3,000", "0"],
        ],
        row=25,
    )
    s.heading(L, 643, "Now read the straight run")
    s.para(
        L,
        663,
        A,
        "In lesson 1, choose Open model. Select Section and cut at B-01. Its underside is at 3,600 − 820 = 2,780 mm. The duct top reaches 2,880 + 150 = 3,030 mm. The pipe top reaches 2,860 + 80 = 2,940 mm. Both enter the beam.",
        10.1,
        14.8,
        stop=700,
    )
    s.focus(
        718,
        "Check the direction",
        "Move the cut to Entry. The centre beam disappears here. The Checks table still reports two clashes because it covers the whole bay. Use Plan to see where each cut lies.",
    )
    s.finish(
        "A-401   /   At 1:100 the 60 m building measures 600 mm. Print the separate A1 drawing at actual size."
    )


def route_section(s, x, y, mode, heading):
    # Same YZ section as the analytical study, cropped to the top 1.5 metres.
    scale = 0.070
    centre = x + HALF / 2
    y0 = y + 39
    X = lambda t: centre + (t - 1500) * scale
    Y = lambda t: y0 + (3600 - t) * scale
    s.text(x, y + 5, heading, 10.3, "Medium", INK, maxw=HALF)
    s.box(x, y + 17, HALF, 149, PAPER)
    s.box(X(0), y0 - 9, 3000 * scale, 9, "#95A8B0")
    s.box(X(1200), y0, 600 * scale, 820 * scale, STEEL)
    s.text(centre, y0 + 25, "B-01", 8, "Bold", WHITE, "centre")
    s.text(centre, y0 + 38, "2,780", 7.1, "Mono", WHITE, "centre")
    dz, fy, dz2 = {
        "original": (0, 1730, 0),
        "low": (320, 1950, 0),
        "deep": (390, 1730, 390),
    }[mode]
    for coord in [0, 3000]:
        s.line(X(coord), y0, X(coord), y + 148, "#92A6A9", 0.6, [2, 2])
    s.box(X(1000), Y(3030 - dz), 500 * scale, 300 * scale, BLUE)
    s.c.setFillColor(colour(ORANGE))
    s.c.circle(X(fy), H - Y(2860 - dz2), 80 * scale, stroke=0, fill=1)
    if mode == "original":
        s.box(X(1200), Y(3030), 300 * scale, 250 * scale, PINK)
        s.c.setFillColor(colour(PINK))
        s.c.circle(X(fy), H - Y(2860), 80 * scale, stroke=0, fill=1)
    s.line(X(0), Y(2400), X(3000), Y(2400), RUST, 0.85, [3, 2])
    s.text(X(0) + 5, Y(2400) - 6, "2,400", 7.3, "Mono", RUST)
    s.text(
        centre,
        y + 154,
        {
            "original": "Both services hit the beam",
            "deep": "Duct bottom at 2,340 mm",
            "low": "Duct bottom at 2,410 mm",
        }[mode],
        8.4,
        "Medium",
        TEAL if mode == "low" else RUST,
        "centre",
    )


def solve(c):
    s = Sheet(
        c,
        3,
        "West bay",
        "How far should each service move?",
        "LESSONS 2–4    /    M-401",
    )
    s.intro(
        "The 390 mm common drop clears the beam. It also lowers the bottom of the duct to 2,730 − 390 = 2,340 mm. That misses our target by 60 mm."
    )
    route_section(s, L, 164, "deep", "A   /   Common drop of 390 mm")
    route_section(s, M + 11, 164, "low", "C   /   Independent offsets")
    s.text(
        L,
        347,
        "03   /   Centre cut looking west. South is left. Only the overhead zone is shown.",
        8.8,
        "Mono",
        TEAL,
        maxw=A,
    )
    s.heading(L, 384, "1. Find the minimum duct drop")
    s.para(
        L,
        404,
        A,
        "The duct top starts 250 mm above the beam underside. Add the 50 mm service gap and the 20 mm reserve. The resulting 320 mm drop also leaves 20 mm of straight duct between the two mitres. Both rules are active.",
        10.3,
        15.2,
        stop=442,
    )
    s.text(
        L,
        466,
        "Maximum of (250 + 50 + 20) and (300 + 20) = 320 mm",
        10.6,
        "Mono",
        TEAL,
        maxw=A,
    )
    s.heading(L, 504, "2. Move the pipe north instead")
    s.para(
        L,
        524,
        A,
        "Its centre starts at Y = 1,730. The north face of the beam is at 1,500 + 300. Include the gap and the 80 mm radius to find the minimum shift. Try 210 mm, inspect the failing pair, then add one 10 mm step.",
        10.3,
        15.2,
        stop=560,
    )
    s.text(L, 584, "1,800 + 70 + 80 − 1,730 = 220 mm", 10.6, "Mono", TEAL, maxw=A)
    s.heading(L, 621, "3. Check the cost by hand")
    s.para(
        L,
        641,
        A,
        "Both detours go out and back. The 500 × 300 mm duct has a 1.60 m perimeter. Count four bends on each route and apply the same allowance method to both bays.",
        10.3,
        15.2,
        stop=664,
    )
    for i, (title, expr, amount) in enumerate(
        [
            ("Duct", "1.60 × (12 + 2 × 0.32) × 520", "10,516.48"),
            ("Pipe", "(12 + 2 × 0.22) × 380", "4,727.20"),
            ("Turns", "4 × (480 + 150)", "2,520.00"),
            ("West total", "2,410 mm clear   /   70 mm gap", "HK$17,763.68"),
        ]
    ):
        y = 690 + i * 26
        s.line(L, y - 14, R, y - 14)
        s.text(L, y + 2, title, 9.6, "Bold" if i == 3 else "Medium")
        s.text(L + 94, y + 2, expr, 9.4, "Mono", GREY)
        s.text(R, y + 2, amount, 10.1, "Mono", TEAL if i == 3 else INK, "right")
    s.finish(
        "The geometry uses nominal dimensions and square mitres. A real fitting needs its own clearance envelope."
    )


def choose(c):
    s = Sheet(
        c,
        4,
        "Design search",
        "Would you repeat the west route?",
        "LESSONS 5–7    /    DECISION",
    )
    s.intro(
        "Allow 20 mm below both services. The original west minimum now leaves 2,390 mm and fails. Shifting the duct sideways by 520 mm leaves 2,710 mm after the allowance."
    )
    s.plate("plan", L, 158, 245, 134)
    x = L + 266
    s.heading(x, 175, "One more constraint", A - 266)
    s.para(
        x,
        197,
        A - 266,
        "The taller west option costs HK$332.80 more. Its extra duct length is 2 × (0.52 − 0.32) = 0.40 m. Multiply by 1.60 m of perimeter and HK$520 per m².",
        10,
        14.7,
        stop=271,
    )
    s.text(
        L,
        310,
        "04   /   Shared detail in plan. Blue moves south and orange moves north.",
        8.9,
        "Mono",
        TEAL,
        maxw=A,
    )
    s.heading(L, 347, "Transfer the west minimum to the east beam")
    s.para(
        L,
        367,
        A,
        "The east beam is 800 mm wide and 980 mm deep. The west minimum clashes twice here. A 480 mm duct drop would clear the beam but leave only 2,250 mm below it. Shift the duct sideways. Its required straight length makes the shift at least 500 + 20 = 520 mm.",
        10.1,
        14.9,
        stop=417,
    )
    s.table(
        437,
        [115, 97, 98, 82, A - 392],
        ["Strategy", "West D / P", "East D / P", "Min. gap", "Both bays (HK$)"],
        [
            ["Separate", "−320 / +220", "+520 / +320", "70 mm", "35,936.16"],
            ["Shared 1", "+520 / +320", "+520 / +320", "70 mm", "36,344.96"],
            ["Shared 2", "+520 / +360", "+520 / +360", "110 mm", "36,405.76"],
            ["Equal shifts", "+620 / +620", "+620 / +620", "110 mm", "37,133.76"],
        ],
        em=2,
        row=26,
        size=9.2,
    )
    s.para(
        L,
        586,
        A,
        "D / P means duct and pipe offsets in mm. Positive shifts move outwards. A negative value drops the service. The comparison above uses the original zero allowance below services.",
        9.3,
        13.4,
        GREY,
        stop=605,
    )
    s.heading(L, 636, "What did the search actually prove?")
    s.para(
        L,
        656,
        A,
        "The grid combines 123 duct choices with 171 pipe choices. Of 21,033 pairs, 4,620 pass in the west and 3,318 in the east. The search keeps the endpoints and turn locations fixed. It cannot rule out a better route outside this family.",
        10,
        14.5,
        stop=697,
    )
    s.focus(
        712,
        "Decision for this example",
        "Use Shared 2 for a repeated layout with the largest joint gap. The extra pipe costs 2 bays × 2 legs × 0.04 m × HK$380/m = HK$60.80 over Shared 1. Compare it with separate minima and the premium becomes HK$469.60.",
    )
    s.finish(
        "The worked pair stays fixed in Design search. Changes to the current bay update its own results."
    )


def cost(c):
    s = Sheet(
        c,
        5,
        "Quantity takeoff",
        "Follow one duct into the bill",
        "IFC VIEWER    /    AUDIT",
    )
    s.intro(
        "Choose Trace a cost in the IFC viewer. BayLab isolates the ten service pieces in the west bay on Level 04 and selects the long middle duct. Its tag is 04-W-SD-04-03."
    )
    s.plate("takeoff", L, 157, 249, 140)
    x = L + 268
    s.heading(x, 174, "Read the property sets", A - 268)
    s.para(
        x,
        195,
        A - 268,
        "Expand IFC attributes. The length along the centreline is 6,800 mm. A bounding box can be longer because the ends are mitred. Use the measured quantity for pricing.",
        9.9,
        14.4,
        stop=262,
    )
    s.text(x, 287, "BayLab_Takeoff  /  Area 10.88", 9.6, "Mono", TEAL)
    s.heading(L, 331, "Reconcile three amounts")
    s.table(
        350,
        [145, 233, A - 378],
        ["What you are pricing", "Calculation", "Sample HK$"],
        [
            ["One duct surface", "6.80 × 1.60 × 520", "5,657.60"],
            ["Selected object", "5,657.60 + 480", "6,137.60"],
            ["All duct surfaces", "13.04 × 1.60 × 520", "10,849.28"],
            ["All fire pipe", "12.72 × 380", "4,833.60"],
            ["Eight turn allowances", "4 × 480 + 4 × 150", "2,520.00"],
            ["One complete bay", "10,849.28 + 4,833.60 + 2,520", "18,202.88"],
        ],
        em=5,
        row=25,
        size=9.5,
    )
    s.para(
        L,
        546,
        A,
        "The first two rows explain one object. The last four rows explain the whole bay. Audit G23 checks only the surface line. A separate turn allowance belongs to that object and is already included among the eight turns. Do not add the object a second time.",
        10.2,
        14.8,
        stop=586,
    )
    s.heading(L, 624, "Run a price sensitivity test")
    s.para(
        L,
        645,
        A,
        "In a copy of the workbook, type 480 into the yellow Rates F10 cell. This changes the pipe rate from HK$380/m to HK$480/m. Decision C17 should move from HK$60.80 to HK$76.80. Clear F10 to return to the sample rate.",
        10.2,
        14.8,
        stop=685,
    )
    s.focus(
        708,
        "What changes when you edit a rate?",
        "The workbook reprices a fixed set of layouts. To test a different optimum, update Inputs & rates in BayLab and open Design search. The two files do not update each other automatically.",
    )
    s.finish(
        "Match the rate to its unit. This route comparison excludes insulation, supports and testing."
    )


def broader(c):
    s = Sheet(
        c, 6, "Model review", "What did a beam check miss?", "LESSON 8    /    M-402"
    )
    s.intro(
        "In the IFC viewer, select Review issues and open issue 6. Inspect the original hydrant branch, then choose Check revision. Compare the two shapes at the shaft wall."
    )
    for i, (key, name) in enumerate(
        [
            ("solid", "Before   /   4 hard overlaps"),
            ("openings", "After   /   0 hard overlaps"),
        ]
    ):
        x = L + i * (HALF + 22)
        s.plate(key, x, 157, HALF, 140)
        s.text(x, 317, name, 10.1, "Medium", TEAL if i else RUST, maxw=HALF)
    s.heading(L, 354, "Screen first. Confirm with solids.")
    s.para(
        L,
        375,
        A,
        "Four branches cross the wet and power shaft walls on each floor. Eight floors give 32 pairs. In Opening-register.csv, find OP-15. The revised wall has a 265 × 265 mm opening for the hydrant branch.",
        10.2,
        15.1,
        stop=412,
    )
    s.para(
        L,
        434,
        A,
        "One box around a whole wall would cover the openings. The viewer checks smaller boxes around each wall piece, so this example falls from four possible pairs to zero. The independent check uses the exported IFC solids to confirm the result.",
        10.2,
        15.1,
        stop=473,
    )
    s.heading(L, 509, "Read the whole-building check")
    s.table(
        529,
        [158, 105, A - 263],
        ["Scope", "Count", "What it means"],
        [
            ["Civil and services", "3,015", "2,281 civil and 734 service elements"],
            ["Priced elements", "3,003", "12 conceptual PV groups have no rate"],
            ["Quantity lines", "3,131", "Some objects also carry a turn allowance"],
            ["Intended junctions", "208", "Named contacts within the same system"],
            ["Other hard overlaps", "0", "Within the exported geometry and limits"],
        ],
        left=(0, 2),
        row=24,
        size=9.3,
    )
    s.focus(
        708,
        "What remains open",
        "Review each sleeve, seal, support, installation tolerance and fitting with the responsible discipline. Zero other measured overlaps in this model cannot establish system performance or construction approval.",
        True,
    )
    s.finish(
        "model-audit.json   /   Site and room volumes excluded. Intersection volume threshold of 0.0000001 m³."
    )


def extend(c):
    s = Sheet(
        c,
        7,
        "Building and site",
        "Use the model for two more decisions",
        "C-101    /    SOUTH WINDOWS",
    )
    s.intro(
        "Try the same sequence beyond the corridor. State a measurable question, hold the assumptions steady and record what still needs checking."
    )
    s.plate("site", L, 157, A, 238)
    s.text(
        L,
        412,
        "05   /   The site model includes a crane, temporary cabins, stores and access roads.",
        8.85,
        "Mono",
        TEAL,
        maxw=A,
    )
    s.heading(L, 446, "1. Which storage pad shortens the trip?")
    s.para(
        L,
        467,
        A,
        "On C-101, measure from the west gate along the same road line to each store. Add the same 8.4 m turn-in. A takes 30.5 + 8.4 = 38.9 m. B takes 59.3 + 8.4 = 67.7 m. Choose A for ducts and keep B for formwork.",
        10.1,
        14.8,
        stop=505,
    )
    s.para(
        L,
        523,
        A,
        "The difference is 28.8 m per arrival. Check swept paths, scheduling and lift access before relying on this layout. Distance alone says little about crew time or crane capacity.",
        10,
        14.7,
        stop=545,
    )
    s.heading(L, 582, "2. Can the overhang shade half the glass?")
    s.para(
        L,
        603,
        A,
        "Open Test the facade and keep the sun at 45° directly in front of the south wall. Window 04-W-S02 sits 73 mm behind the outer face. Its shade projects 800 mm and starts 60 mm above the glass.",
        10.1,
        14.8,
        stop=638,
    )
    s.text(
        L,
        667,
        "(800 + 73) × tan(45°) − 60 = 813 mm   /   1,800 mm = 45.2%",
        10.3,
        "Mono",
        TEAL,
        maxw=A,
    )
    s.focus(
        698,
        "Try a 50 mm step",
        "Find the shortest tested projection that shades half the window. Now lower the angle and explain the change. This section describes a shadow at one instant. A claim about annual energy use needs weather, orientation, glass performance and occupancy data.",
    )
    s.finish(
        "Optional extension   /   Shade-pairs.csv links each of the 76 overhangs to the corresponding window and rate."
    )


def challenge(c):
    s = Sheet(
        c, 8, "Worksheet", "Can your route meet both limits?", "NEW BAY    /    15 MIN"
    )
    s.intro(
        "In Lessons, select Try the challenge. Leave the inputs and prices unchanged. Work in Independent mode. Choose two offsets and defend your proposal before turning to page 10."
    )
    s.box(L, 157, A, 67, LIGHT)
    for i, (v, k) in enumerate(
        [
            ("100 mm", "Minimum gap"),
            ("HK$19,660", "Maximum cost"),
            ("2,450 mm", "Clear height target"),
        ]
    ):
        x = L + 17 + 167 * i
        s.text(x, 181, k, 9, "Medium", TEAL)
        s.text(x, 208, v, 17.5, "Bold")
    s.para(
        L,
        250,
        A,
        "The base rule is 60 + 20 = 80 mm. A green Fits message therefore answers only part of this brief. The 30 mm zone below the services and the 40 mm straight between turns also apply. Choose Check my route to test both extra goals.",
        10.2,
        15.1,
        stop=285,
    )
    s.heading(L, 320, "1. Record the option you would issue for review")
    third = (A - 24) / 3
    for j, (key, title) in enumerate(
        [
            ("Duct", "Duct direction and mm"),
            ("Pipe", "Pipe direction and mm"),
            ("Budget", "Total cost (HK$)"),
            ("Gap", "Minimum gap (mm)"),
            ("Clear", "Headroom (mm)"),
            ("Pair", "Controlling pair"),
        ]
    ):
        x = L + (j % 3) * (third + 12)
        y = 355 + (j // 3) * 61
        s.field("Bay" + key, title, x, y, third, 28)
    s.heading(L, 481, "2. Explain why you chose it")
    s.field(
        "BayReason",
        "Which rule controls each service? Show one calculation.",
        L,
        517,
        A,
        55,
        True,
    )
    s.field(
        "BayReject",
        "Change the pipe shift by one step. What changes, and which option do you prefer?",
        L,
        606,
        A,
        55,
        True,
    )
    s.field(
        "BayRequest",
        "What is the first thing you would ask the design team to confirm?",
        L,
        694,
        A,
        55,
        True,
    )
    s.text(
        L,
        776,
        "Save a copy of this PDF or print the page. Keep the matching study JSON and IFC from Export.",
        9.2,
        "Medium",
        TEAL,
        maxw=A,
    )
    s.finish(
        "For best results use a PDF reader that saves forms. You can also enter notes in the lab and choose Save review."
    )


def handoff(c):
    s = Sheet(
        c,
        9,
        "Brief and handover",
        "How to adapt the study responsibly",
        "2025 STUDENT BRIEF",
    )
    s.intro(
        "Use the 2025 student task book to check scope. The table separates teaching evidence from the work a team still needs to do for an actual submission."
    )
    x1 = L + 97
    x2 = L + 293
    s.box(L, 155, A, 27, INK)
    for x, k in [
        (L, "Task book"),
        (x1, "Evidence here"),
        (x2, "Next work for the team"),
    ]:
        s.text(x + 7, 172, k, 8.7, "Medium", WHITE)
    rows = [
        (
            "Programme",
            "pp. 2–3",
            "A 3,500 m² plot and 12,000 m² of floor plates. 35 labs, 37 offices, 4 studios and 9 meeting rooms.",
            "Check the room schedule against the brief, confirm the applicable standards and document the 50-year design basis.",
        ),
        (
            "Design models",
            "pp. 3–4",
            "Civil and services IFCs, 255 spaces and Revit 2026 model inputs. No rebar or finishes.",
            "Replace the assumed frame with the issued foundations, slabs, beams and columns. Complete systems in the chosen native tools.",
        ),
        (
            "Level 04",
            "§4.1",
            "A-401, layered DWG and DXF with a 1:100 viewport. Door and window schedules use matching tags.",
            "Re-export the plan from the completed project. Check the plot, dimensions and every tag against the current model.",
        ),
        (
            "Coordination",
            "§4.2",
            "Six bay IFCs, a repeated detail, before and after wall studies, plus a solid audit of this example.",
            "Federate the actual disciplines. Review openings, fittings, tolerances and access. Record who accepted each resolution.",
        ),
        (
            "Costs",
            "pp. 5–6",
            "Separate bills, 3,131 quantity lines and sample HKD rates. The workbook tests fixed alternatives.",
            "Use the applicable measurement and fee rules, an eligible recent price month and documented sources. Save native cost files.",
        ),
        (
            "Planning",
            "§4.4–4.5",
            "Site IFC, C-101 and a window shadow study. The extension is optional.",
            "Rebuild the plan in the required software. Check logistics and machine access against the construction sequence.",
        ),
        (
            "Presentation",
            "§5–6, part IV",
            "A 1080p teaching film with narration and captions. The slide deck is separate from the downloads.",
            "Replace all example content with the team’s work. Verify export formats and size, remove identifying content and name the delivery files as required.",
        ),
    ]
    y = 182
    for i, (name, ref, done, remain) in enumerate(rows):
        h = [65, 76, 68, 68, 69, 65, 78][i]
        s.text(L + 7, y + 19, name, 9.2, "Bold", INK, maxw=86)
        s.text(L + 7, y + 35, ref, 8.1, "Mono", TEAL, maxw=86)
        s.para(x1 + 7, y + 17, x2 - x1 - 14, done, 8.95, 12.2, GREY, stop=y + h - 5)
        s.para(x2 + 7, y + 17, R - x2 - 11, remain, 8.95, 12.2, INK, stop=y + h - 5)
        y += h
        s.line(L, y, R, y)
    s.focus(
        695,
        "Start the transfer with one controlled bay",
        "Confirm the current brief and the issued drawings. Agree the datum, naming and price basis. Coordinate one real bay, export it and check the same quantity twice before repeating the detail across floors.",
    )
    s.finish(
        "Source   /   2025 Greater Bay Area BIM Application Competition, student task book, printed pages 2–9."
    )


def key(c):
    s = Sheet(
        c,
        10,
        "Answer key",
        "Defend a route in five minutes",
        "REVIEW    /    AFTER PRACTICE",
    )
    s.intro(
        "Of 18,871 offset pairs, 2,542 pass the standard practice checks. Only two also meet the tighter gap and budget. Both shift the duct south and the pipe north."
    )
    s.table(
        158,
        [135, 83, 78, 83, A - 379],
        ["Duct / pipe shift", "Gap", "Height mm", "Cost HK$", "Judgement"],
        [
            ["620 / 620 mm", "115 mm", "2,675", "19,943.84", "Over budget"],
            ["590 / 290 mm", "80 mm", "2,675", "19,636.88", "Gap short"],
            ["590 / 310 mm", "100 mm", "2,675", "19,652.08", "Lowest cost"],
            ["590 / 320 mm", "110 mm", "2,675", "19,659.68", "Largest feasible gap"],
            ["590 / 330 mm", "115 mm", "2,675", "19,667.28", "Over budget"],
        ],
        em=2,
        left=(0, 4),
        row=26,
        size=9.25,
    )
    s.heading(L, 348, "Why these two routes?")
    s.para(
        L,
        369,
        A,
        "A side turn needs 550 + 40 = 590 mm for the duct. The north edge of the beam is at Y = 1,850. Add the required 100 mm and the 90 mm pipe radius, then subtract the starting centre of 1,730. The pipe must shift at least 310 mm.",
        10.15,
        14.8,
        stop=409,
    )
    s.para(
        L,
        431,
        A,
        "For the lowest-cost answer, the duct area is 1.80 × 13.18 = 23.724 m². The pipe runs 12.62 m. Add the same eight turns. One more pipe step adds 2 × 0.01 × 380 = HK$7.60 and leaves only HK$0.32 of the budget.",
        10.15,
        14.8,
        stop=470,
    )
    s.text(
        L,
        498,
        "23.724 × 520 + 12.62 × 380 + 2,520 = HK$19,652.08",
        10.8,
        "Mono",
        TEAL,
        maxw=A,
    )
    s.heading(L, 535, "Two more checks")
    s.para(
        L,
        556,
        A,
        "Blocked crossing. The two cross-beams span the whole width. Their underside is at 2,850 mm. A 300 mm duct needs 70 mm above it, leaving at most 2,480 mm of headroom. No sideways shift can meet the 2,600 mm target.",
        10.1,
        14.8,
        stop=594,
    )
    s.para(
        L,
        616,
        A,
        "South shade. At 45°, a 900 mm projection shades 913 mm, or 50.7% of the glass. An 850 mm projection falls short. Across 222.4 m of combined width, the extra 100 mm adds 22.24 m² or HK$18,236.80 at the sample rate.",
        10.1,
        14.8,
        stop=660,
    )
    s.focus(
        692,
        "Your review",
        "Take one minute for each point. Describe the conflict, calculate the controlling dimension, compare a rejected option, trace one cost and name one thing the design team must verify. A reader should be able to reproduce your choice.",
    )
    s.finish(
        "The exercise assumes fixed endpoints, orthogonal detours and illustrative rates. All offsets follow a 10 mm grid."
    )


def build():
    fonts()
    DEST.parent.mkdir(parents=True, exist_ok=True)
    doc = canvas.Canvas(str(DEST), pagesize=A4, pageCompression=1, lang="en", invariant=1)
    doc.setTitle("One beam, two services | BayLab learning guide")
    doc.setAuthor("BayLab teaching example")
    doc.setSubject(
        "Level 04 BIM coordination, takeoff and an independent practice worksheet"
    )
    for fn in [
        cover,
        locate,
        solve,
        choose,
        cost,
        broader,
        extend,
        challenge,
        handoff,
        key,
    ]:
        fn(doc)
    doc.save()
    reader = PdfReader(DEST)
    assert len(reader.pages) == 10
    fields = reader.get_fields()
    assert len(fields) == 9 and len(reader.outline) == 10
    for f in fields.values():
        assert f["/FT"] == "/Tx" and f.get("/V", "") == ""
    widgets = [r.get_object() for r in reader.pages[7]["/Annots"]]
    assert {w["/T"] for w in widgets} == set(fields)
    for w in widgets:
        assert (
            w["/Subtype"] == "/Widget" and w["/V"] == "" and w["/AP"]["/N"].get_data()
        )
    assert "19,652.08" in reader.pages[9].extract_text()
    shutil.copyfile(DEST, LEARN / DEST.name)
    print(DEST.name, "10 pages, 10 destinations and 9 fillable fields verified.")


if __name__ == "__main__":
    build()
