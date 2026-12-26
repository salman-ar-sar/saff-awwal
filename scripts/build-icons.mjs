// Draws every icon in assets/ from the shapes below, which come from docs/design-review/mockup.html.
// Needs Google Chrome, used once as an offline drawing tool. Run: node scripts/build-icons.mjs
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const assets = join(dirname(fileURLToPath(import.meta.url)), '../assets');

// ---- Interface icons: black line drawings, tinted by the app ----
const LINE = {
  settings: '<path fill="#000" stroke="none" fill-rule="evenodd" d="M19.14 12.94c.04-.3.06-.61.06-.94s-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6a3.6 3.6 0 110-7.2 3.6 3.6 0 010 7.2z"/>',
  paste: '<rect x="5" y="4.8" width="14" height="16" rx="2.6"/><path d="M9 4.8a1.6 1.6 0 011.6-1.6h2.8A1.6 1.6 0 0115 4.8v1.4H9V4.8zM9 11.5h6M9 15.5h4"/>',
  warn: '<circle cx="12" cy="12" r="8.8"/><path d="M12 7.5v5.2M12 16.2v.1"/>',
  edit: '<path d="M4 20l1-4.2L16.2 4.6a1.6 1.6 0 012.3 0l.9.9a1.6 1.6 0 010 2.3L8.2 19 4 20z"/>',
  today: '<path d="M3.5 6.5h17"/><path d="M3.5 12h17M3.5 17.5h17" opacity=".5"/>',
  dates: '<rect x="3.8" y="5" width="16.4" height="15" rx="3"/><path d="M3.8 10h16.4M8.3 3v3.6M15.7 3v3.6"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="M15.5 15.5l5 5"/>',
  pin: '<path d="M12 21.2s-6.8-6-6.8-11.2a6.8 6.8 0 0113.6 0c0 5.2-6.8 11.2-6.8 11.2z"/><circle cx="12" cy="10" r="2.4"/>',
  locate: '<path d="M20.5 3.5L3.5 10.6l7.2 2.7 2.7 7.2 7.1-17z"/>',
  check: '<path d="M5 12.8l4.6 4.6L19.2 7"/>',
  backspace: '<path d="M8.6 5.5h10.6a1.8 1.8 0 011.8 1.8v9.4a1.8 1.8 0 01-1.8 1.8H8.6L2.8 12l5.8-6.5z"/><path d="M11.5 9.5l5 5M16.5 9.5l-5 5"/>',
  more: '<g fill="#000"><circle cx="5.5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="18.5" cy="12" r="1"/></g>',
  add: '<path d="M12 5v14M5 12h14"/>',
  camera: '<path d="M4.6 7.4h2.9l1.5-2.3h6l1.5 2.3h2.9a1.8 1.8 0 011.8 1.8v8.5a1.8 1.8 0 01-1.8 1.8H4.6a1.8 1.8 0 01-1.8-1.8V9.2a1.8 1.8 0 011.8-1.8z"/><circle cx="12" cy="13.2" r="3.4"/>',
  copy: '<rect x="8.6" y="8.6" width="11.8" height="11.8" rx="2.4"/><path d="M5.4 15.4a1.9 1.9 0 01-1.8-1.9V5.5a1.9 1.9 0 011.9-1.9h8a1.9 1.9 0 011.9 1.8"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  bin: '<path d="M4.5 6.8h15M9.3 6.5V4.7a1.1 1.1 0 011.1-1.1h3.2a1.1 1.1 0 011.1 1.1v1.8M6.4 7l.8 11.6a1.9 1.9 0 001.9 1.7h5.8a1.9 1.9 0 001.9-1.7L17.6 7"/>',
};
const line = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

