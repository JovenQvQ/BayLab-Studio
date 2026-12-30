// The quantity comes from IfcElementQuantity, separate from the displayed
// world-aligned extent. Apply prices only to our explicit teaching data.
const units = { Area: 'm2', Volume: 'm3', Length: 'm', Count: 'no.' };
// Never remove duplicates arbitrarily. Revisions can share an ID but differ
// in both geometry and quantity. Reject the selection before billing or screening.
export function checkModelSet(models) {
  const seen = new Set();
  const repeated = new Set();
  for (const { items } of models) {
    for (const { guid } of items) {
      if (!guid) continue;
      if (seen.has(guid)) repeated.add(guid);
      seen.add(guid);
    }
  }
  if (repeated.size) {
    const count = repeated.size + ' repeated element ID' + (repeated.size === 1 ? '' : 's');
    const advice =
      models.length === 1
        ? 'Check the GlobalIds in the source model.'
        : 'Open one revision per element. Combine Civil and Services without floor or site extracts.';
    throw Error(count + '. ' + advice);
  }
  if (models.length > 1 && models.some((model) => model.meta))
    throw Error(
      'Corridor studies use local coordinates. Open each bay separately or use Level 04 to view both.',
    );
}
export const unitText = (key) => ({ m2: 'm²', m3: 'm³', m: 'm', 'no.': 'no.' })[key] ?? key;
export function costLines(item, rates) {
  const studies = item.data?.filter((s) => s.name === 'BayLab_Study');
  const takeoffs = item.data?.filter((s) => s.name === 'BayLab_Takeoff');
  if (studies?.length !== 1 || takeoffs?.length !== 1 || !item.tag) return [];
  const study = studies[0],
    takeoff = takeoffs[0];
  const p = Object.fromEntries(study.rows),
    id = p.RateID;
  if (
    Object.keys(p).length !== study.rows.length ||
    !Object.hasOwn(rates, id) ||
    p.Tag !== item.tag ||
    !['T', 'TRUE', '1', '.T.'].includes(String(p.PracticeModel).toUpperCase())
  )
    return [];
  const rows = takeoff.rows.filter(([kind]) => Object.hasOwn(units, kind));
  if (rows.length !== 1) return [];
  const [[kind, raw]] = rows;
  const quantity = Number(raw) / (kind === 'Length' ? 1000 : 1);
  if (raw === '' || !Number.isFinite(quantity) || quantity <= 0 || units[kind] !== rates[id][1])
    return [];
  function make(code, qty) {
    const [label, unit, rate] = rates[code];
    return {
      code,
      label,
      unit: unitText(unit),
      qty: +qty.toFixed(6),
      rate,
      cost: +(qty * rate).toFixed(6),
    };
  }
  const lines = [make(id, quantity)];
  if (Number(p.BendAllowance) === 1 && ['DU', 'FW'].includes(id))
    lines.push(make(id === 'DU' ? 'DB' : 'FB', 1));
  return lines;
}
export function summary(rows, rates) {
  const all = rows.flatMap((item) => costLines(item, rates).map((line) => ({ item, ...line })));
  const priced = new Set(all.map((r) => r.item)).size;
  const total = all.reduce((sum, l) => sum + l.cost, 0);
  return { all, priced, total: +total.toFixed(2) };
}
