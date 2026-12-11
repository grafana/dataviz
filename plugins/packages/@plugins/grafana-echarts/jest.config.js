// force timezone to UTC to allow tests to work regardless of local timezone
// generally used by snapshots, but can affect specific tests
process.env.TZ = 'UTC';

const path = require('path');
const baseConfig = require('./.config/jest.config');
const { grafanaESModules, nodeModulesToTransform } = require('./.config/jest/utils');

module.exports = {
  // Jest configuration provided by Grafana scaffolding
  ...baseConfig,
  moduleNameMapper: {
    ...baseConfig.moduleNameMapper,
    // The table of `@grafana/table` imports uwrap, which the Jest resolver cannot load. The stub is in that package.
    '^uwrap$': path.resolve(__dirname, '..', '..', '@grafana', 'table', 'jest', 'mocks', 'uwrap.js'),
  },
  // Jest must transform these ESM-only packages:
  // - echarts, zrender, tslib: the modular ECharts subpaths (echarts/core, /charts, ...).
  // - @react-hookz/web and its @ver0/deep-equal: dependencies of @grafana/ui 13.2.
  // - @grafana/react-data-grid: the grid of the table in `@grafana/table`.
  transformIgnorePatterns: [
    nodeModulesToTransform([
      ...grafanaESModules,
      'echarts',
      'zrender',
      'tslib',
      '@react-hookz/web',
      '@ver0/deep-equal',
      '@grafana/react-data-grid',
    ]),
  ],
  transform: {
    '^.+\\.(t|j)sx?$': [
      '@swc/jest',
      {
        // Emit inline source maps so Jest reports failures against the original
        // .ts/.tsx source instead of the SWC-compiled output. Mirrors the
        // scaffolded .config/jest.config.js, which this transform block replaces.
        sourceMaps: 'inline',
        jsc: {
          parser: {
            syntax: 'typescript',
            tsx: true,
            decorators: false,
            dynamicImport: true,
          },
          transform: {
            hidden: {
              jest: true,
            },
          },
        },
        module: {
          type: 'commonjs',
        },
      },
    ],
  },
};
