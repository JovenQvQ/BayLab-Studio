// BCF 2.1. Isolate the exact reviewed pair. Preserve IFC GUIDs and the
// orthographic camera in metres. User data never becomes a ZIP path.
const documentStart = '<?xml version="1.0" encoding="UTF-8"?>\n';
const xml = (v) =>
  String(v)
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
const name = (o) => String(o.tag || o.name || o.type).slice(0, 100);
const guid = (o) => /^[0-3][0-9a-zA-Z_$]{21}$/.test(o.guid);
function vec(label, v) {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite))
    throw Error('Invalid camera vector.');
  return (
    '<' +
    label +
    '>' +
    v.map((n, i) => '<' + 'XYZ'[i] + '>' + n.toFixed(10) + '</' + 'XYZ'[i] + '>').join('') +
    '</' +
    label +
    '>'
  );
}
export function issueFiles(pair, sources, view, note = '') {
  const { b, svc, depth } = pair;
  if (!guid(b) || !guid(svc) || b.guid === svc.guid)
    throw Error('Two distinct IFC GlobalIds are needed to save a BCF.');
  if (!Number.isFinite(view.scale) || view.scale <= 0) throw Error('Fit the model and try again.');
  const topic = crypto.randomUUID(),
    camera = crypto.randomUUID();
  const now = new Date().toISOString();
  const both = [b, svc];
  const models = [...new Set(both.map((o) => sources[o.source]))];
  if (models.some((n) => !n)) throw Error('Missing model file name.');
  const headers = models
    .map(
      (n) => '<File isExternal="true"><Filename>' + xml(n.split(/[\\/]/).at(-1)) + '</Filename></File>',
    )
    .join('');
  const components = both
    .map(
      (o) =>
        '<Component IfcGuid="' +
        o.guid +
        '"><AuthoringToolId>' +
        xml(name(o)) +
        '</AuthoringToolId></Component>',
    )
    .join('');
  const label = 'Check ' + name(svc) + ' against ' + name(b);
  const detail = [
    'Candidate from a shape-bound check. Confirm using the actual solids and the required separation.',
    'Common extent of the two bounds (X, Y, Z), in mm: ' +
      depth.map((n) => n.toFixed(1)).join(' / ') +
      '. This is not penetration depth.',
    note.trim().slice(0, 1000),
  ]
    .filter(Boolean)
    .join('\n');
  const markup =
    '<Markup><Header>' +
    headers +
    '</Header><Topic Guid="' +
    topic +
    '" TopicType="Issue" TopicStatus="Open">' +
    '<Title>' +
    xml(label) +
    '</Title><Labels>Coordination</Labels><CreationDate>' +
    now +
    '</CreationDate><CreationAuthor>BayLab</CreationAuthor>' +
    '<Stage>Design review</Stage><Description>' +
    xml(detail) +
    '</Description></Topic>' +
    '<Viewpoints Guid="' +
    camera +
    '"><Viewpoint>viewpoint.bcfv</Viewpoint><Snapshot>snapshot.png</Snapshot><Index>0</Index></Viewpoints></Markup>';
  const vis =
    '<VisualizationInfo Guid="' +
    camera +
    '"><Components><Selection>' +
    components +
    '</Selection>' +
    '<Visibility DefaultVisibility="false"><Exceptions>' +
    components +
    '</Exceptions></Visibility></Components>' +
    '<OrthogonalCamera>' +
    vec('CameraViewPoint', view.eye) +
    vec('CameraDirection', view.dir) +
    vec('CameraUpVector', view.up) +
    '<ViewToWorldScale>' +
    view.scale.toFixed(9) +
    '</ViewToWorldScale></OrthogonalCamera></VisualizationInfo>';
  const output = {};
  const put = (path, s) => (output[path] = new TextEncoder().encode(documentStart + s + '\n'));
  put('bcf.version', '<Version VersionId="2.1"><DetailedVersion>2.1</DetailedVersion></Version>');
  put(topic + '/markup.bcf', markup);
  put(topic + '/viewpoint.bcfv', vis);
  output[topic + '/snapshot.png'] = view.png;
  return output;
}
