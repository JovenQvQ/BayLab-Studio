"""Build the two public downloads from an explicit allowlist.

Run in the repository with the Python model dependencies and .NET 8 SDK.
Nothing from the local Revit or NuGet folders is redistributed.
"""

import argparse
import subprocess
import sys
import tempfile
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
ADDIN = ROOT / "revit/Addin"
DLL = ADDIN / "bin/Release/net8.0-windows/BayLab.Revit.dll"
MANIFEST = ADDIN / "BayLab2026.addin"
DEST = ROOT / "downloads"


def run(*args):
    subprocess.run(args, cwd=ROOT, check=True)


def collect(*patterns):
    records = {}
    for pattern in patterns:
        paths = sorted(ROOT.glob(pattern))
        if not paths:
            raise FileNotFoundError(pattern)
        for p in paths:
            assert p.is_file() and not p.is_symlink(), p
            records[p.relative_to(ROOT).as_posix()] = p.read_bytes()
    return records


def package(name, contents):
    assert len(contents) == len({k.casefold() for k in contents})
    assert not any(".." in k.split("/") or k.startswith("/") for k in contents)
    hashes = "".join(
        sha256(contents[k]).hexdigest() + "  " + k + "\n" for k in sorted(contents)
    )
    contents["SHA256SUMS.txt"] = hashes.encode()
    DEST.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=DEST) as tmp:
        out = Path(tmp) / (name + ".zip")
        with ZipFile(out, "w") as z:
            for key in sorted(contents):
                # Stable timestamps and order make rebuilds comparable.
                item = ZipInfo(name + "/" + key, date_time=(2026, 12, 31, 0, 0, 0))
                item.create_system = 3
                item.external_attr = 0o100644 << 16
                z.writestr(
                    item, contents[key], compress_type=ZIP_DEFLATED, compresslevel=9
                )
        with ZipFile(out) as z:
            assert z.testzip() is None
            assert all(z.read(name + "/" + k) == v for k, v in contents.items())
        print(name, len(contents), "files,", out.stat().st_size, "bytes")
        out.replace(DEST / out.name)


def build(restored):
    with tempfile.TemporaryDirectory() as tmp:
        models = Path(tmp) / "Models"
        spans = Path(tmp) / "readback"
        run(sys.executable, "revit/export_models.py", models)
        switch = "-p:UseReferencePackages=true"
        if not restored:
            run("dotnet", "restore", "revit/Addin", switch, "--locked-mode")
            run("dotnet", "restore", "revit/Check")
        run(
            "dotnet",
            "build",
            "revit/Addin",
            "-c",
            "Release",
            switch,
            "--no-restore",
            "-warnaserror",
        )
        run(
            "dotnet",
            "run",
            "--project",
            "revit/Check",
            "--no-restore",
            "--",
            models,
            spans,
            DLL,
            MANIFEST,
        )
        run(sys.executable, "revit/verify_models.py", models, spans)
        exchange = collect(
            "models/*.ifc",
            "drawings/A401-Level04.dwg",
            "drawings/A401-Level04.dxf",
            "learning/BayLab-drawings.pdf",
            "quantities/Faculty-rooms.csv",
            "quantities/Faculty-doors.csv",
            "quantities/Faculty-windows.csv",
            "quantities/Opening-register.csv",
            "issues/*-review.bcfzip",
            "issues/Review-log.csv",
        )
        exchange["READ-ME.txt"] = (ROOT / "revit/IFC-README.txt").read_bytes()
        assert sum(k.endswith(".ifc") for k in exchange) == 12
        source = collect(
            "revit/Addin/*.cs",
            "revit/Addin/*.csproj",
            "revit/Addin/*.addin",
            "revit/Addin/packages.lock.json",
            "revit/Check/*.cs",
            "revit/Check/*.csproj",
            "revit/README.md",
            "revit/*.py",
            "revit/export-bays.mjs",
            "tools/faculty.py",
            "tools/logistics.py",
            "tools/ifc_builder.py",
            "revit/requirements.txt",
            "studies/*.json",
            "src/exchange.mjs",
            "src/ifc.js",
            "src/core.mjs",
            "src/solids.mjs",
            "src/revit.mjs",
            "THIRD_PARTY.md",
        )
        source["package.json"] = (ROOT / "revit/kit-package.json").read_bytes()
        examples = {
            "Models/" + p.name: p.read_bytes() for p in models.glob("*.revit.json")
        }
        assert len(examples) == 13
        kit = {
            "START-HERE.html": (ROOT / "revit/Start.html").read_bytes(),
            "Addin/BayLab2026.addin": MANIFEST.read_bytes(),
            "Addin/BayLab2026/BayLab.Revit.dll": DLL.read_bytes(),
            **examples,
            **{"Reference/" + k: v for k, v in exchange.items()},
            **{"Source/" + k: v for k, v in source.items()},
        }
        package("BayLab-IFC-CAD", exchange)
        package("BayLab-Revit-2026", kit)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Packaging needs the model assertions enabled.")
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "--no-restore", action="store_true", help="Reuse a prior dotnet restore"
    )
    build(cli.parse_args().no_restore)
