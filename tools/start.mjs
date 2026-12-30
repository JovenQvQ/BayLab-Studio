const path = [
  [
    'Watch and predict',
    3,
    'Pause at 0:40. Predict the headroom after both services drop 390 mm. Save your estimate for the second exercise.',
    [
      ['See the original section', 'BayLab.html#start'],
      ['Read M-401', 'learning/BayLab-drawings.pdf#page=2'],
    ],
  ],
  [
    'Read the geometry',
    11,
    'Find the underside of the beam. Check the required clearance and the straight length between turns. Try moving one service at a time.',
    [
      ['1 · Section', 1],
      ['2 · Drop', 2],
      ['3 · Pipe', 3],
    ],
  ],
  [
    'Choose a route',
    13,
    'Calculate the west cost. Test a 20 mm allowance below the services and carry the original solution to the deeper east beam.',
    [
      ['4 · Price', 4],
      ['5 · Trade-off', 5],
      ['6 · Transfer', 6],
    ],
  ],
  [
    'Explain the evidence',
    10,
    'Compare two shared details. Look beyond the beams and see which wall conflicts a narrower check would miss.',
    [
      ['7 · Premium', 7],
      ['8 · Openings', 8],
      ['Review issues', 'BayLab.html#issues'],
      ['Both bays', 'BayLab.html#search'],
    ],
  ],
  [
    'Trace a cost',
    10,
    'Find duct 04-W-SD-04-03. Match the surface amount to Audit G23. In a copy, change Rates F10 to 480 and check Decision C17.',
    [
      ['Inspect the duct', 'BayLab.html#takeoff'],
      ['Open the workbook', 'learning/BayLab-cost-study.xlsx'],
    ],
  ],
  [
    'Check the building',
    8,
    'Compare the 800 mm trial with the shared detail. Find the three fixed service tags on Level 04. Check the openings on M-402 and the delivery paths on C-101.',
    [
      ['Nearby services', 'BayLab.html#nearby'],
      ['Building', 'BayLab.html#building'],
      ['Shaft detail', 'learning/BayLab-drawings.pdf#page=3'],
      ['Site', 'BayLab.html#site'],
    ],
  ],
  [
    'Work independently',
    15,
    'Try the new bay below. Save the route, the checks and your reason for the decision. Check the answer only after you have a proposal.',
    [['New bay', 'BayLab.html#challenge']],
  ],
  [
    'Give a short review',
    5,
    'Explain one failure, one cost difference and one remaining uncertainty. Then open a blocked crossing and explain why there is no passing route.',
    [
      ['Blocked bay', 'BayLab.html#blocked'],
      ['Check your notes', 'learning/BayLab-learning-guide.pdf#page=10'],
    ],
  ],
];
const files = [
  [
    'Guide and drawing set',
    [
      ['Study guide and answer key', 'learning/BayLab-learning-guide.pdf', 'PDF'],
      ['Four A1 sheets · print at 100%', 'learning/BayLab-drawings.pdf', 'PDF'],
      ['A-401 · Level 04 plan', 'drawings/A401-Level04.dwg', 'DWG'],
      ['A-401 · exchange copy', 'drawings/A401-Level04.dxf', 'DXF'],
      ['Room schedule · all levels', 'quantities/Faculty-rooms.csv', 'CSV'],
      ['Door schedule', 'quantities/Faculty-doors.csv', 'CSV'],
      ['Window schedule', 'quantities/Faculty-windows.csv', 'CSV'],
    ],
    'Use Layout1 for the 1:100 drawing. Open the PDF if your CAD software handles text or print settings differently.',
  ],
  [
    'Model files',
    [
      ['Civil · architecture and structure', 'models/Faculty-Civil.ifc', 'IFC4'],
      ['Building services', 'models/Faculty-Services.ifc', 'IFC4'],
      ['Level 04 · both disciplines', 'models/Level04-Combined.ifc', 'IFC4'],
      ['Construction logistics', 'models/Site-Logistics.ifc', 'IFC4'],
      ['Shaft walls · before', 'BayLab.html#core-before', 'VIEW'],
      ['Shaft walls · after', 'BayLab.html#core-after', 'VIEW'],
      ['Full model · both disciplines', 'BayLab.html#building', 'VIEW'],
      ['West · two beam issues', 'issues/West-review.bcfzip', 'BCFZIP'],
      ['East · two beam issues', 'issues/East-review.bcfzip', 'BCFZIP'],
      ['Core · four shaft issues', 'issues/Core-review.bcfzip', 'BCFZIP'],
    ],
    'Combine only the civil and services files. The floor, shaft and site views reuse parts of the building. The separate bay examples use a local origin.',
  ],
  [
    'Quantities and checks',
    [
      ['Worked cost study · six sheets', 'learning/BayLab-cost-study.xlsx', 'XLSX'],
      ['Civil quantity lines', 'quantities/Faculty-civil.csv', 'CSV'],
      ['Services quantity lines', 'quantities/Faculty-services.csv', 'CSV'],
      ['West · all passing alternatives', 'quantities/West-feasible.csv', 'CSV'],
      ['East · all passing alternatives', 'quantities/East-feasible.csv', 'CSV'],
      ['Wall opening register', 'quantities/Opening-register.csv', 'CSV'],
      ['Eight review issues · check revisions', 'BayLab.html#issues', 'BCF 2.1'],
      ['Original and revised object IDs', 'issues/Review-log.csv', 'CSV'],
      ['IFC solid check results', 'quantities/model-audit.json', 'JSON'],
    ],
    'The sample rates serve the exercise. Workbook overrides affect the fixed layouts in your copy. Re-run Design search for a new geometry choice.',
  ],
  [
    'Playback and project notes',
    [
      ['Narrated walkthrough · 2 min 52 sec', 'learning/BayLab-walkthrough.mp4', 'MP4'],
      ['English captions', 'learning/BayLab-walkthrough.en.srt', 'SRT'],
      ['繁體中文字幕', 'learning/BayLab-walkthrough.zh-Hant.srt', 'SRT'],
      ['Baseline study · open in the lab', 'studies/West-before.json', 'JSON'],
      ['Shared detail · open in the lab', 'studies/East-shared.json', 'JSON'],
      ['New bay · reopen the challenge', 'studies/Practice-challenge.json', 'JSON'],
      ['Project map', 'README.md', 'MD'],
      ['Ten-session rehearsal plan', 'learning/Transfer.md', 'MD'],
      ['Source and rebuild instructions', 'learning/Rebuild.md', 'MD'],
      ['Validation and limits', 'learning/Checks.md', 'MD'],
    ],
    'The film has English captions and AI-generated English narration. Use the Chinese subtitle switch above or the bilingual transcript under the chapters.',
  ],
];
const link = (value) => (typeof value === 'number' ? 'BayLab.html#lesson-' + value : value);
const anchor = (s, u) => '<a href="' + link(u) + '" target="_blank" rel="noopener">' + s + '</a>';
export function makeStart(template, logo) {
  if (path.reduce((n, r) => n + r[1], 0) !== 75) throw Error('Study time does not add up.');
  const steps = path
    .map(
      ([name, min, desc, links], i) =>
        '<li><div class="num"><span class="count">0' +
        (i + 1) +
        '</span><div><h3>' +
        name +
        '</h3><span class="min">' +
        min +
        ' min</span></div></div><p>' +
        desc +
        '</p><div class="links">' +
        links.map(([s, u]) => anchor(s, u)).join('') +
        '</div></li>',
    )
    .join('\n');
  const groups = files
    .map(
      ([name, items, note]) =>
        '<section><h3>' +
        name +
        '</h3>' +
        items
          .map(([s, u, f]) =>
            anchor('<span>' + s + '</span><span class="filetype">' + f + ' ↗</span>', u),
          )
          .join('') +
        '<p>' +
        note +
        '</p></section>',
    )
    .join('\n');
  return template
    .replace('<!--PATH-->', () => steps)
    .replace('<!--FILES-->', () => groups)
    .replace('<!--LOGO-->', () => logo);
}
