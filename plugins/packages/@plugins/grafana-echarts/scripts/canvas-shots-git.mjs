// Checks for `canvas-shots.mjs --publish`, apart from the script so that they have tests without a browser.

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
