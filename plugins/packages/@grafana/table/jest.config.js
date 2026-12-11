// Force timezone to UTC so tests behave the same regardless of local timezone.
process.env.TZ = 'UTC';

// `export default`, not `module.exports`: the package is an ES module (`"type": "module"`).
export default {
  moduleNameMapper: {
    // TableNG imports the style sheet of @grafana/react-data-grid.
    '\\.css$': 'identity-obj-proxy',
    '^uwrap$': '<rootDir>/jest/mocks/uwrap.js',
  },
  setupFiles: ['<rootDir>/jest-setup.js'],
  testEnvironment: 'jest-environment-jsdom',
  testMatch: ['<rootDir>/src/**/*.test.{ts,tsx}'],
  transform: {
    '^.+\\.(t|j)sx?$': [
      '@swc/jest',
      {
        sourceMaps: 'inline',
        jsc: {
          parser: { syntax: 'typescript', tsx: true, dynamicImport: true },
          transform: { react: { runtime: 'automatic' } },
        },
      },
    ],
  },
  // @grafana/ui has many dependencies that ship ESM only, so transform all of node_modules and keep no list of names.
  transformIgnorePatterns: [],
  watchPathIgnorePatterns: ['<rootDir>/node_modules', '<rootDir>/dist'],
};
