// Validate the catalog contract before release creation. stdin: discovery targets.
// stdout: enabled targets with repo-relative publishing directories.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const relative = (value) => typeof value === 'string' && /^(?:[A-Za-z0-9_@.-]+\/)*[A-Za-z0-9_@.-]+$/.test(value)
  && !value.split('/').some((part) => part === '..');
const fail = (message) => { throw new Error(message); };
const input = JSON.parse(readFileSync(0, 'utf8'));
const targets = Array.isArray(input) ? input : input.targets;
const workspace = readJson('plugins/package.json');
const nodeVersion = readFileSync('plugins/.nvmrc', 'utf8').trim();
const ids = new Set();
const result = [];
const names = new Set();
for (const target of targets) {
  if (ids.has(target.id)) fail(`Duplicate target: ${target.id}`);
  ids.add(target.id);
  if (target.publish === undefined) continue;
  if (!target.publish || typeof target.publish !== 'object' || Array.isArray(target.publish)) fail(`${target.id}: invalid publish policy`);
  const policy = target.publish;
  const known = ['name', 'directory', 'environments', 'automatic', 'provisioned'];
  if (Object.keys(policy).some((key) => !known.includes(key))) fail(`${target.id}: unknown publish field`);
  if (typeof policy.name !== 'string' || !policy.name.trim() || /[\r\n]/.test(policy.name)) fail(`${target.id}: invalid name`);
  if (names.has(policy.name)) fail('Duplicate publishing display name');
  names.add(policy.name);
  if (!relative(target.dir) || !relative(policy.directory)) fail(`${target.id}: invalid publishing directory`);
  if (!Array.isArray(policy.environments) || !policy.environments.length ||
      new Set(policy.environments).size !== policy.environments.length ||
      policy.environments.some((env) => !['dev', 'ops'].includes(env))) fail(`${target.id}: invalid environments`);
  if (typeof policy.automatic !== 'boolean' || typeof policy.provisioned !== 'boolean') fail(`${target.id}: policies must be explicit booleans`);
  const directory = path.posix.join(target.dir, policy.directory);
  const pkg = readJson(`${directory}/package.json`);
  for (const script of ['lint', 'typecheck', 'test:ci', 'build']) {
    if (typeof pkg.scripts?.[script] !== 'string' || !pkg.scripts[script].trim()) fail(`${target.id}: missing ${script} in ${directory}/package.json`);
  }
  if (pkg.packageManager !== workspace.packageManager) fail(`${target.id}: packageManager differs from workspace`);
  if (!existsSync(`${directory}/.nvmrc`) || readFileSync(`${directory}/.nvmrc`, 'utf8').trim() !== nodeVersion) fail(`${target.id}: .nvmrc differs from workspace`);
  // Upstream CD reads catalog docs from the adapter, which can differ from the source directory.
  const manifest = `${directory}/src/plugin.json`;
  if (readJson(manifest).id !== target.id) fail(`${target.id}: manifest ID mismatch in ${manifest}`);
  result.push({ ...target, publish: { ...policy, directory } });
}
// In the release job only components in the configured release runs can trigger publishing.
// Local checks and PR CI inspect all repository configs.
const configs = process.env.CONFIG?.trim().split(/\s+/) ?? readdirSync('.').filter((name) => /^release-please-config(?:\.[a-z0-9-]+)?\.json$/.test(name));
const components = configs.flatMap((name) => Object.values(readJson(name).packages).map((entry) => entry.component));
if (new Set(components).size !== components.length) fail('Duplicate release components');
for (const target of result.filter((entry) => entry.publish.automatic)) {
  if (!components.includes(target.id)) fail(`${target.id}: automatic publishing requires a release configuration`);
}
console.log(JSON.stringify(result));
