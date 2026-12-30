// Local development only. Serve a fixed asset list.

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import webpack from 'webpack';

import { root } from './editor/schema.ts';

const tsxFile = /\.tsx$/;
const dependencies = /node_modules/;
const port = Number(process.env.PORT || 4176);
const read = (path: string) => readFileSync(new URL(path, import.meta.url));

// Reuse the sandbox's TableNG loaders, icon resolution and Monaco exclusion.
const require = createRequire(import.meta.url);
require('ts-node').register({
  transpileOnly: true,
  skipProject: true,
  compilerOptions: { module: 'commonjs', target: 'es2022', esModuleInterop: true },
});
// Playground controls use icons outside the renderer manifest.
const controlIcons = Object.fromEntries(
  ['check', 'exclamation-circle', 'external-link-alt'].map((name) => {
    const url = new URL(`./dist/public/img/icons/unicons/${name}.svg`, import.meta.resolve('@grafana/ui/package.json'));
    return [`unicons/${name}`, readFileSync(url, 'utf8')];
  })
);
const harness = require('../../../@plugins/grafana-echarts/webpack.renderer-harness.config.ts').default();

async function buildEditor() {
  const path = mkdtempSync(join(tmpdir(), 'renderer-playground-'));
  try {
    await new Promise<void>((resolve, reject) => {
      webpack(
        {
          ...harness,
          module: {
            rules: [
              ...harness.module.rules,
              {
                test: tsxFile,
                exclude: dependencies,
                use: {
                  loader: 'swc-loader',
                  options: {
                    jsc: {
                      parser: { syntax: 'typescript', tsx: true },
                      transform: { react: { runtime: 'automatic' } },
                    },
                  },
                },
              },
            ],
          },
          mode: 'development',
          devtool: false,
          entry: fileURLToPath(new URL('app.tsx', import.meta.url)),
          output: { ...harness.output, path, filename: 'app.js' },
          experiments: { outputModule: true },
          externalsType: 'module',
          externals: { '@grafana/viz-renderer/standalone': './standalone.js' },
          plugins: [
            ...harness.plugins,
            new webpack.DefinePlugin({ SCHEMA: JSON.stringify(root), CONTROL_ICONS: JSON.stringify(controlIcons) }),
          ],
        },
        (error, stats) => {
          if (error || !stats || stats.hasErrors()) {
            reject(error || new Error(stats?.toString({ all: false, errors: true })));
          } else {
            resolve();
          }
        }
      );
    });
    return readFileSync(join(path, 'app.js'));
  } finally {
    rmSync(path, { recursive: true, force: true });
  }
}

const assets = new Map<string, [string, Buffer]>([
  ['/', ['text/html', read('index.html')]],
  ['/logo.svg', ['image/svg+xml', read('assets/logo.svg')]],
  ['/style.css', ['text/css', read('assets/style.css')]],
  [
    '/inter.woff2',
    [
      'font/woff2',
      readFileSync(new URL(import.meta.resolve('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'))),
    ],
  ],
  ['/standalone.js', ['text/javascript', read(import.meta.resolve('@grafana/viz-renderer/standalone'))]],
  ['/app.js', ['text/javascript', await buildEditor()]],
]);

http
  .createServer((req, res) => {
    if (
      ![`localhost:${port}`, `127.0.0.1:${port}`].includes(req.headers.host ?? '') ||
      req.method !== 'GET' ||
      req.headers['sec-fetch-site'] === 'cross-site'
    ) {
      return res.writeHead(403).end();
    }
    res.setHeader('Cache-Control', 'no-store');
    const item = assets.get(req.url?.split('?')[0] ?? '');
    if (!item) {
      return res.writeHead(404).end();
    }
    res.writeHead(200, { 'Content-Type': `${item[0]}; charset=utf-8` }).end(item[1]);
  })
  .listen(port, '127.0.0.1', () => console.info(`http://127.0.0.1:${port}`));
