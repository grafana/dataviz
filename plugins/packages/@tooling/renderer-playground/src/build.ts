import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import webpack from 'webpack';

import { root } from './editor/schema.ts';

const tsxFile = /\.tsx$/;
const dependencies = /node_modules/;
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

// The CPU profiles that `pnpm run e2e:profile` of grafana-echarts recorded. Without them, the playground has no profiles.
export const profilesDir = process.env.PROFILES_DIR || 'profiles';
export const profiles = existsSync(profilesDir)
  ? readdirSync(profilesDir)
      .filter((file) => file.endsWith('.json'))
      .sort()
  : [];

export async function build(path: string, mode: 'development' | 'production') {
  mkdirSync(path, { recursive: true });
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
        mode,
        devtool: false,
        entry: fileURLToPath(new URL('app.tsx', import.meta.url)),
        output: { ...harness.output, path, filename: 'app.js' },
        experiments: { outputModule: true },
        externalsType: 'module',
        externals: { '@grafana/viz-renderer/standalone': './standalone.js' },
        plugins: [
          ...harness.plugins,
          new webpack.DefinePlugin({
            SCHEMA: JSON.stringify(root),
            CONTROL_ICONS: JSON.stringify(controlIcons),
            PROFILES: JSON.stringify(profiles),
          }),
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
  for (const [file, source] of Object.entries({
    'index.html': './index.html',
    'logo.svg': './assets/logo.svg',
    'style.css': './assets/style.css',
    'inter.woff2': import.meta.resolve('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'),
    'standalone.js': import.meta.resolve('@grafana/viz-renderer/standalone'),
  })) {
    writeFileSync(join(path, file), read(source));
  }
}
