/**
 * Visual verification harness.  `npm run snap`
 *
 * Starts the Vite dev server, drives the app through `window.__face`, and writes
 * screenshots to /snapshots/<viewport>/, a contact sheet per viewport, and
 * /snapshots/console.log with every browser console error / warning.
 *
 * Options:
 *   --quick          desktop only: neutral + the three views
 *   --only=a,b       only shots whose name contains one of these strings
 *   --viewport=name  desktop | pixel8
 *   --q=N            mesh segments override
 *   --bench          skip the screenshots; only the share-link check and CPU timings
 *
 * Exits non-zero if the page logged any error.
 */
import { readFileSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'snapshots');
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900, mobile: false },
  { name: 'pixel8', width: 412, height: 915, mobile: true },
];

const EMOTIONS = ['happiness', 'sadness', 'anger', 'fear', 'surprise', 'disgust', 'contempt'];

/** Nuanced state ids, read from the data file so new recipes are photographed automatically. */
const NUANCED = [...readFileSync(path.join(root, 'src/expression/emotions.nuanced.ts'), 'utf8').matchAll(/\{ id: '([^']+)'/g)]
  .map((m) => m[1])
  .filter((id) => id !== 'none');

/** Reference sheets that are only shot on desktop, to keep the phone run short. */
const DESKTOP_ONLY = new Set(['au', 'nuanced', 'nuanced250', 'emotionx', 'creature']);
const GROUPS = ['au', 'combo', 'emotionx', 'nuanced', 'nuanced250', 'creature', 'creaturex', 'render'];

/** Each shot: a name and the calls to make on window.__face (run after a reset). */
const SHOTS = [
  { name: 'neutral', steps: [['setView', 'front']] },
  ...EMOTIONS.flatMap((emotion) => [
    { name: `emotion-${emotion}-100`, steps: [['setView', 'front'], ['setEmotion', emotion, 1, 1]] },
    { name: `emotion-${emotion}-250`, steps: [['setView', 'front'], ['setEmotion', emotion, 1, 2.5]] },
  ]),
  { name: 'view-front', steps: [['setView', 'front']] },
  { name: 'view-threequarter', steps: [['setView', 'threeQuarter']] },
  { name: 'view-profile', steps: [['setView', 'profile']] },
  { name: 'random-human', steps: [['setView', 'threeQuarter'], ['randomize', 'human', 'snap-human-1']] },
  { name: 'random-humanoid', steps: [['setView', 'threeQuarter'], ['randomize', 'humanoid', 'snap-humanoid-1']] },
  // Identity stress tests: every slider at its limits, plus a few deliberate caricatures.
  { name: 'identity-all-max', steps: [['setView', 'threeQuarter'], ['setParams', { '*': 1 }]] },
  { name: 'identity-all-min', steps: [['setView', 'threeQuarter'], ['setParams', { '*': -1 }]] },
  { name: 'identity-all-half', steps: [['setView', 'front'], ['setParams', { '*': 0.5 }]] },
  ...['threeQuarter', 'profile'].map((view) => ({
    name: `identity-hooknose-${view.toLowerCase()}`,
    steps: [
      ['setView', view],
      ['setParams', { noseSize: 1, noseHook: 1, noseLength: 0.6, eyeSize: -0.6, eyeSpacing: -0.7, chinJut: 1, chinSize: 0.8, earSize: 0.8, earAngle: 1, foreheadSlope: 0.8 }],
    ],
  })),
  ...['front', 'profile'].map((view) => ({
    name: `identity-fat-old-${view}`,
    steps: [
      ['setView', view],
      ['setParams', { fat: 1, skinAge: 1, cheekFullness: 0.6, lipLower: 0.8, eyeSize: -0.3, skinBlush: 1, mouthWidth: 0.6 }],
    ],
  })),
  {
    name: 'identity-thin-muscle',
    steps: [['setView', 'threeQuarter'], ['setParams', { fat: -1, muscle: 1, cheekbones: 0.8, jawWidth: 0.6, skinTone: 0.75, browThickness: 0.8 }]],
  },
  {
    name: 'identity-elfin',
    steps: [
      ['setView', 'threeQuarter'],
      ['setParams', { earPointiness: 1, earSize: 0.5, eyeSize: 0.8, eyeTilt: 1, jawWidth: -0.8, chinSize: -0.4, noseSize: -0.6, headScale: 0.5, neckThickness: -0.6, skinHue: 70, skinTone: 0.1 }],
    ],
  },
  { name: 'identity-bighead-wide-mouth', steps: [['setView', 'front'], ['setParams', { headScale: 1, mouthWidth: 1, lipUpper: 1, lipLower: 1, eyeBulge: 1, eyeSize: 0.6, noseSize: -1 }]] },
  // Base emotions from other angles at 250%, where geometry is most likely to break.
  ...EMOTIONS.flatMap((emotion) =>
    ['threeQuarter', 'profile'].map((view) => ({
      name: `emotionx-${emotion}-250-${view.toLowerCase()}`,
      group: 'emotionx',
      steps: [['setEmotion', emotion, 1, 2.5], ['setView', view]],
    })),
  ),
  // Every nuanced state at 100%, and at 250%.
  ...NUANCED.flatMap((id) => [
    { name: `nuanced-${id}-100`, group: 'nuanced', steps: [['setEmotion', 'neutral', 1, 1, id, 1], ['focus', 'face']] },
    { name: `nuanced-${id}-250`, group: 'nuanced250', steps: [['setEmotion', 'neutral', 1, 2.5, id, 1], ['focus', 'face']] },
  ]),
  // Blends, intensity, and manual offsets on top of a preset.
  { name: 'blend-anger-smug-half', group: 'combo', steps: [['setEmotion', 'anger', 1, 1, 'smug', 0.5], ['focus', 'face']] },
  { name: 'blend-happiness-intensity-40', group: 'combo', steps: [['setEmotion', 'happiness', 0.4, 1], ['focus', 'face']] },
  { name: 'blend-happiness-intensity-150', group: 'combo', steps: [['setEmotion', 'happiness', 1.5, 1], ['focus', 'face']] },
  { name: 'blend-happiness-minus-left-smile', group: 'combo', steps: [['setEmotion', 'happiness', 1, 1], ['setParams', { AU12L: -1, AU6L: -0.8, AU4R: 0.8 }], ['focus', 'face']] },
  { name: 'blend-goblin-maniacal-250', group: 'combo', steps: [['setEmotion', 'neutral', 1, 2.5, 'maniacal-glee', 1], ['setParams', { noseSize: 0.8, noseHook: 0.7, earPointiness: 1, earSize: 0.6, skinHue: 80, jawWidth: -0.5, teethCrooked: 1, eyeSize: 0.4 }], ['setView', 'threeQuarter']] },
  { name: 'blend-fat-old-nauseated', group: 'combo', steps: [['setEmotion', 'neutral', 1, 1.6, 'nauseated', 1], ['setParams', { fat: 0.9, skinAge: 1, mouthWidth: 0.4 }], ['setView', 'front']] },
  // Every humanoid archetype, three seeds each, plus humans; then creatures with expressions.
  ...['human', 'goblin', 'ogre', 'elfin', 'grey', 'lizard', 'orc', 'cyclops', 'fiend', 'chaos'].flatMap((kind) =>
    ['a1', 'b2', 'c3'].map((seed) => ({
      name: `creature-${kind}-${seed}`,
      group: 'creature',
      steps: [['randomize', kind, `${kind}-${seed}`], ['setView', 'threeQuarter']],
    })),
  ),
  ...['goblin', 'ogre', 'grey', 'lizard', 'orc', 'cyclops', 'fiend', 'chaos'].map((kind, i) => ({
    name: `creaturex-${kind}-expression`,
    group: 'creaturex',
    steps: [['randomize', kind, `${kind}-x${i}`], ['randomExpression', `expr-${i}`], ['setView', i % 2 ? 'front' : 'threeQuarter']],
  })),
  { name: 'creaturex-orc-tusks-open-profile', group: 'creaturex', steps: [['randomize', 'orc', 'orc-a1'], ['setParams', { jawOpen: 1, tusks: 1 }], ['setView', 'profile']] },
  { name: 'creaturex-orc-tusks-closeup', group: 'creaturex', steps: [['randomize', 'orc', 'orc-b2'], ['setParams', { tusks: 1 }], ['focus', 'mouth', 0.5, 0]] },
  { name: 'creaturex-lizard-closeup', group: 'creaturex', steps: [['randomize', 'lizard', 'lizard-a1'], ['focus', 'eyes', 0.3, 0]] },
  { name: 'creaturex-fiend-horns-profile', group: 'creaturex', steps: [['randomize', 'fiend', 'fiend-a1'], ['setParams', { horns: 1, hornCurl: 1 }], ['setView', 'profile']] },
  { name: 'creaturex-crest-top', group: 'creaturex', steps: [['setParams', { crest: 1, scales: 1, skinHue: 100 }], ['setView', 'profile']] },
  { name: 'creaturex-horns-straight-front', group: 'creaturex', steps: [['setParams', { horns: 0.7, hornCurl: 0, headScale: 0.6 }], ['setView', 'front']] },
  { name: 'ui-randomizer-locks-open', steps: [['randomize', 'human', 'ui-1'], ['setView', 'front']], click: ['Locks'] },
  // Lighting presets, skin and eye rendering, quality levels.
  { name: 'render-horror-snarl', group: 'render', steps: [['setEmotion', 'neutral', 1, 2, 'snarling-rage', 1], ['setRender', { lighting: 'horror' }], ['setView', 'front']] },
  { name: 'render-horror-goblin-glee', group: 'render', steps: [['randomize', 'goblin', 'goblin-a1'], ['setEmotion', 'neutral', 1, 2, 'maniacal-glee', 1], ['setRender', { lighting: 'horror' }], ['setView', 'threeQuarter']] },
  { name: 'render-rim-fear-threequarter', group: 'render', steps: [['setEmotion', 'fear', 1, 1.5], ['setRender', { lighting: 'rim' }], ['setView', 'threeQuarter']] },
  { name: 'render-rim-fiend-profile', group: 'render', steps: [['randomize', 'fiend', 'fiend-b2'], ['setRender', { lighting: 'rim' }], ['setView', 'profile']] },
  { name: 'render-daylight-human', group: 'render', steps: [['randomize', 'human', 'human-b2'], ['setEmotion', 'happiness', 1, 1], ['setRender', { lighting: 'daylight' }], ['setView', 'threeQuarter']] },
  { name: 'render-studio-human', group: 'render', steps: [['randomize', 'human', 'human-b2'], ['setEmotion', 'happiness', 1, 1], ['setView', 'threeQuarter']] },
  { name: 'render-eyes-wet-closeup', group: 'render', steps: [['setParams', { gazeX: 0.5, gazeY: 0.2, AU5L: 0.6, AU5R: 0.6 }], ['focus', 'eyes', 0.3, 0.05]] },
  { name: 'render-subsurface-0', group: 'render', steps: [['setRender', { subsurface: 0 }], ['setView', 'threeQuarter']] },
  { name: 'render-subsurface-1', group: 'render', steps: [['setRender', { subsurface: 1 }], ['setView', 'threeQuarter']] },
  { name: 'render-quality-low-grin', group: 'render', steps: [['setEmotion', 'happiness', 1, 2.5], ['setRender', { quality: 'low' }], ['focus', 'face']] },
  { name: 'render-quality-ultra-grin', group: 'render', steps: [['setEmotion', 'happiness', 1, 2.5], ['setRender', { quality: 'ultra' }], ['focus', 'face']] },
  { name: 'render-no-shadows', group: 'render', steps: [['setRender', { shadows: false, quality: 'high' }], ['setView', 'front']] },
  // Clean view, sheet positions and the render folder: shot on both viewports.
  { name: 'ui-hidden', steps: [['setEmotion', 'surprise', 1, 1.5], ['hideUi', true], ['setView', 'front']] },
  { name: 'ui-sheet-peek', steps: [['setEmotion', 'happiness', 1, 1], ['sheet', 'peek'], ['setView', 'front']], settleMs: 400 },
  { name: 'ui-sheet-tall', steps: [['setEmotion', 'happiness', 1, 1], ['sheet', 'tall'], ['setView', 'front']], settleMs: 400 },
  { name: 'ui-render-folder-open', steps: [['setRender', { lighting: 'horror' }], ['setView', 'front']], click: ['Expression', 'Randomizer', 'Lighting & Render'] },
  { name: 'ui-presets-folder-open', steps: [['randomize', 'human', 'ui-2'], ['savePreset', 'Uncle Mort'], ['savePreset', 'Aunt Gristle'], ['setView', 'front']], click: ['Expression', 'Randomizer', 'Presets & Export'], cleanup: ['Uncle Mort', 'Aunt Gristle'] },
  // Alive mode, advanced deterministically: a few seconds in, and at the next closed blink.
  { name: 'alive-7s-on-happiness', group: 'combo', steps: [['setEmotion', 'happiness', 0.6, 1], ['alive', 7], ['focus', 'face']] },
  { name: 'alive-mid-blink', group: 'combo', steps: [['alive', 1, true], ['focus', 'face']] },
  // Emotion panel open on both viewports.
  { name: 'ui-emotion-panel', steps: [['setEmotion', 'surprise', 1, 1, 'awe', 0.5], ['setView', 'front']] },
  // Action Units: each one alone at 100% and at 250%, both sides, as a close-up of the face.
  ...[1, 2, 4, 5, 6, 7, 9, 10, 12, 14, 15, 16, 17, 18, 20, 22, 23, 24, 25, 26, 27, 28].flatMap((au) =>
    [1, 2.5].map((ex) => ({
      name: `au-${String(au).padStart(2, '0')}-${ex === 1 ? '100' : '250'}`,
      group: 'au',
      // Sided and unsided ids are both sent; 'lenient' = only the ones that exist apply.
      steps: [['setParams', { [`AU${au}`]: 1, [`AU${au}L`]: 1, [`AU${au}R`]: 1, exaggeration: ex }, 'lenient'], ['focus', 'face']],
    })),
  ),
  // Asymmetry and combinations, including the reference grin.
  { name: 'combo-one-brow-sneer', group: 'combo', steps: [['setParams', { AU2L: 1, AU4R: 0.8, AU10R: 1, AU9R: 0.6, AU14L: 0.7 }], ['focus', 'face']] },
  { name: 'combo-grin-100', group: 'combo', steps: [['setParams', { AU6L: 1, AU6R: 1, AU12L: 1, AU12R: 1, AU25: 1, AU10L: 0.4, AU10R: 0.4, AU5L: 0.8, AU5R: 0.8, AU1L: 0.5, AU1R: 0.5, AU2L: 0.6, AU2R: 0.6 }], ['focus', 'face']] },
  { name: 'combo-grin-250', group: 'combo', steps: [['setParams', { AU6L: 1, AU6R: 1, AU12L: 1, AU12R: 1, AU25: 1, AU10L: 0.4, AU10R: 0.4, AU5L: 0.8, AU5R: 0.8, AU1L: 0.5, AU1R: 0.5, AU2L: 0.6, AU2R: 0.6, exaggeration: 2.5 }], ['focus', 'face']] },
  { name: 'combo-grin-250-threequarter', group: 'combo', steps: [['setParams', { AU6L: 1, AU6R: 1, AU12L: 1, AU12R: 1, AU25: 1, AU10L: 0.4, AU10R: 0.4, AU5L: 0.8, AU5R: 0.8, exaggeration: 2.5 }], ['setView', 'threeQuarter']] },
  { name: 'combo-scream-250-front', group: 'combo', steps: [['setParams', { AU27: 1, AU5L: 1, AU5R: 1, AU1L: 1, AU1R: 1, AU2L: 1, AU2R: 1, AU20L: 0.7, AU20R: 0.7, exaggeration: 2.5 }], ['setView', 'front']] },
  { name: 'combo-scream-250-profile', group: 'combo', steps: [['setParams', { AU27: 1, AU5L: 1, AU5R: 1, AU1L: 1, AU1R: 1, AU20L: 0.7, AU20R: 0.7, exaggeration: 2.5 }], ['setView', 'profile']] },
  { name: 'combo-scream-350-below', group: 'combo', steps: [['setParams', { AU27: 1, jawOpen: 1, AU5L: 1, AU5R: 1, exaggeration: 3.5 }], ['setView', 'below']] },
  { name: 'combo-snarl-250', group: 'combo', steps: [['setParams', { AU4L: 1, AU4R: 1, AU7L: 1, AU7R: 1, AU9L: 1, AU9R: 1, AU10L: 1, AU10R: 1, AU25: 1, AU26: 0.6, AU16: 0.8, exaggeration: 2.5 }], ['focus', 'face']] },
  { name: 'combo-old-angry-wrinkles', group: 'combo', steps: [['setParams', { skinAge: 1, AU4L: 1, AU4R: 1, AU1L: 0.6, AU1R: 0.6, AU6L: 1, AU6R: 1, AU17: 1, AU15L: 1, AU15R: 1 }], ['focus', 'face']] },
  { name: 'combo-age-only', group: 'combo', steps: [['setParams', { skinAge: 1, muscle: 0.6 }], ['focus', 'face']] },
  { name: 'combo-squint-wink', group: 'combo', steps: [['setParams', { squintL: 1, blinkR: 1, AU12R: 0.8, AU6R: 1 }], ['focus', 'face']] },
  // Rig: jaw, tongue, gaze, lids. Open mouths are checked from several angles.
  ...['front', 'threeQuarter', 'profile', 'below'].map((view) => ({
    name: `rig-jaw-open-${view.toLowerCase()}`,
    steps: [['setView', view], ['setParams', { jawOpen: 1 }]],
  })),
  { name: 'rig-jaw-half-front', steps: [['setView', 'front'], ['setParams', { jawOpen: 0.4 }]] },
  { name: 'rig-jaw-shift-thrust', steps: [['setView', 'front'], ['setParams', { jawOpen: 0.6, jawShift: 1, jawThrust: 1 }]] },
  { name: 'rig-tongue-out-threequarter', steps: [['setView', 'threeQuarter'], ['setParams', { tongueOut: 1 }]] },
  { name: 'rig-tongue-out-wide-profile', steps: [['setView', 'profile'], ['setParams', { tongueOut: 1, jawOpen: 1 }]] },
  { name: 'rig-blink-closed', steps: [['setView', 'front'], ['setParams', { blinkL: 1, blinkR: 1 }]] },
  { name: 'rig-wink-gaze-left', steps: [['setView', 'front'], ['setParams', { blinkR: 1, gazeX: 1, gazeY: 0.5 }]] },
  { name: 'rig-gaze-down-right-heavy', steps: [['setView', 'threeQuarter'], ['setParams', { gazeX: -1, gazeY: -1, lidHeaviness: 1 }]] },
  { name: 'rig-eyes-closeup', steps: [['setParams', { gazeX: 0.4 }], ['focus', 'eyes', 0.25, 0.05]] },
  { name: 'rig-eyes-closeup-halfblink', steps: [['setParams', { blinkL: 0.5, blinkR: 0.5, eyeTilt: 0.8 }], ['focus', 'eyes']] },
  { name: 'rig-mouth-closeup-open', steps: [['setParams', { jawOpen: 0.9 }], ['focus', 'mouth', 0.3, -0.15]] },
  { name: 'rig-mouth-closeup-below', steps: [['setParams', { jawOpen: 1 }], ['focus', 'mouth', 0, -0.7]] },
  { name: 'rig-mouth-closeup-closed', steps: [['focus', 'mouth', 0.5, 0]] },
  { name: 'rig-cyclops-open', steps: [['setView', 'threeQuarter'], ['setParams', { cyclops: 1, jawOpen: 0.7, teethCrooked: 1, teethSize: 0.8 }]] },
  { name: 'rig-hooknose-open-profile', steps: [['setView', 'profile'], ['setParams', { noseSize: 1, noseHook: 1, chinJut: 1, jawOpen: 1, teethCrooked: 0.7, teethStain: 1 }]] },
  { name: 'rig-fat-old-open', steps: [['setView', 'threeQuarter'], ['setParams', { fat: 1, skinAge: 1, mouthWidth: 0.6, jawOpen: 0.8, tongueOut: 0.5 }]] },
  { name: 'rig-bighead-wide-mouth-open', steps: [['setView', 'front'], ['setParams', { headScale: 1, mouthWidth: 1, lipUpper: 1, lipLower: 1, eyeBulge: 1, eyeSize: 0.6, jawOpen: 1, teethSize: 1 }]] },
  { name: 'rig-all-max-open', steps: [['setView', 'front'], ['setParams', { '*': 0.6, cyclops: 0, jawOpen: 1 }]] },
  // UI check: a folder opened, to see slider layout and that the face stays visible.
  { name: 'ui-nose-folder-open', steps: [['setView', 'front'], ['setParams', { noseSize: 0.6 }]], click: ['Identity', 'Nose'] },
  { name: 'ui-au-lips-folder-open', steps: [['setView', 'front'], ['setParams', { AU12L: 0.8, AU12R: 0.3 }]], click: ['AU: Lips & Jaw'] },
  // Extra angles that catch geometry problems the required set can miss.
  { name: 'extra-below', steps: [['setView', 'below']] },
  { name: 'extra-top', steps: [['setView', 'top']] },
];

function selectShots() {
  // --bench: no screenshots, just the share-link check and the CPU timings.
  if (flag('bench')) return [];
  let shots = SHOTS;
  if (flag('quick')) shots = shots.filter((s) => s.name === 'neutral' || /^(view|extra|identity|ui|rig|combo|emotion|blend|random|creaturex|render)-/.test(s.name));
  const only = option('only');
  if (only) {
    const needles = only.split(',');
    shots = shots.filter((s) => needles.some((n) => s.name.includes(n)));
  }
  return shots;
}

function selectViewports() {
  const chosen = option('viewport');
  if (chosen) return VIEWPORTS.filter((v) => v.name === chosen);
  return flag('quick') ? VIEWPORTS.slice(0, 1) : VIEWPORTS;
}

async function contactSheet(browser, viewport, shots, suffix) {
  const dense = suffix === '-au' || suffix.startsWith('-nuanced') || suffix === '-creature';
  const columns = viewport.mobile ? 8 : dense ? 6 : 4;
  const thumb = viewport.mobile ? 206 : dense ? 320 : 480;
  const cells = shots
    .map(
      (s) => `<figure><img src="${pathToFileURL(path.join(outDir, viewport.name, `${s.name}.png`))}" width="${thumb}">
        <figcaption>${s.name}${s.placeholder ? ' (placeholder)' : ''}</figcaption></figure>`,
    )
    .join('');
  const html = `<!doctype html><style>
    body{margin:0;background:#111;color:#ddd;font:12px system-ui;display:grid;grid-template-columns:repeat(${columns},${thumb}px);gap:4px;padding:4px}
    figure{margin:0}img{display:block}figcaption{padding:2px 4px}</style>${cells}`;
  const file = path.join(outDir, `contact-${viewport.name}${suffix}.html`);
  await writeFile(file, html);
  const page = await browser.newPage({ viewport: { width: columns * (thumb + 4) + 4, height: 600 } });
  await page.goto(pathToFileURL(file).href);
  await page.screenshot({ path: path.join(outDir, `contact-${viewport.name}${suffix}.png`), fullPage: true });
  await page.close();
}

async function main() {
  const allShots = selectShots();
  const viewports = selectViewports();
  if (!flag('quick') && !flag('bench') && !option('only') && !option('viewport')) await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  const server = await createServer({ root, logLevel: 'error', server: { port: 5199, strictPort: false } });
  await server.listen();
  const baseUrl = server.resolvedUrls.local[0];

  const browser = await chromium.launch({
    args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  });

  const log = [];
  let errorCount = 0;
  const placeholders = new Set();

  try {
    for (const viewport of viewports) {
      await mkdir(path.join(outDir, viewport.name), { recursive: true });
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: 1,
        isMobile: viewport.mobile,
        hasTouch: viewport.mobile,
      });
      const page = await context.newPage();
      page.on('console', (message) => {
        const type = message.type();
        if (type !== 'error' && type !== 'warning') return;
        // Software-GL performance chatter from headless Chromium is not an app problem.
        if (/GPU stall due to ReadPixels|Automatic fallback to software WebGL/.test(message.text())) return;
        if (type === 'error') errorCount++;
        log.push(`[${viewport.name}] console.${type}: ${message.text()}`);
      });
      page.on('pageerror', (error) => {
        errorCount++;
        log.push(`[${viewport.name}] pageerror: ${error.stack || error.message}`);
      });
      page.on('requestfailed', (request) => {
        errorCount++;
        log.push(`[${viewport.name}] requestfailed: ${request.url()} ${request.failure()?.errorText}`);
      });

      const q = option('q');
      await page.goto(`${baseUrl}?snap=1${q ? `&q=${q}` : ''}`);
      await page.waitForFunction(() => window.__face?.ready === true, null, { timeout: 60_000 });
      const info = await page.evaluate(() => window.__face.info());
      log.push(`[${viewport.name}] info: ${JSON.stringify(info)}`);

      // The per-AU sheet is a desktop-only reference; everything else runs on both viewports.
      const shots = allShots.filter((s) => !(viewport.mobile && DESKTOP_ONLY.has(s.group)));
      for (const shot of shots) {
        const unsupported = await page.evaluate(async (steps) => {
          const api = window.__face;
          const missing = [];
          api.reset();
          // Views go last so the camera frames the head as it ends up, not as it started.
          const camera = (s) => s[0] === 'setView' || s[0] === 'focus';
          const ordered = [...steps.filter((s) => !camera(s)), ...steps.filter(camera)];
          for (const [method, ...rest] of ordered) {
            // A trailing 'lenient' marks a step whose ids may legitimately not all exist.
            const lenient = rest[rest.length - 1] === 'lenient';
            if (!api[method](...(lenient ? rest.slice(0, -1) : rest)) && !lenient) missing.push(method);
          }
          await api.settle();
          return missing;
        }, shot.steps);
        if (unsupported.length) {
          shot.placeholder = true;
          placeholders.add(`${shot.name} (${unsupported.join(', ')} not implemented yet)`);
        }
        // Optional UI interaction: toggle a panel folder open for the shot, then closed again.
        // `click` lists folder titles from the outside in, e.g. ['Identity', 'Nose'].
        const toggles = (shot.click ?? []).map((title) =>
          page.locator('#panel .tp-fldv_t', { hasText: new RegExp(`^${title}`) }).first(),
        );
        for (const toggle of toggles) {
          await toggle.click();
          await page.waitForTimeout(350);
        }
        // Sheet resizes are CSS transitions; wait them out, then re-frame and redraw.
        if (shot.settleMs) await page.waitForTimeout(shot.settleMs);
        if (toggles.length || shot.settleMs) await page.evaluate(() => window.__face.settle());
        await page.screenshot({ path: path.join(outDir, viewport.name, `${shot.name}.png`) });
        for (const toggle of toggles.reverse()) {
          await toggle.click();
          await page.waitForTimeout(350);
        }
        // Presets a shot saved must not leak into later shots.
        if (shot.cleanup) await page.evaluate((names) => names.forEach((n) => window.__face.deletePreset(n)), shot.cleanup);
      }
      // Share-link check: build a random creature with an expression and a manual edit,
      // open its link in a fresh page, and require the two renders to be pixel-identical.
      if (!option('only')) {
        const clip = viewport.mobile ? { x: 0, y: 0, width: viewport.width, height: 430 } : { x: 0, y: 0, width: 1100, height: viewport.height };
        const shareQuery = await page.evaluate(async () => {
          const api = window.__face;
          api.reset();
          api.randomize('humanoid', 'share-check');
          api.randomExpression('share-check');
          api.setParams({ noseSize: 0.37, AU4L: 0.5 });
          api.setView('threeQuarter');
          await api.settle();
          return api.shareQuery();
        });
        const original = await page.screenshot({ path: path.join(outDir, viewport.name, 'share-original.png'), clip });
        const reloaded = await context.newPage();
        reloaded.on('pageerror', (error) => {
          errorCount++;
          log.push(`[${viewport.name}] share page error: ${error.message}`);
        });
        await reloaded.goto(`${baseUrl}?${shareQuery}&snap=1${q ? `&q=${q}` : ''}`);
        await reloaded.waitForFunction(() => window.__face?.ready === true, null, { timeout: 60_000 });
        await reloaded.evaluate(async () => {
          window.__face.setView('threeQuarter');
          await window.__face.settle();
        });
        const copy = await reloaded.screenshot({ path: path.join(outDir, viewport.name, 'share-reloaded.png'), clip });
        const roundTrip = await reloaded.evaluate(() => window.__face.shareQuery());
        await reloaded.close();
        if (roundTrip !== shareQuery) {
          errorCount++;
          log.push(`[${viewport.name}] SHARE LINK CHANGED ON RELOAD:\n  sent ${shareQuery}\n  got  ${roundTrip}`);
        }
        if (!original.equals(copy)) {
          errorCount++;
          log.push(`[${viewport.name}] SHARE LINK MISMATCH: share-original.png and share-reloaded.png differ (${shareQuery})`);
        } else log.push(`[${viewport.name}] share link reproduced the face exactly: ?${shareQuery}`);
      }
      // Persistence check: a preset, an exported file and the PNG button must all reproduce
      // the same face. The preset must also still be there after the page is reloaded.
      if (!option('only')) {
        const clip = viewport.mobile ? { x: 0, y: 0, width: viewport.width, height: 430 } : { x: 0, y: 0, width: 1100, height: viewport.height };
        const fail = (message) => {
          errorCount++;
          log.push(`[${viewport.name}] PERSISTENCE: ${message}`);
        };
        const shoot = async (target) => {
          await target.evaluate(async () => {
            window.__face.setView('threeQuarter');
            await window.__face.settle();
          });
          return target.screenshot({ clip });
        };
        const exported = await page.evaluate(async () => {
          const api = window.__face;
          api.reset();
          api.randomize('fiend', 'persist-check');
          api.setEmotion('anger', 1.1, 1.8, 'sneer', 0.6);
          api.setParams({ horns: 0.9, AU2L: 0.4 });
          api.setRender({ lighting: 'horror' });
          return { json: api.exportJson(), saved: api.savePreset('snap check') };
        });
        if (!exported.saved) fail('savePreset returned false');
        const original = await shoot(page);
        await writeFile(path.join(outDir, viewport.name, 'persist-original.png'), original);

        const blank = await (async () => {
          await page.evaluate(() => window.__face.reset());
          return shoot(page);
        })();
        if (blank.equals(original)) fail('reset did not change the picture, so the check proves nothing');

        if (!(await page.evaluate(() => window.__face.loadPreset('snap check')))) fail('loadPreset returned false');
        if (!(await shoot(page)).equals(original)) fail('loading the preset did not reproduce the face');

        await page.evaluate(() => window.__face.reset());
        if (!(await page.evaluate((json) => window.__face.importJson(json), exported.json))) fail('importJson returned false');
        if (!(await shoot(page)).equals(original)) fail('importing the exported JSON did not reproduce the face');
        if (await page.evaluate(() => window.__face.importJson('{"app":"something-else"}'))) fail('importJson accepted a foreign file');
        if (await page.evaluate(() => window.__face.importJson('not json at all'))) fail('importJson accepted garbage');

        // The PNG button's output: must be a real image the size of the canvas.
        const dataUrl = await page.evaluate(() => window.__face.screenshotDataUrl());
        const png = Buffer.from(dataUrl.split(',')[1] ?? '', 'base64');
        await writeFile(path.join(outDir, viewport.name, 'export-screenshot.png'), png);
        const isPng = png.length > 5000 && png.subarray(1, 4).toString() === 'PNG';
        if (!isPng) fail('screenshot is not a PNG');
        else if (png.readUInt32BE(16) !== viewport.width || png.readUInt32BE(20) !== viewport.height) {
          fail(`screenshot is ${png.readUInt32BE(16)}x${png.readUInt32BE(20)}, expected ${viewport.width}x${viewport.height}`);
        }

        // Presets live in localStorage: a new page in the same browser profile must see it.
        const later = await context.newPage();
        await later.goto(`${baseUrl}?snap=1${q ? `&q=${q}` : ''}`);
        await later.waitForFunction(() => window.__face?.ready === true, null, { timeout: 60_000 });
        if (!(await later.evaluate(() => window.__face.loadPreset('snap check')))) fail('the preset did not survive a page reload');
        else if (!(await shoot(later)).equals(original)) fail('the preset loaded after a reload does not match');
        if (!(await later.evaluate(() => window.__face.deletePreset('snap check')))) fail('deletePreset returned false');
        if (await later.evaluate(() => window.__face.loadPreset('snap check'))) fail('the preset still loads after being deleted');
        await later.close();
        await page.evaluate(() => window.__face.reset());
        log.push(`[${viewport.name}] persistence check finished (preset, JSON export / import, PNG, reload)`);
      }

      // CPU timings per quality level. Headless rendering says nothing about GPU speed, but
      // the JavaScript cost of posing and rebuilding the face is real. The phone viewport
      // runs with the CPU throttled 4x as a pessimistic stand-in for a handset.
      if (!option('only') && !q) {
        const throttle = viewport.mobile ? 4 : 1;
        const cdp = await context.newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
        for (const quality of ['low', 'medium', 'high', 'ultra']) {
          const result = await page.evaluate(async (id) => {
            const api = window.__face;
            api.reset();
            api.setRender({ quality: id });
            await api.settle();
            return api.bench();
          }, quality);
          log.push(`[${viewport.name}] bench (cpu x${throttle} slower) ${quality}: ${JSON.stringify(result)}`);
        }
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        await page.evaluate(() => window.__face.reset());
      }
      await context.close();
      const general = shots.filter((s) => !s.group);
      if (general.length) await contactSheet(browser, viewport, general, '');
      for (const group of GROUPS) {
        const subset = shots.filter((s) => s.group === group);
        if (subset.length) await contactSheet(browser, viewport, subset, `-${group}`);
      }
      console.log(`${viewport.name}: ${shots.length} screenshots`);
    }
  } finally {
    await browser.close();
    await server.close();
  }

  const header = [
    `snap run: ${new Date().toISOString()}`,
    `errors: ${errorCount}`,
    ...[...placeholders].map((p) => `PLACEHOLDER: ${p}`),
    '',
  ];
  await writeFile(path.join(outDir, 'console.log'), [...header, ...log].join('\n') + '\n');
  console.log(`console errors: ${errorCount}; placeholders: ${placeholders.size}; log: snapshots/console.log`);
  if (errorCount > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
