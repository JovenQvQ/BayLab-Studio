"""Compare the offline viewer's three downloaded quantity lists to the
separate source bills. Run with the browser-smoke results directory.
"""

import csv, math, sys
from pathlib import Path


def read(path):
    with path.open(encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def key(row):
    return (row["IFC tag"], row["Rate ID"])


def check(folder, root):
    rows = read(root / "quantities/Faculty-civil.csv") + read(
        root / "quantities/Faculty-services.csv"
    )
    reference = {key(r): r for r in rows}
    assert len(rows) == len(reference) == 3131
    for file, where, expected in [
        (
            "west",
            lambda r: (
                r["Level"] == "4"
                and r["Bay"] == "West"
                and r["Rate ID"] in {"DU", "FW", "DB", "FB"}
            ),
            18202.88,
        ),
        ("level04", lambda r: r["Level"] == "4", 1671561.17),
        ("federation", lambda r: True, 13952410.11),
    ]:
        src = {key(r): r for r in rows if where(r)}
        actual = read(folder / f"{file}.csv")
        total = 0
        for item in actual:
            a = src.pop(key(item))
            assert a["Scope"] == item["Scope"]
            assert a["Unit"].replace("2", "²").replace("3", "³") == item["Unit"]
            for m, n in [
                ("Quantity", "Quantity"),
                ("Sample HKD/unit", "Sample HKD per unit"),
                ("Sample HKD", "Sample amount HKD"),
            ]:
                assert math.isclose(float(a[m]), float(item[n]), abs_tol=1e-5), (
                    a,
                    item,
                )
            total += float(item["Sample amount HKD"])
        assert not src
        assert round(total, 2) == expected, (file, total, expected)
        print(
            file,
            len(actual),
            "lines checked against IFC tag and rate ID, HKD",
            round(total, 2),
        )


if __name__ == "__main__":
    check(Path(sys.argv[1]), Path(__file__).resolve().parents[1])
