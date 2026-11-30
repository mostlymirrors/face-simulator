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
 *
 * Exits non-zero if the page logged any error.
 */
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
  // Extra angles that catch geometry problems the required set can miss.
  { name: 'extra-below', steps: [['setView', 'below']] },
  { name: 'extra-top', steps: [['setView', 'top']] },
];

function selectShots() {
  let shots = SHOTS;
  if (flag('quick')) shots = shots.filter((s) => s.name === 'neutral' || s.name.startsWith('view-') || s.name.startsWith('extra-'));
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

async function contactSheet(browser, viewport, shots) {
  const columns = viewport.mobile ? 8 : 4;
  const thumb = viewport.mobile ? 206 : 480;
  const cells = shots
    .map(
      (s) => `<figure><img src="${pathToFileURL(path.join(outDir, viewport.name, `${s.name}.png`))}" width="${thumb}">
        <figcaption>${s.name}${s.placeholder ? ' (placeholder)' : ''}</figcaption></figure>`,
    )
    .join('');
  const html = `<!doctype html><style>
    body{margin:0;background:#111;color:#ddd;font:12px system-ui;display:grid;grid-template-columns:repeat(${columns},${thumb}px);gap:4px;padding:4px}
    figure{margin:0}img{display:block}figcaption{padding:2px 4px}</style>${cells}`;
  const file = path.join(outDir, `contact-${viewport.name}.html`);
  await writeFile(file, html);
  const page = await browser.newPage({ viewport: { width: columns * (thumb + 4) + 4, height: 600 } });
  await page.goto(pathToFileURL(file).href);
  await page.screenshot({ path: path.join(outDir, `contact-${viewport.name}.png`), fullPage: true });
  await page.close();
}

async function main() {
  const shots = selectShots();
  const viewports = selectViewports();
  if (!flag('quick') && !option('only') && !option('viewport')) await rm(outDir, { recursive: true, force: true });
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

      for (const shot of shots) {
        const unsupported = await page.evaluate(async (steps) => {
          const api = window.__face;
          const missing = [];
          api.reset();
          for (const [method, ...rest] of steps) {
            if (!api[method](...rest)) missing.push(method);
          }
          await api.settle();
          return missing;
        }, shot.steps);
        if (unsupported.length) {
          shot.placeholder = true;
          placeholders.add(`${shot.name} (${unsupported.join(', ')} not implemented yet)`);
        }
        await page.screenshot({ path: path.join(outDir, viewport.name, `${shot.name}.png`) });
      }
      await context.close();
      await contactSheet(browser, viewport, shots);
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
