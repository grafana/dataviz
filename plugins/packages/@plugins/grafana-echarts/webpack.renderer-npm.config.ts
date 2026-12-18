import path from 'path';
import type { Configuration } from 'webpack';

import harness from './webpack.renderer-harness.config';

// Use the same Grafana UI modules and icon cache as the offline app.
const config = (): Configuration => {
  const base = harness();
  return {
    ...base,
    entry: './scripts/renderer-standalone.mjs',
    experiments: { outputModule: true },
    output: {
      ...base.output,
      path: path.resolve(process.cwd(), 'dist-renderer-npm'),
      filename: 'standalone.js',
      library: { type: 'module' },
    },
  };
};

export default config;
