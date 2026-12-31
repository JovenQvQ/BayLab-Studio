# Rebuild and verify BayLab

The finished study opens offline. These instructions are for editing the source or reproducing the checks. Work in **a separate copy of the extracted BayLab folder** because the generators overwrite the demonstration files. The commands use a POSIX shell.

## Start with the calculation

| Read in this order | What to look for |
| --- | --- |
| [core.mjs](../src/core.mjs) | Inputs, five solids, centreline offsets, service envelopes, clearance cases, headroom, straight length and sample costs. |
| [search.mjs](../src/search.mjs) | The finite domain, first failed check, tie-breaking, sensitivity studies and the exact intersection of feasible offset pairs. |
| [solids.mjs](../src/solids.mjs) | Each adjacent pair of legs meets at a common mitre plane. Pipe solids use a 32-sided approximation. |
| [exchange.mjs](../src/exchange.mjs) and [ifc.js](../src/ifc.js) | State format, element tags and IDs, CSV tables and IFC4 STEP serialization. |
| [revit.mjs](../src/revit.mjs) and [Revit 2026 source](../revit/) | Active-route export, building data, editable and reference modes, in-model comparison and independent readback. |
| [nearby.mjs](../src/nearby.mjs) and [extract_context.py](../tools/extract_context.py) | Three fixed profiles measured from both IFC exports, six extra pair checks, and one result per passing layout. |
| [progress.mjs](../src/progress.mjs) | Per-lesson completion flags shared between tabs when local storage is available. |
| [lessons.mjs](../src/lessons.mjs) and [challenge.mjs](../src/challenge.mjs) | Worked answers, input checks, budget test and review note. |
| [ifc-worker.mjs](../src/ifc-worker.mjs), [inspect.mjs](../src/inspect.mjs) and [qto.mjs](../src/qto.mjs) | Local web-ifc parsing, filters, bound checks, measured properties and repricing. |
| [issue.mjs](../src/issue.mjs) and [open-issues.mjs](../src/open-issues.mjs) | BCF export and the limited two-object BCF reader. |
| [faculty.py](../tools/faculty.py), [logistics.py](../tools/logistics.py) and [ifc_builder.py](../tools/ifc_builder.py) | Room, structural, service and logistics geometry, stable component identifiers and quantities. |
| [verify_faculty.py](../tools/verify_faculty.py) | Independent IFC readback, triangulated solid checks, support for named junctions and measurement of opening edges. |

**First small change.** In the lab, change the allowance below services from zero to 20 mm. Record which rule rejects the old minimum. Now run the same case from the source folder.

```sh
node --input-type=module <<'JS'
import { review, explore, resultFor } from './src/search.mjs'
const base = explore(review).picks.cost
const revised = { ...review, under: 20 }
console.table([base, explore(revised).picks.cost])
console.log('Old route under the revised rules', resultFor(revised, base).status)
JS
```

The original west minimum has only 10 mm above the height target. With the added allowance, the status becomes **Too low**. A duct side shift of 520 mm and pipe shift of 220 mm now give 2,710 mm at HK$18,096.48.

## Rebuild the online and offline pages

Use Node.js with npm. The checked environment used Node 26 and npm 11. Run the commands from the project directory, where `package.json` lives. Installation needs internet access unless the packages are cached.

```sh
npm ci
npm test
npm run build
```

The build embeds the study models, web-ifc worker, fonts, WebAssembly and sample BCF packs in `BayLab.html`. It generates the same landing page at `index.html` and `START-HERE.html`, plus the extension at `learning/South-shade.html`. The home page points to neighbouring files. The lab itself runs alone. Dependency and font licences are included in the generated HTML. Use the locked versions if changing the bundler.

## Build the Revit 2026 downloads

Use the Python environment below, Node.js, npm and the .NET 8 SDK. Keep the two checked-in ZIP files when working on the website alone. When changing the Revit source or any bundled model, drawing, schedule or issue, first regenerate and check the affected files. Then run the following from the repository root.

```sh
python tools/package_revit.py
node tools/check_revit_routes.mjs
npm run build
python tools/check_delivery.py --ffmpeg ffmpeg
```

