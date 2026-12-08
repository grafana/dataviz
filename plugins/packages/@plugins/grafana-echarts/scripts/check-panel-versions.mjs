#!/usr/bin/env node
// contract-rule: delivery.24. The `pluginVersion` of each panel in `chart-options.json` is the `info.version` of
// its built `plugin.json`.
// Usage: node scripts/check-panel-versions.mjs, after a plugin build (`pnpm run build` or `build:standalone relations`).
// The Renderer build does not build the plugins, so the `Plugin CI` workflow runs this check after each plugin
// build. See docs/renderer.md, Chart options.
import { builtPanelVersionProblems } from './renderer-chart-options.mjs';

const problems = builtPanelVersionProblems();
if (problems.length > 0) {
  console.error(`chart-options.json panels:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('The built plugin.json files have the panel versions of chart-options.json.');