// ---- The app's own icon: a line of light, the front row it falls on, and one row behind ----
const DEFS = `<defs>
  <linearGradient id="carpet" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4E1423"/><stop offset="1" stop-color="#7A2338"/></linearGradient>
  <linearGradient id="fall" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#FFD6C2" stop-opacity=".78"/><stop offset="1" stop-color="#FFD6C2" stop-opacity=".16"/></linearGradient>
</defs>`;
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${DEFS}${body}</svg>`;
const CARPET = '<rect width="1024" height="1024" fill="url(#carpet)"/>';
const ROWS = [0, 1, 2, 3, 4].map((i) =>
  `<rect x="${i * 207}" y="330" width="196" height="330" rx="14" fill="url(#fall)"/><rect x="${i * 207}" y="674" width="196" height="360" rx="14" fill="#FFE1D6" opacity=".1"/>`).join('');
const LIGHT = '<rect y="222" width="1024" height="120" fill="#FFF3EA"/>';
/**
 * Android's layers are 108 across, of which a launcher shows the middle 72 and may slide them about, so the row and the
 * light run past every edge. In one colour the light is solid and the places fade below it.
 */
const layer = (mono) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108"><defs>
  <linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${mono ?? '#FFD6C2'}" stop-opacity="${mono ? 0.6 : 0.78}"/><stop offset="1" stop-color="${mono ?? '#FFD6C2'}" stop-opacity=".18"/></linearGradient></defs>${
  [-2, -1, 0, 1, 2, 3, 4, 5, 6].map((i) =>
    `<rect x="${18.3 + i * 14.4}" y="42" width="13.7" height="23" rx="1" fill="url(#f)"/><rect x="${18.3 + i * 14.4}" y="66" width="13.7" height="44" rx="1" fill="${mono ?? '#FFE1D6'}" opacity="${mono ? 0.16 : 0.1}"/>`).join('')
}<rect y="34" width="108" height="8.6" fill="${mono ?? '#FFF3EA'}"/></svg>`;
/** The splash screen: the same row, complete in itself. Its paler places are already mixed
 * with the carpet's #4E1423, because Expo's Android copies of a see-through colour come out too dark. */
const SPLASH = svg(`<g fill="#FFF3EA"><rect x="252" y="350" width="520" height="66" rx="20"/>${
  [0, 1, 2, 3, 4].map((i) => `<rect x="${252 + i * 106}" y="434" width="96" height="176" rx="12" fill="#B89A9A"/><rect x="${252 + i * 106}" y="628" width="96" height="84" rx="12" fill="#784A53"/>`).join('')}</g>`);

const jobs = [
  ...Object.entries(LINE).flatMap(([name, body]) => [1, 2, 3].map((s) => ({ file: `icons/${name}${s === 1 ? '' : `@${s}x`}.png`, size: 24 * s, svg: line(body) }))),
  { file: 'icon.png', size: 1024, svg: svg(CARPET + ROWS + LIGHT), opaque: true },
  { file: 'android-icon-background.png', size: 1024, svg: svg(CARPET), opaque: true },
  { file: 'android-icon-foreground.png', size: 1024, svg: layer() },
  { file: 'android-icon-monochrome.png', size: 1024, svg: layer('#fff') },
  { file: 'splash-icon.png', size: 1024, svg: SPLASH },
  { file: 'favicon.png', size: 48, svg: svg(CARPET + ROWS + LIGHT), opaque: true },
];

const page = `<!doctype html><body><script>
const jobs=${JSON.stringify(jobs)};
Promise.all(jobs.map(async (j)=>{const i=new Image();i.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(j.svg.replace('<svg ','<svg width="'+j.size+'" height="'+j.size+'" '));await i.decode();
const c=document.createElement('canvas');c.width=c.height=j.size;c.getContext('2d',{alpha:!j.opaque}).drawImage(i,0,0,j.size,j.size);return c.toDataURL('image/png').split(',')[1]}))
.then((r)=>{document.body.textContent='<<'+r.join('|')+'>>'}).catch((e)=>{document.body.textContent='FAILED '+e});
</script></body>`;
const work = mkdtempSync(join(tmpdir(), 'saff-icons-'));
try {
  writeFileSync(join(work, 'page.html'), page);
  const dom = execFileSync(CHROME, [
    '--headless', '--disable-gpu', '--no-first-run', `--user-data-dir=${join(work, 'profile')}`, '--virtual-time-budget=20000', '--dump-dom', join(work, 'page.html'),
  ], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'], timeout: 60_000 }).toString();
  // Marked with characters base64 never uses. The page writes them escaped.
  const found = /&lt;&lt;([A-Za-z0-9+/=|]*)&gt;&gt;/.exec(dom.replace(/<script>[\s\S]*?<\/script>/, ''));
  if (!found) throw new Error(`Chrome drew nothing: ${dom.slice(-300)}`);
  const images = found[1].split('|').map((data) => Buffer.from(data, 'base64'));
  // Every PNG ends with an IEND chunk, so a picture that was cut short is caught here and nothing is written.
  if (images.length !== jobs.length || images.some((image) => image.subarray(-8, -4).toString() !== 'IEND')) throw new Error('Some pictures are missing or cut short');
  mkdirSync(join(assets, 'icons'), { recursive: true });
  images.forEach((image, i) => writeFileSync(join(assets, jobs[i].file), image));
  console.log(`${jobs.length} images written`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
