# How to turn the example into a team project

Use the **2025 first Greater Bay Area BIM Application Competition student task book** as a historical assignment. References below use the printed page numbers inside the Chinese brief. Confirm the current organiser's documents, revision numbers, software choices, eligibility and dates before starting a new entry.

## Begin with a question you can test

**Recommended question**

Can one detail for smoke duct and fire main pass the controlling beams on Level 04? How much does it cost compared with local solutions, and what changes if you allow for supports?

Two other directions work well as extensions. The wet riser study asks how a team can detect missing wall openings and prove which interventions worked. The south-window study asks how much added projection changes one shadow and the quantity of canopy material. Keep a clear distinction between measured geometry and an inferred performance claim.

## What this case covers

| Task and printed pages | Teaching evidence | What your team must supply or verify |
| --- | --- | --- |
| Programme and concept, pp. 2–3 | The 70 m × 50 m plot has 3,500 m². Eight 60 m × 25 m rectangles give 12,000 m² of nominal floor plates. The schedule records 35 labs, 37 offices, 9 meeting rooms and 4 studios, above the stated minima of 30, 30, 3 and 3. It includes the lobby, duty room, toilets, shafts, support spaces, network room and stairs. | Confirm the actual boundary, applicable area rules, access, egress, services, circulation and a 50-year design basis. The sum of net room areas differs from the floor-plate figure. Review the applicable energy standard. |
| Structure and architecture, pp. 3–4 | Separate building and services IFCs. The teaching building includes footings, framing, floor plates, openings, partitions, doors, windows, stairs and shading. The roof panels are conceptual. | Use the issued structural drawings, confirm the grid and datum, rebuild and save the actual native model. The brief excludes reinforcement and interior decoration. Show how energy and green design motivated form or detailing. |
| MEP, pp. 2–4 | Nominal cold-water distribution, soil and rain risers, fire main, hydrant branches, sprinkler examples, power trays and boards, wall AC units, smoke duct runs and stair air risers. | Design and verify the required systems from actual room demand. Complete the branches, terminal connections, equipment, controls, fittings, sizing and performance checks. Document the main-to-distribution-board route. The brief excludes room lighting and sockets. |
| Model information and Level 04 plan, p. 4 | A-401 in the drawing set and the DWG/DXF pair share model coordinates with the IFC. The plan includes axes, dimensions, room names and opening schedules. | Separate same-size components when properties differ. Check every name, tag, size, location and note against the current native model. Export a 1:100 Level 04 DWG. The supplied teaching DWG was converted from DXF and checked by round-trip, without a commercial CAD plot test. |
| Coordination, pp. 4–5 | Two beam cases, eight BCF issues, 32 shaft openings and an IFC solid audit. A saved negative result helps explain design changes. | Define a discipline-pair matrix. Include beams against fire water and HVAC. Run the full matrix on the current federation, confirm each finding, log an owner and verify every revision. Check service clearances, access, supports, fittings, openings and fire protection separately. |
| Quantities and pricing, pp. 5–6 | Civil and services bills, a six-sheet workbook and a tag-to-rate audit. Sample rates are hypothetical. PV groups are excluded from the totals. | Choose the route allowed for your team. The brief identifies the 2024 national bill and 2018 Guangdong building and installation schedules, with local options for Hong Kong and Macao. Record the selected basis, a permitted price month within the previous year, price sources, units, fees, tax treatment and scope. Save the required native quantity and cost files. |
| Site planning, pp. 6–7 | The site IFC and C-101 show material pads, cabins, temporary roads, a delivery vehicle and a tower crane. The two paths assume one-way rectilinear travel. | Import the current model into the selected planning tool. Establish sequence, equipment, access, storage and temporary works. Verify turning paths, pedestrian segregation, actual capacities, radii and exclusion areas with competent reviewers. Deliver the native planning file. |
| Optional study, p. 7 | A cut through a south-facing window uses measured IFC geometry and tests overhang projection, one idealised sun direction and sample price changes. | Produce project-specific evidence for any performance claim. Record assumptions and limitations in the slides or film. |
| Communication and packaging, pp. 7–9 | The example film runs 2:52 at 1080p. The accompanying presentation is separate. | Tell your own project story using your own work. Check narration, captions, 1080p or higher, MP4, five minutes or less and the 400 MB limit. Keep the presentation within 100 MB. The text asks for PPT while the illustrated example uses PPTX. Check the required extension with the organiser. Remove identifying team and school details from presentation content and video. Follow the separate naming rule for the external folder and files. |

