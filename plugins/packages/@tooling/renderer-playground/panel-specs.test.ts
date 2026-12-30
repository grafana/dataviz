import assert from 'node:assert/strict';
import { test } from 'node:test';

import Ajv from 'ajv/dist/2020.js';

import { panels, root } from './src/editor/schema.ts';
import { cases, config } from './src/examples/catalog.ts';

test('editor hints include panel options and shared field definitions', () => {
  const panel = root['grafana-echartscartesian-panel'].props!.panel.props!;
  assert.ok(panel.options.props!.seriesType.values!.includes('Auto'));
  const defaults = panel.fieldConfig.props!.defaults.props!;
  assert.ok(defaults.custom.props!.axisPlacement.values!.includes('left'));
  assert.ok(defaults.thresholds.props!.steps.items!.props!.value);
  assert.partialDeepStrictEqual(defaults.thresholds.initial, { mode: 'absolute' });
});

test('scenario options and overrides match their panel schemas', () => {
  // Each panel embeds its own schema with the same grafana-common.json ID.
  const validators = Object.fromEntries(
    Object.entries(panels).map(([id, spec]) => {
      const ajv = new Ajv({ strict: false, validateFormats: false });
      return [id, { ajv, validate: ajv.compile(spec) }];
    })
  );
  for (const [idx, scenario] of cases.entries()) {
    const { panel } = config(idx);
    const { ajv, validate } = validators[panel.type];
    assert.ok(validate(panel), `${scenario.label}: ${ajv.errorsText(validate.errors)}`);
  }
});
