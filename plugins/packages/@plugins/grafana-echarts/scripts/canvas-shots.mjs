#!/usr/bin/env node
/**
 * Render `*.canvas.test.*` snapshot payloads to PNG, so a canvas change can be reviewed
 * as an image (and shown to the user) instead of read as draw-call JSON.
 *
 * The payloads are written by `toMatchCanvasSnapshot` into `.jest-canvas-mock-compare/`
 * (add `GEN_CANVAS_OUTPUT_ON_PASS=1` to also emit them for passing tests). This script
 * drives the already-running `jest-canvas-mock-compare-viewer` — which owns the replay
 * logic — and screenshots the canvases it paints. The viewer is its own npm package; a
 * bare `npx jest-canvas-mock-compare` resolves the installed matcher package instead,
 * which has no executable:
 *
 *   npx jest-canvas-mock-compare-viewer     # start the viewer (http://localhost:5173)
 *   node scripts/canvas-shots.mjs           # every payload -> one PNG each
 *   node scripts/canvas-shots.mjs --failing # only the ones whose snapshot changed
 *   node scripts/canvas-shots.mjs <basename.json> ...
 *
 * A changed snapshot renders three panels side by side (Expected | Actual | Diff), so a
 * single PNG is the before/after. An unchanged one renders Actual only.
 *
 * Flags: --root <payload dir> --out <dir> --viewer <url> --scale <n> --background <css color>
 *        --failing --no-context --publish --remote <git remote, default origin>
 *
 * GitHub has no API to attach an image to a PR description. `--publish` commits the PNGs of this run
 * to the branch `canvas-shots/<current branch>` without a checkout, then prints the `git push` command
 * and the PR markdown (also written to `<out>/pr-images.md`). The image links use the commit SHA, so
 * they render as soon as the push is done. The commit is always signed. The workflow
 * `canvas-shots-cleanup.yml` deletes the shots branch when the PR closes.
 * The viewer paints each canvas on a fixed dark background, so a light-theme case has dark
 * text on a dark background. Shoot such a case with `--background '#ffffff'`.
 * Run it from a checkout with `node_modules` installed (Playwright + its Chromium:
 * `npx playwright install chromium`). `--root` may point at any absolute payload
 * directory, so one viewer instance can serve payloads from several worktrees.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { githubRepo, isSafeBranch, shellQuote } from './canvas-shots-git.mjs';

// Resolved from the working directory rather than this file, so a git worktree without
// its own `node_modules` still works when run from a checkout that has them.
const { chromium } = createRequire(path.join(process.cwd(), 'package.json'))('@playwright/test');

const PAYLOAD_DIR = '.jest-canvas-mock-compare';
/** Dynamic payload route served by the viewer; `&list=1&meta=1` enumerates with status. */
const PAYLOAD_API = '/__jest-canvas-payload__';

const argv = process.argv.slice(2);
const VALUE_FLAGS = new Set(['--root', '--out', '--viewer', '--scale', '--background', '--remote']);
const flag = (name, fallback) => {
  const at = argv.indexOf(`--${name}`);
  return at === -1 ? fallback : argv[at + 1];
};

const viewer = flag('viewer', 'http://localhost:5173').replace(/\/$/, '');
const root = path.resolve(flag('root', path.join(process.cwd(), PAYLOAD_DIR)));
const out = path.resolve(flag('out', path.join(root, 'shots')));
const scale = Number(flag('scale', 2));
const background = flag('background');
const failingOnly = argv.includes('--failing');
const hideContext = argv.includes('--no-context');
const publish = argv.includes('--publish');
const remote = flag('remote', 'origin');
const requested = argv.filter((arg, i) => !arg.startsWith('--') && !VALUE_FLAGS.has(argv[i - 1]));

// Run in the payload directory: with `--root`, the payloads, their branch and their remote are in another worktree.
const git = (args, input) => execFileSync('git', args, { cwd: root, input, encoding: 'utf8' }).trim();
// Checked before the browser starts, so a bad remote or branch fails before the screenshots.
const publishTo = publish ? publishTarget() : undefined;

const listUrl = `${viewer}${PAYLOAD_API}?payloadRoot=${encodeURIComponent(root)}&list=1&meta=1`;
const index = await fetch(listUrl)
  .then((res) => res.json())
  .catch(() => {
    throw new Error(`No viewer at ${viewer} — start it with \`npx jest-canvas-mock-compare-viewer\`.`);
  });

const passed = (file) => index.meta?.[file]?.snapshotAssertionPassed !== false;
const files = (requested.length ? requested : (index.files ?? [])).filter((f) => !failingOnly || !passed(f));

if (!files.length) {
  console.log(`No${failingOnly ? ' changed' : ''} payloads in ${root}`);
  process.exit(0);
}

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: scale });
const page = await context.newPage();
const shots = [];

