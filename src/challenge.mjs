import { defaults, offsetLabel } from './core.mjs';
import { price, fmt } from './draw.mjs';

// A third bay for independent practice. The lab applies its 80 mm base
// requirement. The exercise asks the learner to meet a stricter client brief.
export const challenge = Object.freeze({
  ...defaults,
  depth: 900,
  spine: 700,
  cross: 430,
  ductW: 550,
  ductH: 350,
  gap: 60,
  reserve: 20,
  pipeD: 180,
  under: 30,
  target: 2450,
  spool: 40,
});
export const cap = 19660,
  requested = 100;
export function sameBrief(p) {
  return Object.keys(challenge).every((k) => k === 'shift' || k === 'drop' || p[k] === challenge[k]);
}
export function assess(p, s) {
  if (!sameBrief(p))
    return {
      success: false,
      reason: 'The exercise inputs changed. Reopen the challenge to check your route.',
    };
  const success = s.fit && s.gap >= requested && s.cost <= cap;
  const reason = !s.fit
    ? 'Open Checks and resolve the failing pairs first.'
    : s.gap < requested
      ? 'This passes the 80 mm base check. The brief needs ' +
        fmt(requested - s.gap, 2) +
        ' mm more clearance.'
      : s.cost > cap
        ? 'Clearances pass. Reduce the cost by at least ' + price(s.cost - cap, 2) + '.'
        : 'Both goals met. The remaining budget is ' +
          price(cap - s.cost, 2) +
          '. Compare the next smaller and larger pipe shifts to support your decision.';
  return { success, reason };
}
export function record(p, s, notes) {
  const decision = assess(p, s);
  const tight = s.ranges
    .filter((r) => r.d === s.gap)
    .map((r) => r.x + ' against ' + r.y)
    .join(', ');
  return (
    [
      'BayLab  /  Independent exercise',
      'Synthetic bay. All rates are illustrative. Review the geometry and design inputs before any real use.',
      '',
      'Goal    Pass the lab checks, reach a 100 mm minimum gap and keep the total at or below HK$19,660.',
      'Result  ' + (decision.success ? 'Meets the brief' : 'Revise') + '. ' + decision.reason,
      '',
      'Duct    ' + offsetLabel(s.spec[0]) + '     ' + fmt(s.area, 3) + ' m²',
      'Pipe    ' + offsetLabel(s.spec[1]) + '     ' + fmt(s.pipe, 3) + ' m',
      'Bends   ' + s.bends[0] + ' duct and ' + s.bends[1] + ' pipe turns',
      'Gap     ' + (s.gap < 0 ? 'Overlap' : fmt(s.gap, 2) + ' mm') + '     ' + tight,
      'Checks  ' +
        s.status +
        '    |    ' +
        s.required +
        ' mm base separation    |    ' +
        (Number.isFinite(s.straight) ? fmt(s.straight) + ' mm between bends' : 'no bends'),
      'Height  ' + fmt(s.headroom) + ' mm clear after the ' + p.under + ' mm zone below services',
      'Price   ' + price(s.cost, 2) + ' at sample rates',
      '',
      'My design decision',
      notes.trim() ||
        'Add your reason for the route, the controlling check and one item for the design team.',
      '',
      'Save the matching study JSON and IFC from Export to document the same revision.',
    ].join('\n') + '\n'
  );
}
