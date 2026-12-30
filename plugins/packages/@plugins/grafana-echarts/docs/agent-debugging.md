# Debugging for agents

## Live dashboard debugging

- Treat a local Grafana URL from the user as an already running instance. Do not start, stop, or restart it unless the
  user asks.
- Local Grafana stacks enable anonymous access by default. Open the dashboard directly. Add a login step only if Grafana
  redirects to `/login`. admin:admin is default user:pass
- Use a real browser to inspect dashboards. `curl` won't work.
- Use the available browser tool first. Otherwise, use the installed Playwright Chromium. A macOS sandbox can fail with
  `MachPortRendezvousServer ... Permission denied`; rerun the browser command with elevated permission.
- A sandboxed command can return `ECONNREFUSED` for a live loopback port. Check the port with `lsof`. If it listens,
  rerun the network or browser command with elevated permission. Use `127.0.0.1` if `localhost` resolves to IPv6.
- Do not wait for `networkidle`; Grafana can keep requests open. Wait for the panel DOM, allow five seconds for queries,
  and scroll each panel into view because Grafana renders panels lazily.
- Capture the dashboard or panel as a PNG and inspect the PNG with an image tool. Also collect browser console errors,
  page errors, and HTTP responses with status 400 or higher.

## Reviewing canvas snapshot changes

Verify canvas output as images, never by reading draw-call JSON. The author renders each changed or new snapshot
before opening the PR, and adds the images to its description with the name of each test. The reviewer does the same
steps again when a snapshot changed.

1. Run the canvas test with `--ci` and `GEN_CANVAS_OUTPUT_ON_PASS=1`, for example
   `GEN_CANVAS_OUTPUT_ON_PASS=1 npx jest --ci <test file>`. The variable writes the payload of a new snapshot.
   A new test fails with `--ci` and writes none without it.
2. `npx jest-canvas-mock-compare-viewer`, from this package directory (viewer on :5173, any port-5173 instance works —
   it takes an absolute `--root`, so one instance serves every worktree)
3. `node scripts/canvas-shots.mjs --failing` writes one PNG per changed or new snapshot to
   `.jest-canvas-mock-compare/shots/` (gitignored). Drop `--root <dir>` in if the payloads are in another worktree.
   For a light-theme case, add `--background '#ffffff'`: the viewer has a dark background, and dark text is not
   legible on it.
4. Read each PNG. A changed or new snapshot renders Expected | Actual | Diff in one image, so it is the before/after
   to hand the user. Include the paths in the summary.
5. For the PR description, a comment or a review, add `--publish` to step 3. The script commits the PNGs to the
   ref `refs/pr-images/<current branch>` with git plumbing (no checkout, no change to your branch), and writes the
   markdown to `shots/pr-images.md`. The commit is always signed. It prints the `git push` command, and the images
   render after the push. Get approval before the push. Use `--remote <name>` to push to a fork. With `--root`, the
   branch, the remote and the push command come from the worktree of the payloads, not from the current directory.
   The image links use the push URL of the remote. The markdown uses an `<img>` tag: an interactive zsh reads the
   `!` of `![alt](url)` as a history reference when the text is in a `gh` command.
6. An author and a reviewer can publish to the same PR. Each commit goes on top of the commit that is on the
   remote, so the push is not a forced push and the images that are already in the PR stay. As a reviewer, check
   out the PR branch with its own name (not a detached HEAD), so that the images go to the ref of that PR.
7. To publish an image that is not a canvas snapshot (a dashboard screenshot, a renderer output), run
   `node scripts/pr-images.mjs <image> ...` in the worktree of the PR branch. It accepts png, jpg, gif and webp
   files, makes the same commit, and prints the same push command and markdown. It needs only git.
8. `refs/pr-images/<branch>` is not a branch, so a clone or a fetch does not download it, and GitHub does not show
   it in the branch list. The workflow `pr-images-cleanup.yml` runs each day and deletes the ref 28 days after the
   last PR of that branch closes (`RETENTION_DAYS` in the workflow). It keeps a ref that got a commit in the last
   28 days, so a branch name that is used again keeps its new images. A ref of a branch that never had a PR is
   deleted 28 days after its last commit. After the deletion, the images in that PR do not render. The committed
   snapshots stay the record of what the canvas drew. For a PR from a fork, the ref is in the fork, and its author
   deletes it.
9. Look at each image before the push. The repository is public, so the image is public after the push. Do not
   publish an image that shows a secret, customer data, or an internal host name.
10. To remove images that must not be public, delete the ref at once, on the remote and in your repository:
    `git push <remote> :refs/pr-images/<branch>`, then `git update-ref -d refs/pr-images/<branch>`. This removes
    all the images of that branch. Do not skip the second command: the next publish puts its commit on top of the
    local ref, so the next push sends the removed images to GitHub again. Each person who published or fetched
    that ref must run the second command too. GitHub can still serve the commit by its SHA for some time, so
    tell a maintainer if an image shows a secret.

Run it from a checkout with node_modules installed (needs `@playwright/test` + `npx playwright install chromium`).
