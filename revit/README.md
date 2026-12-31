# BayLab for Revit 2026

[Download the kit](https://jovenqvq.github.io/BayLab-Studio/downloads/BayLab-Revit-2026.zip) · [Read the setup guide](https://jovenqvq.github.io/BayLab-Studio/revit/Start.html) · [Inspect the C# project](Addin/) · [Get IFC and CAD without an add-in](https://jovenqvq.github.io/BayLab-Studio/downloads/BayLab-IFC-CAD.zip)

This is an editable teaching example for full Revit 2026 on Windows. The ZIP supplies an unsigned .NET 8 add-in, source, reference files and model inputs. Create the RVT through **Save As** inside Revit. No Autodesk program binaries, RVT or RFA files are distributed. The assembly was compiled with the Revit 2026 API references. The Revit commands still need verification on the target Windows installation.

## First run

1. Extract the ZIP, open `START-HERE.html` and review the code. The source and the prebuilt DLL implement the same three commands. Follow local add-in policies.
2. With Revit closed, copy the contents of `Addin` together into `%APPDATA%\Autodesk\Revit\Addins\2026`. The manifest and the directory named `BayLab2026` should be siblings. If an absolute path is needed, replace each of the three Assembly values with the actual DLL path.
3. Open a new metric project. In **Add-Ins → External Tools**, use **BayLab - Build model** and choose `Models/West-shared.revit.json`. Select **Reference solids**. Verify 15 elements and run **BayLab - Check model** against the same JSON. Save a CSV and review any flags.
4. Select beam `BL-B-01`, use **BayLab - Resize box**, change Z from 820 to 860 mm and keep the top fixed. The underside moves to 2,740 mm. A fresh check should show a 40 mm difference. Save the result separately.
5. Try `Level04-Combined.revit.json` in a new project. For the entire eight-storey case use `Building.revit.json`. Start a new project for each alternative. The importer refuses to layer a second BayLab model over an existing one.

## What the commands build

| Option | Revit elements | Intended use |
| --- | --- | --- |
| Reference solids | One DirectShape per physical source, plus datums and views | Review the actual mitres, original collisions and coordinates. |
| Editable walls and floors | Wall pieces with automatic end joins disabled and sketched Floor elements with floor voids. Remaining components are DirectShapes. | Edit profiles, thicknesses, wall pieces and offsets. Panel seams are intentional. |
| Editable walls, floors and MEP runs | As above, plus separate duct, pipe and tray segments where compatible template types exist. | Adjust run sizes and endpoints, then design fittings, junctions and system connectivity in Revit. |

Framing, doors, windows, equipment and flight blocks are reference solids. Resize box supports individual axis-aligned cuboids. It leaves the XY centre fixed. Other solids may be moved, or regenerated from edited source. No parametric structural or hosted opening families are claimed. A 1 mm length tolerance in **Check model** is for transfer QA. It is independent of the exercise's minimum service gap.

The builder matches an existing level by project elevation or creates one. It duplicates wall and floor types before changing layer thickness. Grids and views are added to the new project. The MEP option uses the first matching template type in element-ID order and selects the system by classification. A missing compatible system or a rejected segment can produce a flagged reference solid. Runs are square-ended and unconnected. Pipe nominal size may give a different outside diameter in the template. The check compares the actual OD and the endpoint positions. Use reference geometry when measuring the original mitres. Check rotated sections, warnings, levels and routes in the target template.

The model data uses absolute XYZ millimetres and includes the source IFC GlobalId. Each Revit element receives source data via Extensible Storage, independent of the mutable Mark and Comments. Revit owns its new element IDs. The add-in does not synchronise manual edits back to IFC, BCF, the workbook or the browser. The 255 spaces remain in the separate room schedule and civil IFC.

## Edit the source

- [Model.cs](Addin/Model.cs) reads and checks units, IDs, closed geometry, axes and floor profiles before a transaction begins.
- [Construction.cs](Addin/Construction.cs) places native elements. [Geometry.cs](Addin/Geometry.cs) builds reference solids, including circular profiles and mitres.
- [Commands.cs](Addin/Commands.cs) runs the build and the box editor. [Provenance.cs](Addin/Provenance.cs) records the source. [Audit.cs](Addin/Audit.cs) compares tagged elements and exports review rows.
- [export_models.py](export_models.py) maps the same parametric source as the IFC writer. [export-bays.mjs](export-bays.mjs) calls the same exporter as the lab. [verify_models.py](verify_models.py) compares independent IFC readback with input solids and the .NET reader.

Use **Export → Revit 2026** in the [lab](https://jovenqvq.github.io/BayLab-Studio/BayLab.html) for any active route, including a failed trial. Save the editable study separately using **Save study**. Revit input files are deliberately separate from BayLab study JSON. The six local examples share the web lab's zero-height datum. The building uses 3,760 mm floor spacing.

## Build and check

Run the commands below from the repository root, or from the kit's `Source` directory. The kit contains a focused source subset. Inside its `Source` directory, `npm run bays` rebuilds only the six corridor examples with Node.js and no installed npm packages. For the website, use the full repository. For the Windows add-in use the .NET 8 SDK. The build prefers local Revit 2026 references under Program Files. Set `-p:RevitDir="…"` to use another install path. To reproduce the cross-build, select the pinned compile-only reference packages.

```sh
dotnet restore revit/Addin -p:UseReferencePackages=true --locked-mode
dotnet build revit/Addin -c Release -p:UseReferencePackages=true --no-restore -warnaserror
```

Use the resulting `revit/Addin/bin/Release/net8.0-windows/BayLab.Revit.dll` in the installed `BayLab2026` directory together with the supplied manifest one directory above. Do not package RevitAPI or RevitAPIUI DLLs.

With Python 3.12, the project requirements, Node.js and the .NET 8 SDK, regenerate all 13 files and check their geometry. The .NET reader test is portable. It does not run Revit.

```sh
python -m pip install -r revit/requirements.txt
python revit/export_models.py work/Models
dotnet run --project revit/Check -- work/Models work/spans revit/Addin/bin/Release/net8.0-windows/BayLab.Revit.dll revit/Addin/BayLab2026.addin
python revit/verify_models.py work/Models work/spans
```

To check your own downloaded route without starting Revit, use `dotnet run --project revit/Check -- --inspect path/to/your.revit.json`. You can also supply a directory of Revit inputs. This validates the file format and solid definitions and reports the number of sources and requested runs.

The verifier tests every physical object against the IFCs, including the two intentional beam conflict studies and the original shaft crossings. It checks identities, axis-aligned bounds and solid volumes. It also checks that the combined building is the exact union of both disciplines. Straight circular solids are measured using tessellation. The assembly check reads the manifest, command types and reference versions without loading Autodesk code.

For a changed building, update both the parametric data and the corresponding IFCs using the full repository's [rebuild instructions](https://github.com/JovenQvQ/BayLab-Studio/blob/main/learning/Rebuild.md). Never replace a baseline or its quantities with a trial without repeating the independent checks.

[Autodesk add-in registration](https://help.autodesk.com/cloudhelp/2026/ENU/Revit-API/files/Revit_API_Developers_Guide/Introduction/Add_In_Integration/Revit_API_Revit_API_Developers_Guide_Introduction_Add_In_Integration_Add_in_Registration_html.html) · [Autodesk IFC workflow](https://help.autodesk.com/cloudhelp/2026/ENU/Revit-Model/files/GUID-C61C2E42-0561-48C9-8459-3EAC10EC8E16.htm)
