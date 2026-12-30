"""Build and/or validate the small BCF 2.1 practice issue packs.
Optional --schemas points to the public buildingSMART BCF-XML release_2_1
Schemas folder. All live checks use the local files and do not fetch data.
"""

from argparse import ArgumentParser
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from io import BytesIO
import csv
from bcf.v2.bcfxml import BcfXml
import ifcopenshell
from PIL import Image
from lxml import etree

ROOT = Path(__file__).resolve().parents[1]
GROUPS = {"West": 2, "East": 2, "Core": 4}


def pack(directory, base, count, dest):
    key = base if base != "Core" else "core"
    with ZipFile(dest, "w", compression=ZIP_DEFLATED) as output:
        for n in range(1, count + 1):
            with ZipFile(directory / f"{key}-before-{n}.bcfzip") as source:
                for entry in source.namelist():
                    if entry == "bcf.version" and n > 1:
                        continue
                    output.writestr(entry, source.read(entry))


def read(path, base, count, schemas):
    original = base + "-before.ifc"
    revised = base + ("-after" if base == "Core" else "-shared") + ".ifc"
    raw = ifcopenshell.open(str(ROOT / "models" / original))
    elements = {o.GlobalId: o for o in raw.by_type("IfcElement")}
    resolved = ifcopenshell.open(str(ROOT / "models" / revised))
    updated = {o.GlobalId: o for o in resolved.by_type("IfcElement")}
    with ZipFile(path) as archive:
        assert archive.testzip() is None
        for name in archive.namelist():
            if name.endswith(".png"):
                img = Image.open(BytesIO(archive.read(name)))
                assert img.format == "PNG" and min(img.size) >= 200
                img.verify()
                continue
            if schemas:
                schema = schemas[Path(name).suffix]
                schema.assertValid(etree.fromstring(archive.read(name)))
    result = []
    with BcfXml.load(path) as saved:
        assert saved.version.version_id == "2.1" and len(saved.topics) == count
        for topic_id, item in saved.topics.items():
            t = item.topic
            assert topic_id == t.guid and item.header.file[0].filename == original
            assert t.topic_status == "Open" and t.description
            assert len(item.viewpoints) == 1
            handler = next(iter(item.viewpoints.values()))
            v = handler.visualization_info
            camera = v.orthogonal_camera
            dot = lambda a, b: a.x * b.x + a.y * b.y + a.z * b.z
            u, w = camera.camera_up_vector, camera.camera_direction
            assert abs(dot(u, w)) < 1e-6
            assert all(abs(dot(vec, vec) - 1) < 1e-6 for vec in (u, w))
            assert 0 < camera.view_to_world_scale < 100 and handler.snapshot
            ids = [o.ifc_guid for o in v.components.selection.component]
            assert len(set(ids)) == 2 and all(gid in elements for gid in ids)
            visibility = v.components.visibility
            assert not visibility.default_visibility
            assert {o.ifc_guid for o in visibility.exceptions.component} == set(ids)
            a, b = [elements[gid] for gid in ids]
            assert a.is_a() in {"IfcWall", "IfcBeam"}
            assert b.is_a() in {
                "IfcDuctSegment",
                "IfcPipeSegment",
                "IfcCableCarrierSegment",
            }
            assert a.GlobalId in updated and b.GlobalId in updated
            review = (
                "Verify sleeve and seal with the design team."
                if base == "Core"
                else "Confirm real fittings, supports and clearance."
            )
            result.append(
                [
                    base,
                    t.guid,
                    original,
                    a.Tag,
                    b.Tag,
                    a.GlobalId,
                    b.GlobalId,
                    revised,
                    "M-402" if base == "Core" else "M-401",
                    "Open for design review",
                    review,
                ]
            )
    return result


def main():
    p = ArgumentParser(description=__doc__)
    p.add_argument(
        "--from-browser",
        type=Path,
        help="Combine exported one-issue files in the browser QA directory.",
    )
    p.add_argument("--schemas", type=Path)
    args = p.parse_args()
    schemas = {}
    if args.schemas:
        for ext, name in [
            (".bcf", "markup"),
            (".bcfv", "visinfo"),
            (".version", "version"),
        ]:
            schemas[ext] = etree.XMLSchema(
                etree.parse(str(args.schemas / (name + ".xsd")))
            )
    dest = ROOT / "issues"
    dest.mkdir(exist_ok=True)
    rows = []
    for base, count in GROUPS.items():
        path = dest / f"{base}-review.bcfzip"
        if args.from_browser:
            pack(args.from_browser, base, count, path)
        rows.extend(read(path, base, count, schemas))
    assert len({r[1] for r in rows}) == 8
    assert len({tuple(r[5:7]) for r in rows}) == 8
    log = dest / "Review-log.csv"
    if args.from_browser:
        with log.open("w", encoding="utf-8-sig", newline="") as file:
            writer = csv.writer(file)
            writer.writerow(
                [
                    "Case",
                    "BCF topic",
                    "Open with",
                    "Obstacle tag",
                    "Service tag",
                    "Obstacle GlobalId",
                    "Service GlobalId",
                    "Compare with",
                    "Sheet",
                    "Review status",
                    "Next check",
                ]
            )
            writer.writerows(rows)
    with log.open(encoding="utf-8-sig") as file:
        assert list(csv.reader(file))[1:] == rows
    print(
        "8 BCF issues reopened, linked by object IDs and checked against the revision files.",
        "XML schemas checked." if schemas else "Optional schema checking skipped.",
    )


if __name__ == "__main__":
    main()