The cost basis in the task book assumes the five utilities and site levelling are already in place, an open site and no secondary transport allowance. It assigns the materials to the contractor's scope. Avoid pricing the short delivery-path example as an automatic budget reduction.

## Rehearse the handoff in Revit 2026

Start with the [beam exercise](../revit/Start.html#first) in a disposable project. Save the original comparison CSV, then deepen B-01 by 40 mm. Predict its revised underside and check the measured difference in section. Keep both revisions and record which file supplied the original dimensions.

Next build `Level04-Combined.revit.json` with editable walls and floors. Compare the plan with A-401, check one grid spacing and count the stair and shaft openings. For a services exercise, use a separate project with the MEP option and inspect the actual outside diameter and fittings needed at each change of direction. Re-run coordination after editing. Changes in Revit do not flow back into the teaching IFCs or the cost workbook.

Use the issued designs and your own native elements for a team entry. DirectShape references and separate MEP runs still require modelling and discipline review.

## A ten-session rehearsal

This is a suggested sequence for a learning project. A real programme depends on the issued files and disciplinary review.

| Session | Work to do | Evidence to keep before moving on |
| --- | --- | --- |
| 1 | Read the brief, gather the plan set and record every missing input. | A revision list, model owners, applicable rules, agreed coordinates and a list of unresolved questions. |
| 2 | Place floor levels, site, grid, one column, one beam and an adjacent slab. | A second person checks one X, one Y and one elevation against the drawings. Both model exports align. |
| 3 | Build the room programme, walls and openings. | Reconciled schedule, labelled floor plan and the required room counts. |
| 4 | Route two services through a difficult bay at the actual design sizes. | Original section, clash pair IDs and a written gap, headroom and bend basis. |
| 5 | Test alternatives, including an option that fails. | A signed-off comparison basis, the weakest margin and one sensitivity calculation. |
| 6 | Transfer the detail to a second bay, then check the complete building. | A clash register with statuses, component IDs, dates, nominated reviewers, evidence and unresolved items. |
| 7 | Extract civil and installation quantities separately. | Reconcile a slab, a pipe and a duct by hand. Check unit conversions and how openings and fittings are counted. |
| 8 | Price the same scope at a documented date. | Source and rate register, exclusions, fees and independent totals. Avoid combining partial sample prices with project costs. |
| 9 | Lay out the construction site and test a logistics choice. | Native site model, dimensioned plan and assumptions behind any comparison. |
| 10 | Record the current work, review the slides, export, anonymise and reopen files. | A clean-machine playback and navigation check and one final delivery register. |

## Example design review

We rejected the initial straight route because both services entered the centre beam. A common 390 mm drop removed the hard overlaps but left 2,340 mm beneath the duct. We chose outward shifts of 520 mm for the duct and 360 mm for the pipe. They keep the same offsets in both bays and provide a minimum gap of 110 mm. Against the cheapest shared detail, four extra 40 mm pipe legs cost HK$60.80 at the sample rate. The extra cost rises to HK$469.60 when each bay can use its own least-cost route. We also measured a 170 mm minimum to three neighbouring runs. An 800 mm equal shift would hit the cold water and sprinkler mains despite passing the original bay test. Before accepting the detail, we would verify the actual bends, insulation, supports and access against the issued structure.

A different recommendation can earn a strong review if the calculation, comparison and limitations are clear. The study supplies no assumption that one layout is universally best.

[Return to the project map](../README.md)
