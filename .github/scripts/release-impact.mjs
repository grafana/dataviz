// Infer per-target changes; persist the reviewed decision before a squash merge.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { releaseTargets } from './release-targets.mjs';
const ts = createRequire(new URL('../../plugins/package.json', import.meta.url))('typescript');
const args = process.argv.slice(2);
const option = (key) => args.includes(key) ? args[args.indexOf(key) + 1] : undefined;
const base = option('--base');
if (!/^[a-f0-9]{40}$/.test(base ?? '')) throw new Error('--base requires a full commit SHA');
const write = args.includes('--write');
const title = process.env.PR_TITLE ?? option('--title');
if (!title) throw new Error('Provide PR_TITLE or --title with the squash PR title');
if (!/^(feat|fix)(\([^)]*\))?!?:|^[a-z]+(\([^)]*\))?!:/.test(title)) {
  console.log('No release requested by this PR title.');
  process.exit(0);
}
const git = (...values) => execFileSync('git', values, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const files = git('diff', '--no-renames', '--name-only', base, ...(write ? [] : ['HEAD'])).trim().split('\n').filter(Boolean);
if (write) files.push(...git('ls-files', '--others', '--exclude-standard').trim().split('\n').filter(Boolean));
const at = (ref, file) => { try { return git('show', `${ref}:${file}`); } catch { return ''; } };
const normalize = (file, source) => {
  if (/\.[cm]?[jt]sx?$/.test(file)) {
    const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    // Webpack directives in comments change the emitted bundle. Keep them conservative.
    if (/\bwebpack[A-Z]\w*\s*:/.test(source)) return source;
    if (!parsed.parseDiagnostics.length) return ts.createPrinter({ removeComments: true }).printFile(parsed);
  }
  if (file.endsWith('.json')) { try { return JSON.stringify(JSON.parse(source)); } catch { /* Conservatively retain invalid JSON. */ } }
  return source;
};
const ignored = (file) => /(^|\/)(test|tests|__tests__|__snapshots__)(\/|$)|\.(test|spec)\.[cm]?[jt]sx?$|\.(md|snap)$/.test(file) || file.startsWith('.releases/') || file === '.release-plan.json';
const changes = [...new Set(files)].filter((file) => !ignored(file)).sort().map((file) => {
  const before = normalize(file, at(base, file));
  const after = normalize(file, write ? (existsSync(file) ? readFileSync(file, 'utf8') : '') : at('HEAD', file));
  return { file, before, after };
}).filter(({ before, after }) => before !== after);
const targets = releaseTargets();
const globalPaths = ['.github/scripts/target-manifest.cjs', 'plugins/package.json', 'plugins/pnpm-lock.yaml', 'plugins/pnpm-workspace.yaml', 'plugins/.nvmrc', 'plugins/packages/@shared/**'];
const matches = (file, patterns) => patterns.some((pattern) => path.matchesGlob(file, pattern));
const registryChanged = (target, change) => {
  if (change.file !== `${target.dir}/plugin-ci.json`) return false;
  const build = (source) => {
    try {
      const registry = JSON.parse(source);
      const entry = [...registry.targets ?? [], ...registry.releases ?? []].find(({ id }) => id === target.id);
      return entry && Object.fromEntries(['id', 'script', 'args', 'pluginJson', 'manifest', 'standalone', 'dist', 'packageJson'].filter((key) => key in entry).map((key) => [key, entry[key]]));
    } catch { return source; }
  };
  return JSON.stringify(build(change.before)) !== JSON.stringify(build(change.after));
};
const affects = (target, change) => matches(change.file, [...target.paths, ...target.shared, ...globalPaths]) || registryChanged(target, change);
const affected = targets.filter((target) => changes.some((change) => affects(target, change)));
const inferred = affected.map(({ id }) => id).sort();
const labels = JSON.parse(process.env.PR_LABELS ?? '[]');
if (!Array.isArray(labels) || labels.some((label) => typeof label !== 'string')) throw new Error('PR_LABELS must be an array of names');
const only = labels.filter((label) => label.startsWith('release/only/')).map((label) => label.slice('release/only/'.length));
if (labels.includes('release/none') && only.length) throw new Error('Conflicting release labels');
const explicit = option('--targets') ?? (labels.includes('release/none') ? 'none' : only.length ? only.join(',') : undefined);
const fingerprint = createHash('sha256').update(JSON.stringify({ title, changes })).digest('hex');
const planFile = '.release-plan.json';
const existing = files.includes(planFile) && existsSync(planFile) ? JSON.parse(readFileSync(planFile, 'utf8')) : undefined;
const selected = explicit !== undefined ? (explicit === 'none' ? [] : explicit.split(',')) : existing?.fingerprint === fingerprint ? existing.targets : inferred;
if (!Array.isArray(selected) || new Set(selected).size !== selected.length || selected.some((id) => !targets.some((target) => target.id === id))) throw new Error('Invalid release target selection');
selected.sort();
const overridden = JSON.stringify(selected) !== JSON.stringify(inferred);
const reason = option('--reason') ?? (existing?.fingerprint === fingerprint ? existing.reason : '') ?? '';
if (overridden && !reason.trim()) throw new Error('A release-impact override requires --reason in the reviewed plan');
const plan = { fingerprint, targets: selected, inferred, reason };
const changedRecords = files.filter((file) => /^\.releases\/[^/]+\/impact\.json$/.test(file));
const expectedRecords = selected.map((id) => `.releases/${id}/impact.json`);
if (changedRecords.some((file) => !expectedRecords.includes(file))) throw new Error('Remove stale release impact records for deselected targets');
const update = (file, content) => {
  const expected = JSON.stringify(content, null, 2) + '\n';
  if (write) { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, expected); }
  else if (!files.includes(file) || !existsSync(file) || readFileSync(file, 'utf8') !== expected) throw new Error(`Missing or stale ${file}; run release-impact.mjs --write with this base and title`);
};
if (selected.length || overridden || files.includes(planFile)) update(planFile, plan);
for (const target of targets.filter(({ id }) => selected.includes(id))) {
  update(`${target.path}/impact.json`, { fingerprint, title, reason,
    files: changes.filter((change) => affects(target, change)).map(({ file }) => file) });
}
console.log(JSON.stringify({ inferred, selected, hints: targets.filter((target) => labels.includes(target.release.label)).map(({ id }) => id), written: write }));
