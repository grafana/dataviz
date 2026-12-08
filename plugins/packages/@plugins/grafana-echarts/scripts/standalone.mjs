import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const [operation, selector, ...args] = process.argv.slice(2);
const targets = JSON.parse(readFileSync(new URL('../plugin-ci.json', import.meta.url), 'utf8')).targets;
const target = targets.find(
  (entry) => entry.standalone && (entry.id === selector || entry.standalone.key === selector)
);
if (
  !['build', 'package', 'archive', 'server'].includes(operation) ||
  !target ||
  (!['build', 'server'].includes(operation) && args.length)
) {
  throw new Error(
    'Usage: standalone.mjs <build|package|archive|server> <target-id-or-key> [webpack arguments for build]'
  );
}
function run(command, arguments_) {
  const result = spawnSync(command, arguments_, { cwd: root, stdio: 'inherit' });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
if (operation === 'server') {
  const server = target.standalone.server;
  if (
    !server ||
    !/^docker-compose-[a-z0-9-]+\.yaml$/.test(server.compose) ||
    !Number.isInteger(server.port) ||
    server.port < 1 ||
    server.port > 65535
  ) {
    throw new Error('Target has no valid standalone server configuration');
  }
  readFileSync(new URL(`../${server.compose}`, import.meta.url));
  const port = process.env.GRAFANA_PORT || String(server.port);
  process.env.GRAFANA_PORT = port;
  process.env.COMPOSE_PROJECT_NAME =
    process.env.GRAFANA_CONTAINER_NAME || `grafana-echarts-panel-${target.standalone.key}-${port}`;
  run('docker', ['compose', '-f', server.compose, 'up', '--build', ...args]);
} else if (operation !== 'archive') {
  run('pnpm', [
    'exec',
    'webpack',
    '-c',
    './webpack.config.ts',
    '--env',
    'production',
    ...args,
    '--env',
    `standalone=${target.id}`,
  ]);
}
if (operation === 'package' || operation === 'archive') {
  run(process.execPath, [fileURLToPath(new URL('./package-panel.mjs', import.meta.url)), target.id]);
}
