"""A dimensional staging exercise. No crane loading or safety design."""


def build_site(model):
    def element(code, label, mat, boxes, kind="IfcBuildingElementProxy", meta=None):
        return model.add(
            model.site, code, label, kind, mat, boxes, qty=0, extra=meta or {}
        )

    def rod(code, label, mat, a, b, r):
        return model.add(
            model.site,
            code,
            label,
            "IfcBuildingElementProxy",
            mat,
            [],
            qty=0,
            pipe=(a, b, r),
        )

    element(
        "PLOT",
        "Site 70 by 50 m",
        "ground",
        [(-5000, -18000, -1200, 65000, 32000, -970)],
    )
    # Two south gates, a one-way haul road and a north service strip.
    element(
        "ROAD", "One-way haul road", "road", [(-5000, -16600, -160, 65000, -10600, 0)]
    )
    element(
        "NORTH",
        "North service strip",
        "paving",
        [(-3500, 26900, -160, 63500, 30700, 0)],
    )
    element(
        "LINK",
        "Perimeter access",
        "paving",
        [
            (-4600, -10600, -160, -1000, 26900, 0),
            (61000, -10600, -160, 64600, 26900, 0),
        ],
    )
    fences = []
    for y in (-17900, 31900):
        fences.append((-5000, y, 0, 65000, y + 80, 2000))
    for x in (-4900, 64820):
        fences.extend(
            [(x, -17820, 0, x + 80, -16600, 2000), (x, -10600, 0, x + 80, 31900, 2000)]
        )
    element("FENCE", "Perimeter hoarding", "fence", fences)
    for j, x in enumerate([-4800, 64600]):
        element(
            "GATE-" + str(j + 1),
            "Gate IN" if j == 0 else "Gate OUT",
            "safety",
            [(x, y, 0, x + 200, y + 200, 3100) for y in (-16800, -10600)],
        )
    element(
        "ROAD-LINE",
        "Route markings",
        "stripe",
        [(x, -13600, 0, x + 1700, -13480, 16) for x in range(-4000, 63000, 3400)],
    )
    for i, x in enumerate([800, 7350, 13900]):
        element(
            "CABIN-" + str(i + 1),
            ["Site office", "Welfare cabin", "Tool store"][i],
            "temp",
            [(x, -8500, 0, x + 6000, -5200, 2800)],
        )
        element(
            "COVER-" + str(i + 1),
            "Cabin roof",
            "tempRoof",
            [(x - 100, -8600, 2800, x + 6100, -5100, 3000)],
        )
        element(
            "PORCH-" + str(i + 1),
            "Cabin window and door",
            "glass",
            [
                (x + 500, -8540, 980, x + 2500, -8500, 2000),
                (x + 4000, -8540, 0, x + 5050, -8500, 2200),
            ],
        )
    for j, (x, lab) in enumerate(
        [(21400, "Duct stillages"), (33400, "Pipe rack"), (50200, "Formwork")]
    ):
        width = 8300 if j != 1 else 6300
        element(
            "PAD-" + str(j + 1),
            lab + " pad",
            "paving",
            [(x, -9800, -160, x + width, -2850, 0)],
        )
        if j == 1:
            for k in range(8):
                for g in range(2):
                    z = 310 + g * 440
                    rod(
                        f"RACK-{k}-{g}",
                        "Bundled pipe",
                        "cargo",
                        (x + 320, -8920 + k * 740, z),
                        (x + 6000, -8920 + k * 740, z),
                        215,
                    )
        else:
            element(
                "STACK-" + str(j + 1),
                lab,
                "storage" if j else "duct",
                [
                    (
                        x + 450 + i * 3850,
                        -9250 + k * 1610,
                        0,
                        x + 3850 + i * 3850,
                        -7900 + k * 1610,
                        1320 + 470 * (i + k) % 3,
                    )
                    for i in range(2)
                    for k in range(4)
                ],
            )
    # A delivery vehicle and a rectangular unloading area.
    element(
        "TRUCK",
        "Delivery trailer",
        "cargo",
        [(14300, -15800, 600, 22400, -13700, 1100)],
    )
    element(
        "TRUCK-CAB",
        "Tractor cab",
        "tempRoof",
        [(22400, -15800, 610, 24600, -13700, 2950)],
    )
    element(
        "TRUCK-LOAD",
        "Delivery load",
        "storage",
        [(14700, -15600, 1100, 22000, -13900, 2080)],
    )
    for j, x in enumerate((15400, 16800, 21200, 23600)):
        rod(
            "TYRE-" + str(j),
            "Trailer axle",
            "axle",
            (x, -15900, 370),
            (x, -13600, 370),
            360,
        )
    # Schematic mast, slewing unit, lattice boom, counterweight and hook.
    x, y = 45100, -6400
    z = 36100
    element(
        "TC-BASE",
        "Crane pad placeholder",
        "footing",
        [(x - 2600, y - 2600, -900, x + 2600, y + 2600, 300)],
    )
    element(
        "TC-MAST",
        "Tower mast",
        "crane",
        [
            (
                x + i * 880 - 95,
                y + j * 880 - 95,
                300,
                x + i * 880 + 95,
                y + j * 880 + 95,
                z,
            )
            for i in (-1, 1)
            for j in (-1, 1)
        ],
    )
    for k in range(15):
        bottom = 300 + k * 2370
        top = bottom + 2370
        for j, d in enumerate((-880, 880)):
            m = 880 * (-1) ** k
            rod(
                f"TC-V{k}-{j}",
                "Tower web",
                "crane",
                (x + m, y + d, bottom),
                (x - m, y + d, top),
                69,
            )
            rod(
                f"TC-U{k}-{j}",
                "Tower web",
                "crane",
                (x + d, y + m, bottom),
                (x + d, y - m, top),
                69,
            )
    element(
        "TC-CAB",
        "Crane cab",
        "cab",
        [(x + 920, y - 1600, z - 1900, x + 2150, y + 300, z)],
    )
    element(
        "TC-SW",
        "Tower head",
        "crane",
        [(x - 1250, y - 1250, z, x + 1250, y + 1250, z + 450)],
    )
    element(
        "TC-JIB",
        "Boom and counterjib",
        "crane",
        [
            (x - 39000, y + d - 85, z + 450, x + 10500, y + d + 85, z + 620)
            for d in (-620, 620)
        ]
        + [(x - 39000, y - 85, z + 1540, x + 10500, y + 85, z + 1710)],
    )
    for k in range(33):
        a = x - 39000 + 1500 * k
        for j, d in enumerate([-620, 620]):
            u, v = (a, a + 1500) if k % 2 == 0 else (a + 1500, a)
            rod(
                f"TC-J{k}-{j}",
                "Boom web",
                "crane",
                (u, y + d, z + 535),
                (v, y, z + 1625),
                61,
            )
    element(
        "TC-W",
        "Counterweight mass",
        "column",
        [(x + 7700, y - 970, z - 1850, x + 10200, y + 970, z + 430)],
    )
    rod("TC-CABLE", "Hook cable", "axle", (25500, y, 21100), (25500, y, z + 500), 42)
    element(
        "TC-HOOK",
        "Hook block",
        "safety",
        [(25150, y - 250, 20600, 25850, y + 250, 21100)],
    )
    # Two explicit alternatives for a lesson in delivery distance. Coordinates
    # are plan waypoints. They do not specify a lift path.
    model.paths = {
        "Near": [(-5000, -14800), (25500, -14800), (25500, -6400)],
        "Far": [(-5000, -14800), (54300, -14800), (54300, -6400)],
    }
