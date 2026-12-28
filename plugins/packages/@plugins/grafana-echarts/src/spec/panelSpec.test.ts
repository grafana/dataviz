// The checked-in specs against the options builder of each panel. To write the files again:
// UPDATE_PANEL_SPECS=1 pnpm exec jest src/spec/panelSpec.test.ts
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { PanelPlugin } from '@grafana/data';
// https://ajv.js.org/json-schema.html#draft-2020-12
import Ajv2020 from 'ajv/dist/2020';
import { plugin as stat } from 'modules/stat/module';
import { PANELS, panelSpec } from './panelSpec';

const STAT = 'grafana-echartsstat-panel';
const fileOf = (id: string) => join(__dirname, `${id}.json`);
const readJson = (file: string) => JSON.parse(readFileSync(file, 'utf8'));

if (process.env.UPDATE_PANEL_SPECS) {
  const files = PANELS.map((panel) => {
    const file = fileOf(panel.manifest.id);
    writeFileSync(file, JSON.stringify(panelSpec(panel)));
    return file;
  });
  // `pnpm run format` checks the files.
  execFileSync('pnpm', ['exec', 'prettier', '--write', ...files]);
}

/** The errors of a panel object against the checked-in spec of the stat panel, as `<path> <keyword>`. */
function statErrors(panel: object) {
  const ajv = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true });
  ajv.addKeyword('x-panel');
  const validate = ajv.compile(readJson(fileOf(STAT)));
  validate(panel);
  return (validate.errors ?? []).map((error) => `${error.instancePath} ${error.keyword}`);
}

describe('panelSpec', () => {
  it.each(PANELS)('gives the checked-in spec of $manifest.id', (panel) => {
    // As JSON: the default of the first step of `thresholds` is `-Infinity`, which is `null` in the file.
    expect(readJson(fileOf(panel.manifest.id))).toEqual(JSON.parse(JSON.stringify(panelSpec(panel))));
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
    const { panels } = readJson(join(__dirname, '../../provisioning/dashboards/stat/stat-basics.json'));
    const stats = panels.filter((panel: { type: string }) => panel.type === STAT);
    expect(stats).toHaveLength(40);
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
    ['a number above the limit', { options: { text: { titleSize: 201 } } }, '/options/text/titleSize maximum'],
    [
      'a wrong field option',
      { fieldConfig: { defaults: { units: 'short' } } },
      '/fieldConfig/defaults additionalProperties',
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
