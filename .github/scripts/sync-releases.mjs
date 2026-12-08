// Generate Release Please inputs. Only reviewed impact records trigger a release.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { readJson, releaseTargets } from './release-targets.mjs';
const check = process.argv.includes('--check');
const update = (file, contents) => {
  if (existsSync(file) && readFileSync(file, 'utf8') === contents) return;
  if (check) throw new Error(`Generated release configuration is stale: ${file}`);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, contents);
};
const config = readJson('release-please-config.json');
config.packages = {};
const manifest = {};
for (const target of releaseTargets()) {
  const jsonVersion = target.versionFile.endsWith('.json');
  config.packages[target.path] = {
    'release-type': 'simple', component: target.id, 'package-name': target.id,
    'version-file': jsonVersion ? 'metadata/version.txt' : `/${target.versionFile}`,
    'changelog-path': `/${target.changelog}`,
    'bump-minor-pre-major': true,
    'exclude-paths': [`${target.path}/metadata`],
    ...(jsonVersion ? { 'extra-files': [{ type: 'json', path: `/${target.versionFile}`, jsonpath: '$.version' }] } : {}),
  };
  manifest[target.path] = target.version;
  if (jsonVersion) update(`${target.path}/metadata/version.txt`, `${target.version}\n`);
}
update('release-please-config.json', JSON.stringify(config, null, 2) + '\n');
update('.release-please-manifest.json', JSON.stringify(manifest, null, 2) + '\n');
