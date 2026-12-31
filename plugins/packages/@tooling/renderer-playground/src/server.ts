// Local development only. Serve a fixed asset list.

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { build, profiles, profilesDir } from './build.ts';

const port = Number(process.env.PORT || 4176);
const pages = process.argv.includes('--pages');
const prefix = pages ? '/dataviz/playground/' : '/';
const path = pages ? 'dist/playground' : mkdtempSync(join(tmpdir(), 'renderer-playground-'));
const assets = new Map<string, [string, Buffer]>();
try {
  if (!pages) {
    await build(path, 'development');
  }
  for (const [file, type] of Object.entries({
    'index.html': 'text/html',
    'logo.svg': 'image/svg+xml',
    'style.css': 'text/css',
    'inter.woff2': 'font/woff2',
    'standalone.js': 'text/javascript',
    'app.js': 'text/javascript',
  })) {
    assets.set(file === 'index.html' ? prefix : prefix + file, [type, readFileSync(join(path, file))]);
  }
  for (const file of profiles) {
    assets.set(`${prefix}profiles/${file}`, ['application/json', readFileSync(join(profilesDir, file))]);
  }
} finally {
  if (!pages) {
    rmSync(path, { recursive: true, force: true });
  }
}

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
