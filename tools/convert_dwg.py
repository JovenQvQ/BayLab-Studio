"""Convert A-401, reopen the new DWG and compare the plotted geometry.
Requires GNU LibreDWG 0.15 dxf2dwg, dwg2dxf and a compiled viewport helper.
A handle warning for the default ByBlock material can occur while the DXF
dictionary is read. Check for the actual material after writing the DWG.
"""

import argparse
from collections import Counter
from pathlib import Path
import shutil
import subprocess
import tempfile
import ezdxf
from check_drawings import ROOT, check_cad, xy


def fingerprint(entity):
    t = entity.dxftype()
    d = entity.dxf
    # Effective label position ignores unused left-aligned alignment coordinates.
    if t == "TEXT":
        alignment, a, b = entity.get_placement()
        data = (
            d.text,
            alignment,
            xy(a),
            xy(b) if b else None,
            d.style,
            round(d.height, 4),
            round(d.rotation, 5),
        )
    elif t == "LINE":
        data = xy(d.start), xy(d.end)
    elif t == "LWPOLYLINE":
        data = entity.closed, tuple(xy(q) for q in entity.get_points("xy"))
    elif t == "SOLID":
        data = tuple(xy(getattr(d, f"vtx{j}")) for j in range(4))
    elif t in {"ARC", "CIRCLE"}:
        data = (xy(d.center), round(d.radius, 4))
        if t == "ARC":
            data += (
                round(d.start_angle % 360, 4) % 360,
                round(d.end_angle % 360, 4) % 360,
            )
    else:
        raise ValueError(t)
    return t, d.layer, d.lineweight, d.color, d.linetype.upper(), data


def compare(a, b):
    for attr in ["$MEASUREMENT", "$PSLTSCALE", "$INSUNITS", "$DIMSTYLE"]:
        assert a.header[attr] == b.header[attr], attr

    def layers(doc):
        return {(o.dxf.name, o.dxf.color, o.dxf.plot) for o in doc.layers}

    assert layers(a) == layers(b)
    for doc in (a, b):
        assert doc.dxfversion == "AC1027"
        assert doc.materials.get("ByBlock").dxftype() == "MATERIAL"
        assert doc.styles.get("BL-ARIAL").dxf.font == "Arial.ttf"
        layout = doc.layouts.get("Layout1").dxf_layout.dxf
        assert layout.paper_width == 841 and layout.paper_height == 594
    x, y = [Counter(map(fingerprint, doc.modelspace())) for doc in [a, b]]
    assert x == y, (list((x - y).items())[:1], list((y - x).items())[:1])
    print(
        sum(x.values()),
        "model-space entities matched by type, layer, line style, colour, position and shape.",
    )


def convert(helper):
    source = ROOT / "drawings" / "A401-Level04.dxf"
    doc = ezdxf.readfile(source)
    handles = [layer.dxf.handle for layer in doc.layers if not layer.dxf.plot]
    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)

        def run(*args):
            subprocess.run(args, cwd=tmp, check=True)

        run("dxf2dwg", "--as", "r2013", "-o", "initial.dwg", source)
        run(helper.resolve(), "initial.dwg", "A401.dwg", *handles)
        run("dwg2dxf", "-o", "roundtrip.dxf", "A401.dwg")
        reread = tmp / "roundtrip.dxf"
        check_cad(reread)
        compare(doc, ezdxf.readfile(reread))
        assert (tmp / "A401.dwg").read_bytes().startswith(b"AC1027")
        shutil.copyfile(tmp / "A401.dwg", source.with_suffix(".dwg"))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("helper", type=Path, help="compiled tools/viewport.c")
    convert(p.parse_args().helper)
