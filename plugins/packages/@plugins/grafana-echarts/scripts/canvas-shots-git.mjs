// The git part of `pr-images.mjs` and `canvas-shots.mjs --publish`, apart from the scripts so that it has tests without a browser.
import { execFileSync } from 'node:child_process';
import path from 'node:path';

/**
 * The ref of the images of a branch, in the local repository and on the remote: this prefix, then the branch name.
 * It is not below `refs/heads/`, so it is not a branch: a clone or a fetch does not download the images. GitHub
 * serves a file of a commit that only such a ref holds. The workflow `pr-images-cleanup.yml` deletes the ref some
 * weeks after the PR closes, and reads the same prefix.
 */
export const IMAGE_REF_PREFIX = 'refs/pr-images/';

const escapeHtml = (text) =>
  text.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);

/** The file types that GitHub renders in markdown. Also stops the publication of a file that is not a picture. */
const IMAGE_NAME = /^[^\t\n]+\.(png|jpe?g|gif|webp)$/i;

/** The `owner/name` of a GitHub remote URL (HTTPS or SSH), or undefined for another host. */
export function githubRepo(url) {
  return url.match(
    /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/
  )?.[1];
}

/** A POSIX shell word for any string: single quotes, and each `'` as `'\''`. */
export function shellQuote(text) {
  return `'${text.replaceAll("'", "'\\''")}'`;
}

/** Whether a branch name is safe to print in a shell command without quotes. */
export function isSafeBranch(name) {
  return /^[\w./-]+$/.test(name);
}

const gitIn = (cwd) => (args, input) => execFileSync('git', args, { cwd, input, encoding: 'utf8' }).trim();

/** The GitHub repo and the branch to publish to, read from the worktree that holds `cwd`. Throws if either is unusable. */
export function publishTarget(cwd, remote) {
  const git = gitIn(cwd);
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
  return { cwd, remote, url, repo, branch, worktree: git(['rev-parse', '--show-toplevel']) };
}

/**
 * Commits `images` (`{ file, title? }`) to the images ref of the branch with git plumbing: no checkout, and no
 * change to the branch or the index. Returns the markdown for GitHub and the text to print, which has the push command.
 */
export function publishImages(images, { cwd, remote, url, repo, branch, worktree }) {
  const git = gitIn(cwd);
  const names = images.map(({ file }) => path.basename(file));
  const bad = names.find((name, i) => !IMAGE_NAME.test(name) || names.indexOf(name) !== i);
  if (bad) {
    throw new Error(`${JSON.stringify(bad)} is not a png, jpg, gif or webp file, or two files have this name.`);
  }
  const tree = git(
    ['mktree'],
    images.map(({ file }, i) => `100644 blob ${git(['hash-object', '-w', file])}\t${names[i]}\n`).join('')
  );

  const ref = `${IMAGE_REF_PREFIX}${branch}`;
  // Each commit goes on top of the local one and of the one on the remote. The images that an author or a reviewer
  // published before (also from another machine) stay reachable, and the push is not a forced push.
  const [remoteTip] = git(['ls-remote', url, ref]).split(/\s/);
  if (remoteTip) {
    git(['fetch', '--quiet', '--no-tags', url, ref]);
  }
  const parents = [...new Set([git(['for-each-ref', '--format=%(objectname)', ref]), remoteTip])].filter(Boolean);
  // Always signed, as each commit in this repo is. Without a key, git fails here.
  const sha = git(['commit-tree', tree, '-S', ...parents.flatMap((p) => ['-p', p]), '-m', `images for ${branch}`]);
  git(['update-ref', ref, sha]);

  // The links use the commit SHA, so they render as soon as the push is done. An HTML tag, not `![alt](url)`:
  // an interactive zsh reads the `!` as a history reference when the text is pasted into a `gh` command.
  const markdown = images
    .map(
      ({ title }, i) =>
        `**${title ?? names[i]}**\n\n<img src="https://github.com/${repo}/blob/${sha}/${encodeURIComponent(names[i])}?raw=true" alt="${escapeHtml(names[i])}">\n`
    )
    .join('\n');
  // `git -C` pushes from the worktree of the branch, whatever directory the command runs in.
  const push = `git -C ${shellQuote(worktree)} push ${remote} ${sha}:${ref}`;
  const report = [
    `\n${repo} gets these files, and anyone who can read it can see them, also for some weeks after the PR closes.`,
    `Look at each one before the push:\n`,
    ...images.map(({ file }) => `  ${file}`),
    `\nPush the images (get approval first):\n\n  ${push}\n`,
    `Add to the PR description, a comment or a review:\n\n${markdown}`,
  ].join('\n');
  return { markdown, report };
}