for (const file of files) {
  await page.goto(`${viewer}/?payloadRoot=${encodeURIComponent(root)}&file=${encodeURIComponent(file)}`, {
    waitUntil: 'networkidle',
  });

  // Wait for pixels, not just for the element: the replay runs in an effect after mount.
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('canvas.canvas')].some((canvas) => {
        const pixels = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data;
        return pixels?.some((value, i) => i % 4 === 3 && value > 0);
      }),
    null,
    { timeout: 15_000 }
  );

  if (background) {
    // The viewer has no option for the background of its canvases, so the style is replaced.
    await page.addStyleTag({ content: `canvas.canvas { background: ${background} !important; }` });
  }

  if (hideContext) {
    // Drops the setup layer (axis labels, background) that the matcher does not assert on.
    for (const toggle of await page.getByRole('button', { name: /Hide canvas context/i }).all()) {
      await toggle.click();
    }
  }

  // Clip to the panels: their flex container spans the viewport, so screenshotting it
  // would spend most of the image on empty space.
  const clip = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.plot-panel, .diff-panel-wrap')].map((el) =>
      el.getBoundingClientRect()
    );
    if (!boxes.length) {
      return null;
    }
    const left = Math.min(...boxes.map((b) => b.left));
    const top = Math.min(...boxes.map((b) => b.top));
    return {
      x: Math.max(0, left - 4),
      y: Math.max(0, top - 4),
      width: Math.max(...boxes.map((b) => b.right)) - left + 8,
      height: Math.max(...boxes.map((b) => b.bottom)) - top + 8,
    };
  });

  const png = clip ? await page.screenshot({ clip }) : await page.locator('.wrap').screenshot();
  const target = path.join(out, `${file.replace(/^jest-canvas-compare-/, '').replace(/\.json$/, '')}.png`);
  writeFileSync(target, png);
  shots.push({ file, target });
  console.log(`${passed(file) ? 'unchanged' : 'CHANGED  '}  ${target}`);
}

await browser.close();

if (publishTo) {
  publishShots(publishTo);
}

/** The GitHub repo and the branch to publish to. Throws if either is unusable. */
function publishTarget() {
  // Both names go into a printed shell command, so they must not hold shell metacharacters.
  if (!isSafeBranch(remote)) {
    throw new Error(`Remote name ${JSON.stringify(remote)} has characters other than letters, digits, . _ / -.`);
  }
  // The push URL: a remote can fetch from upstream and push to a fork, and the images are where the push goes.
  const url = git(['remote', 'get-url', '--push', remote]);
  const repo = githubRepo(url);
  if (!repo) {
    throw new Error(`Remote ${remote} (${url}) is not a GitHub repository. Choose one with --remote <name>.`);
  }
  const branch = git(['branch', '--show-current']);
  if (!branch) {
    throw new Error('HEAD is detached. Check out the branch of the PR first.');
  }
  if (!isSafeBranch(branch)) {
    throw new Error(`Branch ${JSON.stringify(branch)} has characters other than letters, digits, . _ / -. Rename it.`);
  }
  return { repo, branch, worktree: git(['rev-parse', '--show-toplevel']) };
}

/** Commits `shots` to `canvas-shots/<branch>` with git plumbing, then prints the push command and the PR markdown. */
function publishShots({ repo, branch, worktree }) {
  const tree = git(
    ['mktree'],
    shots.map(({ target }) => `100644 blob ${git(['hash-object', '-w', target])}\t${path.basename(target)}\n`).join('')
  );
  // A local ref, not a branch, so the shots stay out of `git branch`. Each run adds a commit on top of the
  // previous one, so the images of an older PR description stay reachable after the push.
  const localRef = `refs/canvas-shots/${branch}`;
  const parent = git(['for-each-ref', '--format=%(objectname)', localRef]);
  // Always signed: the repo ruleset refuses an unsigned commit on every branch. Without a key, git fails here.
  const sha = git(['commit-tree', tree, '-S', ...(parent ? ['-p', parent] : []), '-m', `canvas shots for ${branch}`]);
  git(['update-ref', localRef, sha]);

  const markdown = shots
    .map(({ file, target }) => {
      const { testName } = JSON.parse(readFileSync(path.join(root, file), 'utf8'));
      const name = path.basename(target);
      return `**${testName ?? name}**\n\n![${name}](https://github.com/${repo}/blob/${sha}/${name}?raw=true)\n`;
    })
    .join('\n');
  writeFileSync(path.join(out, 'pr-images.md'), markdown);

  // shortcut: a forced push, so a shots branch made on another machine is replaced; drop the `+` if two people share one PR.
  // `git -C` pushes from the payload worktree, whatever directory the command runs in.
  console.log(
    `\nPush the images (a forced push, get approval first):\n\n  git -C ${shellQuote(worktree)} push ${remote} +${sha}:refs/heads/canvas-shots/${branch}\n`
  );
  console.log(`Add to the PR description (also in ${path.join(out, 'pr-images.md')}):\n\n${markdown}`);
}