The packager restores the locked Revit 2026 API references for compilation, checks all 13 inputs with the add-in's reader and compares them to independently read IFC geometry. It includes only the BayLab assembly. Use `--no-restore` after a successful restore if the projects and dependencies are unchanged. The [Revit build notes](../revit/README.md) also explain how to compile from the extracted kit and use local Autodesk references.

The [route test](../tools/check_revit_routes.mjs) sweeps each service’s offsets in both bays, then exercises edited dimensions and tight turns. It runs in a temporary directory and uses the active Python environment. Set `PYTHON` if the interpreter has another name.

The website build updates ZIP version links. The delivery check verifies package manifests, bundled source, the workbook, PDFs and subtitle timings. Supply the path to FFmpeg to decode the entire film and read back the embedded subtitles. Without `--ffmpeg` it skips those two media checks. See [Setup and first edit](../revit/Start.html) for the checks that need Revit on Windows.

## Publish on GitHub Pages

The [live studio](https://jovenqvq.github.io/BayLab-Studio/) serves the root of the `main` branch. Keep `.nojekyll` at the root and commit the generated pages alongside the source. Run the build before publishing changes. Open the project URL, start a lesson and play a film chapter to check the release. No server application or credentials are required by the lab.

## Recreate the models and drawings

The optional Python scripts were verified in a clean CPython 3.12 environment. The versions in [requirements.txt](../tools/requirements.txt) are the versions used for this example. On another platform you may need compatible wheels.

```sh
python3.12 -m venv ../baylab-venv
. ../baylab-venv/bin/activate
python -m pip install -r tools/requirements.txt
node tools/examples.mjs
python tools/ifc_builder.py
node tools/examples.mjs
python tools/extract_shades.py
python tools/extract_context.py
python tools/check_context.py
python tools/drawings.py
python tools/guide.py
python tools/audit_ifc.py --express models/*.ifc
python tools/verify_faculty.py
python tools/check_drawings.py
python tools/check_issues.py
npm test
npm run build
```

The EXPRESS validator uses the pytest assertion rewriter. The pinned requirements include it. The context extractor checks the storey datum, orientation, length, profile and identity of each of the three parallel runs. The independent solid check transforms the local trial IFCs into building coordinates and compares the actual exported surfaces. No alternative is appended to the bill.

The first examples pass writes the two repeated details used by the building generator. The second picks up the updated context manifest. The PDF scripts also create copies in `../output/pdf/`. The 10-page guide uses the included rendered plates and the fonts from npm. The A1 plotter uses Arial and DIN Alternate on macOS when present. Recheck labels if it falls back to Helvetica.

The study data and bills are reproducible. Regenerated IFC headers carry a new export time, and the corridor exporter assigns fresh IDs to container and relationship records. The study element tags and GlobalIds used by the issue packs stay stable. The issue packs, workbook, teaching images and film are saved examples. Reconcile and refresh those deliverables separately after changing the geometry or assumptions. The workbook can be edited directly in Excel. Its inputs are the original sample quantities and rates with the fixed comparison layouts.

### Optional DWG conversion

The DWG is an R2013 conversion of the generated DXF. GNU LibreDWG 0.15 restored plotting on non-plot layers, so the small C helper writes the three layer flags back before the round-trip check. The converter also logged a forward reference to material 1F while reading the DXF. The readback contained the ByBlock material. The comparison checks every drawable entity's effective placement, type, layer, line style, colour and geometry, plus the paper layout and viewport. Check a plot in the target authoring application before relying on it.

With the library headers and compiled GNU LibreDWG tools available, substitute their actual build directory for `DWG_ROOT`. The checked macOS build used a static library.

```sh
export PATH="$DWG_ROOT/programs:$PATH"
cc -std=c11 -I"$DWG_ROOT/include" tools/viewport.c "$DWG_ROOT/src/.libs/libredwg.a" -lm -o ../baylab-viewport
python tools/convert_dwg.py ../baylab-viewport
```

If these tools are unavailable, the supplied DWG still opens independently. After changes, use a trusted CAD application to save a fresh DWG from the DXF and verify it. Renaming a file extension does not convert its contents.

### Optional browser and issue checks

The browser test uses an installed Chrome and Playwright. The test starts its own temporary output directory and blocks no user windows. It runs against local file URLs, rejects page errors and unexpected HTTP requests, exercises all lessons and verifies saved and reopened files. It prints its results directory on the first line.

```sh
npm install --no-save --package-lock=false playwright@1.62.1
node tools/browser-smoke.cjs
node tools/check_site.cjs
```

The first test exercises the local files. The second checks the published edition against the local downloads. Give it the base URL of an HTTP preview ending in `/` to try the same checks before publishing. It tests playback, caption and chapter controls, desktop and mobile layouts, both ZIPs, the Revit guide, a route export, the building viewer, issue revisions and the shade exercise.

With the reported directory assigned to `RESULTS`, compare every exported takeoff line to the independent bills. To regenerate the example issue packs in a working copy, use the second command, then rebuild the lab.

```sh
python tools/check_takeoff.py "$RESULTS"
python tools/check_issues.py --from-browser "$RESULTS"
npm run build
```

The reviewed packs were parsed with bcf-client and validated using buildingSMART's BCF-XML 2.1 [markup](https://raw.githubusercontent.com/buildingSMART/BCF-XML/release_2_1/Schemas/markup.xsd), [viewpoint](https://raw.githubusercontent.com/buildingSMART/BCF-XML/release_2_1/Schemas/visinfo.xsd) and [version](https://raw.githubusercontent.com/buildingSMART/BCF-XML/release_2_1/Schemas/version.xsd) schemas. If you have those three XSD files in one local folder, pass `--schemas "$SCHEMAS"` to the issue checker to repeat the XML validation. The checker never follows external model references.

## How to read the verification

- The search enumerates 10 mm steps. A service can run straight, drop or shift outward. The endpoints and the two turn stations stay fixed. Each pair has one first failed rule in the rejection totals. For the two main bays the tests compare every factorised result with the full route calculation.
- The nearby-service test compares every exported west and east passing layout against a second calculation in Y/Z. The optional Python solid check separately verifies the shared route and two equal-shift trials in both bays.
- The viewer rejects duplicate GlobalIds and mixed local corridor studies. It computes conservative overlaps from individual shape bounds. Hidden elements and filters change the bill and displayed selection. The interference screen covers the loaded model. Imported generic models are inspectable, subject to the viewer limits, but only explicit BayLab study quantities with compatible codes and units receive sample rates.
- The solid audit imports the generated civil and services IFCs afresh. It screens overlapping boxes over 0.01 mm and checks shared volume above 0.0000001 m³. It records the 208 intended same-system junctions separately. It excludes spaces, the independent site view, access zones and commissioning requirements. Each opening is verified against the exact swept service profile and wall edges.
- The six isolated study files are checked independently. The initial layouts each have two solid conflicts. The least-cost layouts have 70 mm minimum separation. The repeated details have 110 mm. Keep units, grid, candidate family and price assumptions attached to any reported optimum.

## If you want to remake the film

The finished MP4 already contains the narration. [timeline.json](../tools/film/timeline.json) records the chapter duration, edit ranges and bilingual cues. The [film source folder](../tools/film/) contains the rendering and timing code. It requires the model and Node dependencies above, Chrome, Playwright and FFmpeg with H.264 and AAC support. The extra handles, frames and floor treatment help orient the camera. They are excluded from the quantity model.

```sh
mkdir -p ../film-work/narration
node tools/film/variants.mjs ../film-work
python tools/film/mesh.py ../film-work
node tools/film/render.mjs ../film-work test
node tools/film/render.mjs ../film-work stills
node tools/film/render.mjs ../film-work chapters
```

Review the stills first. To use new narration, record ten 48 kHz, 16-bit PCM WAV files named `step0.wav` through `step9.wav` in `../film-work/narration/`. Adjust the edit ranges and captions to your recordings, then run the commands below. The original voice session files are not part of this distribution.

```sh
python tools/film/narration.py ../film-work
python tools/film/mux.py ../film-work
npm run build
```

[Return to the project map](../README.md)
