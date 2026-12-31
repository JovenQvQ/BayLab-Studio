import timeline from '../tools/film/timeline.json';
const names = [
  'The building',
  'Two bays',
  'First clashes',
  'Headroom',
  'Independent routes',
  'The east beam',
  'One shared detail',
  'A cost check',
  'Shaft openings',
  'Site logistics',
];
const $ = (id) => document.getElementById(id);
const film = $('film');
const hosted = ['http:', 'https:'].includes(location.protocol);
if (hosted) {
  const whole = document.createElement('a');
  whole.id = 'fullProject';
  whole.href = 'https://github.com/JovenQvQ/BayLab-Studio/archive/refs/heads/main.zip';
  whole.textContent = 'Complete project and source · ZIP ↓';
  $('bundles').prepend(whole);
  $('fileHelp').textContent =
    'The lab and its sample models run in your browser. Download individual files below to use them in other software.';
  for (const a of document.querySelectorAll('a[href]')) {
    const path = a.getAttribute('href').split('?')[0];
    if (path.endsWith('.md')) {
      a.href = 'https://github.com/JovenQvQ/BayLab-Studio/blob/main/' + path;
    } else if (/\.(ifc|dwg|dxf|csv|xlsx|bcfzip|srt|json|zip)$/i.test(path) && !/^https?:/i.test(path)) {
      a.download = '';
      const label = a.querySelector('.filetype');
      if (label) label.textContent = label.textContent.replace('↗', '↓');
    }
  }
}
let start = 0,
  show = false;
const clock = (n) => Math.floor(n / 60) + ':' + ('0' + Math.floor(n % 60)).slice(-2);
const starts = timeline.map((row) => {
  const time = start;
  start += row[0];
  return time;
});
const toChapter = (i) => {
  film.currentTime = starts[i];
  film.play().catch(() => {
    $('now').textContent = 'Use the video controls to play.';
  });
  if (film.getBoundingClientRect().top < 0) film.scrollIntoView({ block: 'center' });
};
const buttons = [];
const cc = film.addTextTrack('subtitles', '繁體中文', 'zh-Hant');
cc.mode = 'hidden';
timeline.forEach(([d, segments, cues], i) => {
  const time = clock(starts[i]);
  const h = '<span class="timestamp">' + time + '</span> ' + names[i];
  const button = document.createElement('button');
  button.innerHTML = h;
  button.onclick = () => toChapter(i);
  $('chapters').append(button);
  buttons.push(button);
  const row = document.createElement('div');
  row.className = 'scriptRow';
  const seek = document.createElement('button');
  seek.innerHTML = h;
  seek.onclick = () => toChapter(i);
  const en = document.createElement('p'),
    zh = document.createElement('p');
  zh.lang = 'zh-Hant';
  en.textContent = cues.map((c) => c[2].replaceAll('\n', ' ')).join(' ');
  zh.textContent = cues.map((c) => c[3]).join('');
  row.append(seek, en, zh);
  $('script').append(row);
  if (typeof VTTCue !== 'undefined')
    for (const [b, e, eng, chn] of cues) {
      const cue = new VTTCue(starts[i] + b, starts[i] + e, chn);
      cue.snapToLines = false;
      cue.line = 4;
      cue.size = 96;
      cc.addCue(cue);
    }
});
$('play').onclick = () =>
  film.play().catch(() => {
    $('now').textContent = hosted ? 'Try the film link under Files or read the transcript.' : 'Open the MP4 in the learning folder.';
  });
$('cc').onclick = () => {
  show = cc.mode !== 'showing';
  cc.mode = show ? 'showing' : 'hidden';
};
function mirror() {
  const active = cc.mode === 'showing';
  $('cc').setAttribute('aria-pressed', String(active));
  $('cc').textContent = active ? '隱藏繁體字幕' : '顯示繁體字幕';
}
film.textTracks.addEventListener('change', mirror);
film.onplay = () => {
  $('play').hidden = true;
};
film.onended = () => {
  $('play').hidden = false;
  $('now').textContent = '2:52  /  Try lesson 1';
};
film.ontimeupdate = () => {
  const pos = film.currentTime;
  let i = 0;
  while (starts[i + 1] <= pos) i++;
  if (!film.ended && pos > 0) $('now').textContent = clock(pos) + '  /  ' + names[i];
  buttons.forEach((el, n) => el.setAttribute('aria-current', String(n === i)));
};

// When the browser shares offline storage, continue at the first unfinished
// exercise. Always leave every lesson directly accessible from the path.
import { lessonProgress, key, flags } from './progress.mjs';
const tracker = lessonProgress();
function updatePath() {
  const done = tracker.read();
  const count = done.filter(Boolean).length;
  const next = done.findIndex((v) => !v) + 1;
  const start = $('begin');
  start.href = 'BayLab.html#' + (next ? 'lesson-' + next : 'challenge');
  $('beginText').textContent = !count
    ? 'Start lesson 1'
    : next
      ? 'Continue lesson ' + next
      : 'Try the challenge';
  $('pathScore').hidden = !count;
  $('pathScore').textContent = count + ' / 8 exercises complete';
  for (const a of document.querySelectorAll('.path a[href^="BayLab.html#lesson-"]')) {
    const checked = done[Number(a.hash.at(-1)) - 1];
    a.classList.toggle('completed', checked);
    if (checked) a.setAttribute('aria-label', a.textContent + ' completed');
    else a.removeAttribute('aria-label');
  }
}
window.addEventListener('storage', (ev) => {
  if (ev.key === null || ev.key === key || flags.includes(ev.key)) updatePath();
});
window.addEventListener('focus', updatePath);
window.addEventListener('pageshow', updatePath);
updatePath();
