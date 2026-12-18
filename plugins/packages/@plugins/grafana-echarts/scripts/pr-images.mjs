#!/usr/bin/env node
/**
 * Publish image files (a dashboard screenshot, a renderer output, any png, jpg, gif or webp) so that a PR
 * description, a comment or a review can show them. GitHub has no API to attach an image.
 *
 *   node scripts/pr-images.mjs <image> ...
 *   node scripts/pr-images.mjs --remote <git remote, default origin> <image> ...
 *
 * The script commits the files to the images ref of the current branch without a checkout (see
 * `publishImages` in canvas-shots-git.mjs), then prints the `git push` command and the markdown. The commit
 * is always signed. It needs only git: no `node_modules`. Run it in the worktree of the PR branch.
 *
 * The files become as public as the repository, and they stay for some weeks after the PR closes (see
 * `pr-images-cleanup.yml`). Look at each one before the push.
 * For canvas snapshots, `canvas-shots.mjs --publish` renders the pictures and publishes them in one step.
 */
import path from 'node:path';
import { publishImages, publishTarget } from './canvas-shots-git.mjs';

const argv = process.argv.slice(2);
const at = argv.indexOf('--remote');
const files = argv.filter((arg, i) => !arg.startsWith('--') && argv[i - 1] !== '--remote');

// A flag that the script does not know is refused, not ignored: `--publish` is a flag of canvas-shots.mjs.
const badFlag = argv.some((arg) => arg.startsWith('--') && arg !== '--remote') || (at !== -1 && !argv[at + 1]);

if (!files.length || badFlag) {
  console.error('Usage: node scripts/pr-images.mjs [--remote <git remote>] <image> ...');
  process.exit(1);
}

const target = publishTarget(process.cwd(), at === -1 ? 'origin' : argv[at + 1]);
console.log(
  publishImages(
    files.map((file) => ({ file: path.resolve(file) })),
    target
  ).report
);
