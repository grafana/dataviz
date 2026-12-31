// Generate the static GitHub dispatch choices from package metadata.
// --check verifies the committed workflow; otherwise update it.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const { targets } = JSON.parse(execFileSync('bash', ['.github/actions/discover-plugins/discover.sh', 'plugins/packages/@plugins'], { encoding: 'utf8' }));
const names = targets.filter((target) => target.publish).map((target) => target.publish.name);
const file = '.github/workflows/plugin-publish.yml';
const source = readFileSync(file, 'utf8');
const updated = source.replace(/(      plugin:\n[\s\S]*?        options:\n)[\s\S]*?(        default:)/, (_, start, end) => start + names.map((name) => `          - ${JSON.stringify(name)}\n`).join('') + end);
if (process.argv.includes('--check')) {
  if (source !== updated) throw new Error('Run node .github/scripts/sync-publish-inputs.mjs and commit the workflow');
} else writeFileSync(file, updated);
