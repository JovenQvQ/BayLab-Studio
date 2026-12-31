# What was checked

These results apply to the supplied BayLab example at its default settings. Changes to the geometry, rates or coordination limits need a fresh run. The [rebuild notes](Rebuild.md) identify the tools.

## Route comparison

| Case | Beam conflicts in the original | Lowest cost, HKD | Lowest route height / gap, mm | Shared 2 height / gap, mm |
| --- | ---: | ---: | ---: | ---: |
| West | 2 | 17,763.68 | 2,410 / 70 | 2,730 / 110 |
| East | 2 | 18,172.48 | 2,620 / 70 | 2,620 / 110 |

The search tests 21,033 pairs in each bay. A separate full calculation checks each pair in the search tests. The two cheapest routes give HK$35,936.16. Requiring a shared detail costs at least HK$36,344.96. Using the repeated 520 / 360 mm detail costs HK$36,405.76, including all eight turn allowances per bay.

The 52 Node tests cover geometry, search, pricing, nearby services, independent practice, answer validation, cross-tab progress, drawings, exchange with IFC and Revit, BCF serialization and the shadow study. For the new bay, the test checks both extra goals on every base-feasible route. Two solutions satisfy them.

## Nearby services on Level 04

Use **Nearby services** below the route comparison. The three [fixed sections](../quantities/Parallel-services.json) match the separate services IFC and the combined floor IFC. All three span both bays. There are six additional pairs to test for each route.

| Bay | Passing the original checks | Overlap with an added run | No overlap, insufficient gap | All six extra gaps ≥ 70 mm |
| --- | ---: | ---: | ---: | ---: |
| West | 4,620 | 3,440 | 504 | 676 |
| East | 3,318 | 2,724 | 308 | 286 |

**Check the 620 mm trial by hand.** The fire pipe centre moves from 1,730 to 2,350 mm. The sprinkler main is at 2,500 mm. Their centres differ by 150 mm sideways and 10 mm vertically. The sum of the radii is 80 + 45 = 125 mm. The surface gap is √(150² + 10²) − 125 = **25.33 mm**. There is no overlap, but the gap is below 70 mm.

**Try 800 mm next.** The duct intersects the cold water main `04-CW-M` and the fire pipe intersects the sprinkler main `04-SP-M`. The fire pipe is still exactly 70 mm from the power tray `04-CT-M`. A single passing pair proves little about the other five.

**Check the chosen detail.** At 520 / 360 mm the smallest additional gap is 170 mm between the duct and the cold water main. The original minimum remains 110 mm. The printed report uses the selected route. The two preview buttons leave it unchanged.

The [independent solid check](../tools/check_context.py) confirms both 800 mm overlaps and the 170 mm shared-route gap in each bay. Its faceted pipes give 25.86 mm for the 620 mm trial. The nominal circular profiles give 25.33 mm. Both fail. The six pairs exclude branches, sprinklers below their main, supports and access zones. These changes never edit the building IFCs.

## Revit 2026 transfer

