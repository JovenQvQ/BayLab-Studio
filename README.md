# BayLab Studio

**Can the same smoke duct and fire pipe layout work in two different bays?** In this interactive BIM lab, route both services through a campus building, check your design against nearby systems and trace the cost of a single duct from the IFC to the bill.

**[Open BayLab Studio online](https://jovenqvq.github.io/BayLab-Studio/)** · [Go straight to the 3D lab](https://jovenqvq.github.io/BayLab-Studio/BayLab.html) · [Download the complete project](https://github.com/JovenQvQ/BayLab-Studio/archive/refs/heads/main.zip) · [Read the learning guide](learning/BayLab-learning-guide.pdf) · [See the four A1 drawings](learning/BayLab-drawings.pdf) · [Review the checks](learning/Checks.md)

![Level 04 of the teaching building with the coordinated services running through the central corridor](learning/plates/level04.png)

## Start the 75-minute lesson

[Start online](https://jovenqvq.github.io/BayLab-Studio/) or extract the complete download and open [START-HERE.html](START-HERE.html) offline. Start with the 2 minute 52 second film. Pause at 0:40, predict the headroom and then open lesson 1. The guided study takes about 75 minutes. The south-window example adds about 10 minutes.

For a single-file demonstration, copy [BayLab.html](BayLab.html) alone. The lab contains the exercises, search, IFC examples, cost inspection and eight review issues. A desktop browser with WebGL 2 gives the full 3D experience. The plan, section, calculations and exports remain available without WebGL. No server, account or installation is needed to study the examples.

## Edit the model in Revit 2026

[Download the Revit 2026 kit](https://jovenqvq.github.io/BayLab-Studio/downloads/BayLab-Revit-2026.zip) · [Setup and first edit](https://jovenqvq.github.io/BayLab-Studio/revit/Start.html) · [Read the source](revit/) · [IFC and CAD without an add-in](https://jovenqvq.github.io/BayLab-Studio/downloads/BayLab-IFC-CAD.zip)

1. Extract the kit, open `START-HERE.html` and follow the per-user setup for Windows. The ZIP includes the C# project, an unsigned add-in and 13 model inputs.
2. In a fresh project, use **Add-Ins → External Tools → BayLab - Build model**. Try `Models/West-shared.revit.json` as **Reference solids** first. The guide walks you through changing beam B-01 by 40 mm and comparing the result with **Check model**.
3. For native walls and floor sketches, start a new project with `Level04-Combined.revit.json` or `Building.revit.json` and select an editable mode. The optional MEP mode requests individual ducts, pipes and trays where the template supports them. Review any fallback solids, check the model and save your own RVT using **File → Save As → Project**.
4. To transfer a different route, use **Export → Revit 2026** in the lab and select that `.revit.json` in Build model. Keep a separate **Save study** file to resume in the browser.

Framing, doors, windows and equipment use DirectShape geometry. Native service runs are separate segments and need fittings. The kit contains no prebuilt RVT or RFA. The add-in compiled against the Revit 2026 API and its input geometry was checked against the IFCs. A run inside Revit on Windows is still required to verify placement, editing and save/reopen behaviour.

## What to leave with

1. **A section.** Start with the straight route. Use the five cuts to distinguish a local conflict from a whole-bay result. Sketch how lowering the duct changes the walking height.
2. **A decision.** Compare the cheapest route for each bay with one repeated route. State which alternative you priced against and which constraint influenced your choice.
3. **An audit trail.** Open IFC viewer, choose Trace a cost and find the duct tagged `04-W-SD-04-03`. Match its surface line to Audit G23. Give the turn allowance its own line.
4. **A review issue.** In IFC viewer choose Review issues. Inspect issue 6, then choose Check revision. Compare the revised nominal opening with OP-15. Say what you would ask the design team to confirm.
5. **Your own solution.** In Lessons choose Try the challenge. Save the review note, study JSON, selected IFC and clearance CSV from the same revision. Complete page 8 of the guide before opening the answer key on page 10.

The browser remembers completed exercises when local storage is available. **Export → Save study** keeps the inputs, Independent offsets, selected route, section station, view and the matching practice note. **Save review** creates a readable text copy. Save BCF issues separately. Drafts stay in the current tab until you export them.

## Try a five-minute coordination check

1. On the start page choose **06 · Check the building → Nearby services**. The 800 mm trial passes the original two-service checks. Identify the two added runs it intersects.
2. Choose **Shared detail**. The duct moves 520 mm and the pipe moves 360 mm. The closest of the six extra pairs has 170 mm between surfaces. The original bay still controls at 110 mm.
3. Select an IFC tag to inspect the original run. Return to **Coordinate** and use **Save six checks** to record the preview, or **Save all layouts** to audit the wider check across the entire bay search.
4. Try **Split lanes** at 620 mm. Explain how a route with no hard clash can fail a gap requirement. [Check the arithmetic](learning/Checks.md#nearby-services-on-level-04) after making your prediction.

The preview leaves the study unchanged. The main Export menu uses the selected design. The extra checks apply to the west and east example geometry. They cover the two parallel mains and the power tray, with separate review still needed for branches, supports and access.

## Find a file

| Location | What to use |
| --- | --- |
| [Revit 2026](revit/README.md) | Build a model, resize a rectangular solid and export a comparison CSV. The [two ZIPs](downloads/) also include the IFC, CAD, schedules, drawings and issue packs. |
| [Learning guide](learning/BayLab-learning-guide.pdf) | Ten A4 pages. Fill in page 8 in a PDF reader that saves forms. |
| [Film](learning/BayLab-walkthrough.mp4) | 1080p, original model views, AI-generated English voice and English captions. Traditional Chinese is selectable. Both SRT transcripts are in the same folder. |
| [Drawing set](learning/BayLab-drawings.pdf) | Four A1 sheets. A-401 floor plan, M-401 service plans and sections, M-402 shaft openings, C-101 logistics. Print at 100%. |
| [DWG](drawings/A401-Level04.dwg) and [DXF](drawings/A401-Level04.dxf) | Full-size model space in mm. Layout1 contains a 1:100 A1 view. Verify text and plotting in your target application. The bay SVGs are illustrative. |
| [Cost workbook](learning/BayLab-cost-study.xlsx) | Change yellow cells in Rates in a copy. The workbook reprices fixed alternatives. Re-run geometry and search separately in the lab. |
| [South window](learning/South-shade.html) | Explore a shadow in a vertical section and price changes to 76 overhangs. No weather or annual energy model is assumed. |
| [Review log](issues/Review-log.csv) | Eight open topics in three BCF 2.1 packs. Compare their original IFCs with the indicated revisions. |
| [Quantities](quantities/) | Room, door and window schedules, separate bills, shade pairs, opening register, route checks, feasible designs and solid audit. |
| [Rebuild notes](learning/Rebuild.md) | Source map, optional developer setup, checks and regeneration order. |
| [Transfer checklist](learning/Transfer.md) | How to adapt the example to the competition task book. |
| [Validation record](learning/Checks.md) | What was measured and where the checks stop. |

## Rebuild and test

The ready-to-open pages are checked in. To work on the source, run the following commands in the repository root using Node.js and npm.

```sh
npm ci
npm test
npm run build
```

- [src](src/) contains the geometry, search, interface and IFC export code. Start with [core.mjs](src/core.mjs) and [search.mjs](src/search.mjs).
- [tests](tests/) covers the engineering rules and data exchange. [tools](tools/) contains the authoring and verification scripts.
- [Rebuild instructions](learning/Rebuild.md) cover full model regeneration and the browser tests. See [third-party components](THIRD_PARTY.md) for the bundled dependencies and their sources.

The repository includes the film and source materials for the lab. A separate live slide presentation and the original administrative documents are outside this distribution.

## Read the files together

- Load **Faculty-Civil.ifc** and **Faculty-Services.ifc** together. They share building coordinates. The civil file includes architecture, structure and spaces. The services file contains representative MEP geometry.
- Use **Level04-Combined.ifc** on its own. It repeats elements from the two discipline files. **Site-Logistics.ifc** includes a copy of the exterior for context. Open the site as a separate view. The viewer rejects repeated element IDs to prevent double counting and retains the previous bill.
- The West and East study IFCs use independent local origins. Each represents one revision of one corridor. Load one at a time. Use **Open in lab** when the embedded inputs agree with the IFC tags, classes and extents. A generic IFC opens for inspection. It cannot automatically turn into an editable corridor.
- In [studies](studies/), `*-before.json`, `*-least-cost.json`, `*-shared.json` and `Practice-challenge.json` open in the lab. The two `*-detail.json` files are geometry records for the building generator.
- The full model includes the chosen shared detail in repeated bays. Its service running lengths cover only the modelled extents. The workbook decision compares the two Level 04 bays only.
- There are **3,015 elements** in the paired model. Twelve conceptual photovoltaic groups are unpriced. The remaining 3,003 elements produce **3,131 quantity lines** because 128 extra rows represent bends.

## Reopen a review

1. Open `West-before.ifc`, `East-before.ifc` or `Core-before.ifc`. Use the matching `*-review.bcfzip` in [issues](issues/). **Review issues** also opens all eight examples from the embedded copies.
2. Select a candidate pair. **Zoom to overlap** centres the camera on the common part of the two shape bounds. Drag to orbit. Enter a precise question. **Save BCF issue** downloads a new topic with a model reference, both GlobalIds, the note, viewpoint and PNG. The IFC itself stays separate.
3. **Open** can read BayLab’s two-object orthographic BCF 2.1 exports. For an external file, open its IFC first. The reader ignores external resources, attachments and unrelated BCF features. Do not assume it can import a full third-party issue database.
4. For the supplied original models, **Check revision** follows the same obstacle and the re-routed service segments or revised shaft panels. The viewer screens individual shape bounds. Use the separate solid check for measured overlaps. Final service, sleeve and fire-stopping acceptance remains with the designers.

## Scope and assumptions

The original 2025 student competition brief motivated this independent teaching case. The supplied material did not include the organiser’s issued structural set, approved discipline designs or a verified price month. Geometry, design rules and HKD rates are illustrative. The package is for learning and review. Construction, tendering and formal submission each require additional verified inputs and native work.

No model files are uploaded by the lab. Use examples or data you are authorised to review. If you share a study or issue elsewhere, review the IFC file names, object IDs, notes and snapshots first.
