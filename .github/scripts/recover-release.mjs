// Resolve an existing draft to a trusted commit. Never creates releases or tags.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
function releaseEnabled(directory, id) {
  return readdirSync(directory)
    .filter((name) => /^release-please-config(?:\.[a-z0-9-]+)?\.json$/.test(name))
    .some((name) => Object.values(JSON.parse(readFileSync(join(directory, name), 'utf8')).packages)
      .some((pkg) => pkg.component === id));
}

function writeMatrix(releases) {
  const matrix = {
    releases,
    plugins: releases.filter((entry) => entry.kind === 'plugin'),
    artifacts: releases.filter((entry) => entry.kind === 'artifact'),
    publishing: [],
  };
  const renderer = matrix.artifacts.find((entry) => entry.id === 'grafana-echarts-renderer');
  if (renderer) appendFileSync(process.env.GITHUB_OUTPUT, `renderer-tag=${renderer.tag}\n`);
  for (const [key, entries] of Object.entries(matrix)) {
    appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${JSON.stringify(entries)}\n`);
  }
}

// Only the release lookup needs the App token. Never pass it to scripts from the tag.
const ghToken = process.env.GH_TOKEN;
delete process.env.GH_TOKEN;
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const { TAG: tag, EXPECTED_SHA: expected } = process.env;
if (!/^[a-z0-9][a-z0-9-]*\/v\d+\.\d+\.\d+$/.test(tag ?? '')) throw new Error('Expected <plugin-id>/v<major>.<minor>.<patch>');
if (!/^[a-f0-9]{40}$/.test(expected ?? '')) throw new Error('Expected a full commit SHA');
const sha = git('rev-parse', `refs/tags/${tag}^{commit}`);
if (sha !== expected) throw new Error('Tag does not match the expected SHA');
git('merge-base', '--is-ancestor', sha, 'origin/main');
const release = JSON.parse(execFileSync('gh', ['release', 'view', tag, '--json', 'tagName,isDraft,assets'], { encoding: 'utf8', env: { ...process.env, GH_TOKEN: ghToken } }));
if (release.tagName !== tag) throw new Error('Release tag mismatch');
if (!release.isDraft) {
  if (!release.assets.length) throw new Error('Published release has no assets; release a new version');
  writeMatrix([]);
  console.log('Release already published; nothing to recover.');
} else {
  const id = tag.split('/')[0];
  const discovered = JSON.parse(readFileSync(0, 'utf8'));
  // Read build routing from the verified tag, not today's registry.
  if (!releaseEnabled('.', id)) throw new Error('Target is not currently enabled for GitHub releases');
  const directory = mkdtempSync(join(tmpdir(), 'recover-release-'));
  let historical;
  try {
    const archive = execFileSync('git', ['archive', sha], { maxBuffer: 128 * 1024 * 1024 });
    execFileSync('tar', ['-x', '-C', directory], { input: archive });
    if (!releaseEnabled(directory, id)) throw new Error('Target was not configured for release at the tag');
    historical = JSON.parse(execFileSync('bash', ['.github/actions/discover-plugins/discover.sh', 'plugins/packages/@plugins'], { cwd: directory, encoding: 'utf8' }));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
  if (![...discovered.targets, ...discovered.artifacts].some((entry) => entry.id === id)) throw new Error('Unknown release target');
  const target = historical.targets.find((entry) => entry.id === id);
  const artifact = historical.artifacts.find((entry) => entry.id === id);
  const entry = target ?? artifact;
  if (!entry) throw new Error('Unknown release target');
  const result = { ...entry, kind: target ? 'plugin' : 'artifact', tag, sha, version: tag.split('/v')[1],
    dist: artifact?.dist ?? '', package_json: artifact?.package_json ?? '' };
  delete result.publish;
  const filter = fileURLToPath(new URL('./release-assets.jq', import.meta.url));
  const recovered = JSON.parse(execFileSync('jq', ['-f', filter], { input: JSON.stringify(result), encoding: 'utf8' }));
  writeMatrix([recovered]);
}