The [kit](https://jovenqvq.github.io/BayLab-Studio/downloads/BayLab-Revit-2026.zip) is for Windows. The .NET 8 Release build passed with warnings treated as errors. The add-in manifest named the three command classes in the compiled assembly. The [reader](../revit/Check/) accepted all 13 supplied files and rejected eight malformed inputs. A fresh extraction reproduced the DLL and model files byte for byte with the same toolchain.

The [independent comparison](../revit/verify_models.py) matched the tags, IFC GlobalIds, types, bounds and volumes of all physical objects in the 12 IFC exports. The largest measured bounds difference was approximately 0.0125 mm, from meshing circular profiles. The 3,015 building objects are the exact union of the civil and service inputs. The 368 objects on Level 04 are a subset of that union. Keep each alternative in a separate project.

The [extra route test](../tools/check_revit_routes.mjs) sent 1,300 exports through the same .NET reader. The sample includes tight turns, clashes and failed headroom checks. The 104 independently read trial IFCs matched all 1,368 corresponding objects. A correctly transferred design can still fail a coordination rule.

These figures describe the **input geometry**. Revit was unavailable on the build host. In a new Revit 2026 project, [run the beam exercise](../revit/Start.html#first) and check the CSV before and after the 40 mm change. Repeat the comparison after reopening your project. Review the template's service types, pipe outside diameters, wall pieces and slab openings. A 1 mm bounds check cannot prove connectivity, clearance or suitability for construction.

## Cross-checks

| Evidence | Check and result | Limits |
| --- | --- | --- |
| IFC schema | All 12 IFC4 files passed the IfcOpenShell checks with EXPRESS rules. The two original corridor models contain their intentional clashes. The six route models were also checked for solid intersections. | Schema validity alone cannot prove design correctness. |
| Building | 2,281 civil and 734 services objects. Door and window sizes, room IDs and all Level 04 object IDs matched the schedules and combined export. | 255 spaces are counted separately from physical elements. The site is separate. |
| Geometry | The independent check tested 880 civil pairs, 113 service/civil pairs and 336 service pairs after spatial screening. It found 208 named same-system junctions and zero other overlaps above the volume threshold. | Only modelled solids in the paired exports. Fitting details, access zones and performance checks remain outstanding. |
| Openings | Four measured Level 04 wall conflicts before, zero after. The eight-storey model has 32 checked shaft crossings. Each revised void was measured from exported panel edges and matched to the exact branch profile. | A geometric opening still requires review of sleeves, seals, installation clearance and approvals. |
| BCF | All eight topics reopened in the lab and an independent reader. The selected IDs existed in the original and revised models. Each included a camera and PNG. Markup, version and viewpoint XML passed the [buildingSMART schemas](Rebuild.md#optional-browser-and-issue-checks). | The lab reader is scoped to the two-object orthographic issues it writes. Topic status remains open for design review. |
| CAD | R2013 DWG read back through LibreDWG into DXF. All 1,137 model-space entities matched the DXF source. 18 axes, 72 columns, 31 doors, 20 windows, 32 space/shaft labels and the 1:100 viewport passed. | The converter warned about a forward reference to a default material. The material was present on readback. A commercial CAD plot was not tested. |
| Sheets and guide | All four A1 sheets were rendered and checked. Vector lengths include 600 mm and 250 mm for the A-401 building. All ten guide pages were rendered. Nine worksheet fields were filled, saved and reread in a test copy. | The supplied guide keeps the fields blank for practice. Use actual-size printing for the A1 sheets. |
| Prices | The viewer's 3,131 priced lines match the CSV extracts by tag, rate ID, unit, quantity and amount. Independent subsets of 384 Level 04 and 18 west-bay lines matched. Sample totals are HK$12,274,179.07 civil and HK$1,678,231.04 services. | The 12 unpriced rooftop PV groups and the simplified scope prevent using this as a project budget. |
| Workbook | All six sheets reopened. An independent recalculation matched all 392 stored formula results. Eight audit rows returned OK. Changing the pipe rate to HK$480/m increased the shared-detail premium to HK$76.80. A zero override also worked, and invalid inputs triggered checks. | The six sheets contain a snapshot of the teaching quantities. Edits do not rewrite the IFC or re-run the search. |
| Film | Decoded H.264, 1,920 × 1,080, 24 fps, 4,128 frames and 172 seconds. The start page includes ten chapter controls, an English and Traditional Chinese transcript and 41 Chinese cues. | English captions are part of the image. The voice is AI-generated. Optional subtitle support depends on the player. |
| Delivery | Both ZIPs passed integrity and SHA-256 checks. The browser downloads match the packaged files. The active route exports as a separate Revit input. | The checksums inside the archives detect damaged files. Use the release checksums to verify whole downloads. |
| Offline use | Desktop Chrome exercised file round-trips, concurrent lesson tabs, resets, challenge notes, issue drafts, duplicate rejection, extra checks, model views, shade controls, playback and layouts to 320 px. The offline run required no HTTP requests. | Other browsers and native software may render the exchange files differently. |

[Return to the project map](../README.md)
