import { defineConfig } from 'eslint/config';

import grafana from '@grafana/eslint-config/flat.js';

export default defineConfig({
  files: ['src/**/*.{ts,tsx}', 'e2e/**/*.ts', '*.ts'],
  extends: grafana,
  languageOptions: { parserOptions: { project: './tsconfig.json', tsconfigRootDir: import.meta.dirname } },
  rules: {
    'react/prop-types': 'off',
    'react/react-in-jsx-scope': 'off',
    '@typescript-eslint/no-deprecated': 'warn',
  },
});
