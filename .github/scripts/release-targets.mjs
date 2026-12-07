// The package registry is the source of release paths, versions, and impact rules.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const relative = (value) => typeof value === 'string' && value.length > 0 && !value.startsWith('/') && !value.split('/').includes('..');
export function releaseTargets(root = '.') {
  const packages = 'plugins/packages/@plugins';
  const result = [];
  for (const name of readdirSync(path.join(root, packages)).sort()) {
    const dir = `${packages}/${name}`;
    const file = path.join(root, dir, 'plugin-ci.json');
    if (!existsSync(file)) continue;
    const registry = readJson(file);
    for (const target of [...registry.targets ?? [], ...registry.releases ?? []]) {
      if (!target.release) continue;
      const release = target.release;
      if (!/^[a-z0-9][a-z0-9-]*$/.test(target.id) || result.some((entry) => entry.id === target.id)) throw new Error('Invalid or duplicate release ID');
      if (Object.keys(release).some((key) => !['version', 'changelog', 'paths', 'label'].includes(key))) throw new Error(`${target.id}: unknown release field`);
      if (release.label !== undefined && (typeof release.label !== 'string' || !release.label.trim())) throw new Error(`${target.id}: invalid label`);
      for (const key of ['version', 'changelog']) if (!relative(release[key])) throw new Error(`${target.id}: invalid ${key}`);
      for (const paths of [release.paths, registry.releaseShared ?? []]) {
        if (!Array.isArray(paths) || paths.some((value) => !relative(value))) throw new Error(`${target.id}: invalid release paths`);
      }
      const versionFile = path.posix.join(dir, release.version);
      const version = versionFile.endsWith('.json') ? readJson(path.join(root, versionFile)).version : readFileSync(path.join(root, versionFile), 'utf8').trim();
      if (!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(version)) throw new Error(`${target.id}: invalid release version`);
      result.push({ id: target.id, dir, release, version, versionFile, path: `.releases/${target.id}`,
        paths: release.paths.map((value) => path.posix.join(dir, value)),
        shared: (registry.releaseShared ?? []).map((value) => path.posix.join(dir, value)),
        changelog: path.posix.join(dir, release.changelog) });
    }
  }
  if (!result.length) throw new Error('No release targets');
  return result;
}
