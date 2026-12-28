// The checked-in specs against the options builder of each panel. To write the files again:
// UPDATE_PANEL_SPECS=1 pnpm exec jest src/spec/panelSpec.test.ts
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { PanelPlugin } from '@grafana/data';
// https://ajv.js.org/json-schema.html#draft-2020-12
import Ajv2020 from 'ajv/dist/2020';
import { plugin as stat } from 'modules/stat/module';
import { COMMON_FILE, COMMON_SPEC } from './commonSpec';
import { PANELS, panelSpec } from './panelSpec';

const STAT = 'grafana-echartsstat-panel';
const readJson = (file: string) => JSON.parse(readFileSync(join(__dirname, file), 'utf8'));

const SPECS = [
  { file: COMMON_FILE, spec: COMMON_SPEC },
  ...PANELS.map((panel) => ({ file: `${panel.manifest.id}.json`, spec: panelSpec(panel) })),
];

if (process.env.UPDATE_PANEL_SPECS) {
  SPECS.forEach(({ file, spec }) => writeFileSync(join(__dirname, file), JSON.stringify(spec)));
  // `pnpm run format` checks the files.
  execFileSync('pnpm', ['exec', 'prettier', '--write', ...SPECS.map(({ file }) => join(__dirname, file))]);
}

/** The errors of a panel object against the checked-in spec of the stat panel, as `<path> <keyword>`. */
function statErrors(panel: object) {
  const ajv = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true });
  ajv.addKeyword('x-panel');
  // https://ajv.js.org/guide/combining-schemas.html
  ajv.addSchema(readJson(COMMON_FILE));
  const validate = ajv.compile(readJson(`${STAT}.json`));
  validate(panel);
  return (
    (validate.errors ?? [])
      // An `if` error says only that a `then` failed. The error of the `then` has the cause.
      .filter((error) => error.keyword !== 'if')
      .map((error) => `${error.instancePath} ${error.keyword}`)
  );
}

describe('panelSpec', () => {
  it.each(SPECS)('gives the checked-in $file', ({ file, spec }) => {
    // As JSON: the default of the first step of `thresholds` is `-Infinity`, which is `null` in the file.
    expect(readJson(file)).toEqual(JSON.parse(JSON.stringify(spec)));
  });

  it('names a registered option that has no schema', () => {
    const plugin = new PanelPlugin(null).setPanelOptions((builder) =>
      builder.addCustomEditor({ id: 'new', path: 'new.option', name: 'New', editor: () => null })
    );
    const manifest = { id: 'test-panel', name: 'Test', dependencies: { grafanaDependency: '>=13.1.0' } };
    expect(() => panelSpec({ plugin, manifest })).toThrow(/test-panel: .* for new\.option$/);
  });
});

describe('the spec of the stat panel', () => {
  it('accepts each stat panel of the provisioned dashboard', () => {
    const { panels } = readJson('../../provisioning/dashboards/stat/stat-basics.json');
    const stats = panels.filter((panel: { type: string }) => panel.type === STAT);
    expect(stats.length).toBeGreaterThan(0);
    expect(stats.flatMap(statErrors)).toEqual([]);
  });

  it('accepts a new panel, with the default of each option', () => {
    const panel = { type: STAT, options: stat.defaults, fieldConfig: stat.fieldConfigDefaults };
    expect(panel.options).toHaveProperty('graphMode', 'area');
    expect(statErrors(JSON.parse(JSON.stringify(panel)))).toEqual([]);
  });

  it.each([
    ['an option that a suggestion saves', { options: { seriesType: 'stat' } }],
    [
      'a color mode that the Renderer does not support',
      {
        fieldConfig: {
          defaults: { color: { mode: 'gradient', fixedColor: 'blue', gradientColorTo: 'red', reverse: true } },
        },
      },
    ],
    [
      'a threshold from a dashboard variable',
      {
        fieldConfig: {
          defaults: { thresholds: { mode: 'absolute', steps: [{ value: 80, color: 'red', valueExpr: '$limit' }] } },
        },
      },
    ],
    [
      'a base threshold that the dashboard API returns with no value',
      {
        fieldConfig: {
          defaults: { thresholds: { mode: 'absolute', steps: [{ color: 'green' }, { value: 80, color: 'red' }] } },
        },
      },
    ],
    [
      'a range mapping that the dashboard API returns with no open end',
      { fieldConfig: { defaults: { mappings: [{ type: 'range', options: { to: -5, result: { text: 'Low' } } }] } } },
    ],
    [
      'a field option from a dashboard variable',
      { fieldConfig: { defaults: { min: 0, varMappings: { min: '$min' } } } },
    ],
    ['a field option with no value', { fieldConfig: { defaults: { min: null, max: null, decimals: null } } }],
    ['the other keys of a panel', { title: 'CPU', gridPos: { x: 0, y: 0, w: 12, h: 8 }, targets: [{ refId: 'A' }] }],
    [
      'an override',
      {
        fieldConfig: {
          overrides: [{ matcher: { id: 'byName', options: 'A' }, properties: [{ id: 'unit', value: 'short' }] }],
        },
      },
    ],
  ])('accepts %s', (_, panel) => {
    expect(statErrors({ type: STAT, ...panel })).toEqual([]);
  });

  it.each([
    ['a panel of another type', { type: 'stat' }, '/type const'],
    ['a wrong option name', { options: { colourMode: 'value' } }, '/options additionalProperties'],
    ['a wrong nested name', { options: { text: { size: 12 } } }, '/options/text additionalProperties'],
    ['a value that is not permitted', { options: { colorMode: 'red' } }, '/options/colorMode enum'],
    ['a wrong reducer', { options: { reduceOptions: { calcs: ['avg'] } } }, '/options/reduceOptions/calcs/0 enum'],
    [
      'a wrong color mode',
      { fieldConfig: { defaults: { color: { mode: 'palete-classic' } } } },
      '/fieldConfig/defaults/color/mode enum',
    ],
    ['a number above the limit', { options: { text: { titleSize: 201 } } }, '/options/text/titleSize maximum'],
    [
      'a wrong field option',
      { fieldConfig: { defaults: { units: 'short' } } },
      '/fieldConfig/defaults additionalProperties',
    ],
    [
      'a wrong name in a value mapping',
      { fieldConfig: { defaults: { mappings: [{ type: 'value', options: { '9': { txt: 'Critical' } } }] } } },
      '/fieldConfig/defaults/mappings/0/options/9 additionalProperties',
    ],
    [
      'a wrong type of value mapping',
      { fieldConfig: { defaults: { mappings: [{ type: 'valu', options: {} }] } } },
      '/fieldConfig/defaults/mappings/0/type enum',
    ],
    [
      'an override with no matcher',
      { fieldConfig: { overrides: [{ properties: [] }] } },
      '/fieldConfig/overrides/0 required',
    ],
  ])('rejects %s', (_, panel, error) => {
    expect(statErrors({ type: STAT, ...panel })).toEqual([error]);
  });
});
