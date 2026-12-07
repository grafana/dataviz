// stdin is the validated catalog target list. Selection never becomes shell code.
import { appendFileSync, readFileSync } from 'node:fs';
const targets = JSON.parse(readFileSync(0, 'utf8'));
const target = targets.find((entry) => entry.id === process.env.PLUGIN || entry.publish.name === process.env.PLUGIN);
if (!target) throw new Error(`Unknown publishing target: ${process.env.PLUGIN}`);
if (!target.publish.environments.includes(process.env.ENVIRONMENT)) throw new Error('Environment is not enabled for this plugin');
appendFileSync(process.env.GITHUB_OUTPUT, [
  `directory=${target.publish.directory}`,
  `name=${target.publish.name}`,
  `provisioned=${target.publish.provisioned}`,
].join('\n') + '\n');
