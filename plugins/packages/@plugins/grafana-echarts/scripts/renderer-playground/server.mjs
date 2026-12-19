// Local development only. Serve a fixed asset list and a fixed TestData query.
import http from 'node:http';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import webpack from 'webpack';

import { root } from './schema.mjs';

const port = Number(process.env.PORT || 4176);
const grafana = process.env.GRAFANA_URL || 'http://127.0.0.1:3010';
const read = (path) => readFileSync(new URL(path, import.meta.url));

async function buildEditor() {
  const path = mkdtempSync(join(tmpdir(), 'renderer-playground-'));
  try {
    await new Promise((resolve, reject) => {
      webpack(
        {
          mode: 'development',
          devtool: false,
          entry: fileURLToPath(new URL('app.mjs', import.meta.url)),
          output: { path, filename: 'app.js' },
          experiments: { outputModule: true },
          externalsType: 'module',
          externals: { '@grafana/viz-renderer/standalone': './standalone.js' },
          plugins: [new webpack.DefinePlugin({ SCHEMA: JSON.stringify(root) })],
        },
        (error, stats) => {
          if (error || stats.hasErrors()) {
            reject(error || new Error(stats.toString({ all: false, errors: true })));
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

const assets = new Map([
  ['/', ['text/html', read('index.html')]],
  ['/style.css', ['text/css', read('style.css')]],
  [
    '/inter.woff2',
    [
      'font/woff2',
      readFileSync(new URL(import.meta.resolve('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'))),
    ],
  ],
  ['/standalone.js', ['text/javascript', read('../../dist-renderer-npm/standalone.js')]],
  ['/app.js', ['text/javascript', await buildEditor()]],
]);

async function request(path, body) {
  const res = await fetch(grafana + path, {
    signal: AbortSignal.timeout(6000),
    redirect: 'error',
    ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) {
    throw Error('Grafana returned HTTP ' + res.status);
  }
  return res.json();
}
async function live() {
  const ds = (await request('/api/datasources')).find(
    (d) => d.type === 'grafana-testdata-datasource' || d.type === 'testdata'
  );
  if (!ds) {
    throw Error('TestData datasource unavailable');
  }
  const to = Date.now(),
    from = to - 3600000;
  const queries = ['Checkout', 'Catalog', 'Search'].map((alias, i) => ({
    alias,
    refId: 'ABC'[i],
    datasource: { uid: ds.uid, type: ds.type },
    scenarioId: 'random_walk',
    seriesCount: 1,
    intervalMs: 30000,
    maxDataPoints: 120,
  }));
  const { results } = await request('/api/ds/query', { from: String(from), to: String(to), queries });
  const data = queries.map(({ refId, alias }) => {
    const f = results[refId]?.frames?.[0];
    if (!f) {
      throw Error('No TestData frame for ' + alias);
    }
    return {
      refId,
      length: f.data.values[0].length,
      fields: f.schema.fields.map((s, i) => ({ ...s, config: s.config || {}, values: f.data.values[i] })),
    };
  });
  return { timeRange: { from, to }, capturedAt: to, data };
}
http
  .createServer(async (req, res) => {
    if (
      !['localhost:' + port, '127.0.0.1:' + port].includes(req.headers.host) ||
      req.method !== 'GET' ||
      req.headers['sec-fetch-site'] === 'cross-site'
    ) {
      return res.writeHead(403).end();
    }
    res.setHeader('Cache-Control', 'no-store');
    try {
      const item = req.url === '/live' ? ['application/json', JSON.stringify(await live())] : assets.get(req.url);
      if (!item) {
        return res.writeHead(404).end();
      }
      res.writeHead(200, { 'Content-Type': item[0] + '; charset=utf-8' }).end(item[1]);
    } catch (e) {
      res.writeHead(502).end(e.message);
    }
  })
  .listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));
