// Read only the simple BCF 2.1 orthographic, two-object issues this
// lab writes. Ignore snapshots, URLs, extension schemas and attachments.
import { unzipSync } from 'fflate';
const topicDir = /^([a-f\d-]{36})\/(markup\.bcf|viewpoint\.bcfv)$/i;
function parse(bytes) {
  const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw Error('Unsupported document declarations.');
  const root = new DOMParser().parseFromString(source, 'application/xml');
  if (root.querySelector('parsererror')) throw Error('Unreadable issue XML.');
  return root;
}
const read = (n, key) => n?.querySelector(key)?.textContent?.trim() || '';
function vector(doc, tag) {
  const value = ['X', 'Y', 'Z'].map((k) => parseFloat(read(doc, tag + ' > ' + k)));
  if (!value.every((v) => Number.isFinite(v) && Math.abs(v) < 1e9))
    throw Error('Invalid review camera.');
  return value;
}
export function readIssues(bytes) {
  if (bytes.byteLength > 8 * 1024 * 1024) throw Error('Choose a BayLab issue pack under 8 MB.');
  let total = 0,
    files;
  try {
    files = unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        if (name !== 'bcf.version' && !topicDir.test(name)) return false;
        total += originalSize;
        if (originalSize > 65536 || total > 1024 * 1024) throw Error('Issue limit.');
        return true;
      },
    });
  } catch {
    throw Error('Choose a valid BayLab .bcfzip containing small review records.');
  }
  if (
    !files['bcf.version'] ||
    parse(files['bcf.version']).documentElement.getAttribute('VersionId') !== '2.1'
  )
    throw Error('Choose a BayLab BCF 2.1 issue file.');
  const records = [];
  for (const [path, data] of Object.entries(files)) {
    if (!path.endsWith('/markup.bcf')) continue;
    const dir = path.split('/')[0],
      doc = parse(data);
    const t = doc.querySelector('Topic');
    const file = files[dir + '/viewpoint.bcfv'];
    if (!file || t?.getAttribute('Guid') !== dir || read(doc, 'Viewpoint') !== 'viewpoint.bcfv')
      continue;
    const view = parse(file);
    if (
      view.documentElement.getAttribute('Guid') !== doc.querySelector('Viewpoints')?.getAttribute('Guid')
    )
      continue;
    const guids = [...view.querySelectorAll('Selection > Component')].map((el) =>
      el.getAttribute('IfcGuid'),
    );
    const sources = [...doc.querySelectorAll('Header > File > Filename')].map((el) =>
      el.textContent.trim(),
    );
    if (
      guids.length !== 2 ||
      guids[0] === guids[1] ||
      !guids.every((g) => /^[0-3][0-9a-zA-Z_$]{21}$/.test(g)) ||
      !sources.length
    )
      continue;
    const camera = view.querySelector('OrthogonalCamera');
    const scale = Number(read(camera, 'ViewToWorldScale'));
    if (!Number.isFinite(scale) || scale <= 0 || scale > 1e7) continue;
    const eye = vector(camera, 'CameraViewPoint'),
      dirVector = vector(camera, 'CameraDirection'),
      up = vector(camera, 'CameraUpVector');
    if (Math.abs(Math.hypot(...dirVector) - 1) > 0.0001 || Math.abs(Math.hypot(...up) - 1) > 0.0001)
      continue;
    records.push({
      id: dir,
      guids,
      sources,
      title: read(t, 'Title').slice(0, 220),
      note: read(t, 'Description').slice(0, 2200),
      eye,
      dir: dirVector,
      up,
      scale,
    });
    if (records.length > 50) throw Error('Choose a smaller issue pack.');
  }
  if (!records.length) throw Error('No two-object BayLab viewpoints in this file.');
  return records;
}
