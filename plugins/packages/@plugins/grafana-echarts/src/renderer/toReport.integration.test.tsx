import Ajv2020 from 'ajv/dist/2020';
import { type RenderHandle } from '@grafana/viz-contract/renderer-api';
import { act, waitFor } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import { FIXTURES_DIR, fixtureSets, fixtureSpec, fixtureState } from 'test/rendererFixtures';
import chartOptionLists from './chartOptions.json';
import { render } from './index';

const handles: RenderHandle[] = [];
const ajv = new Ajv2020({ strict: false });

function draw(spec: unknown) {
  const el = document.createElement('div');
  el.style.width = '600px';
  el.style.height = '300px';
  document.body.appendChild(el);
  const handle = render(el, spec, {});
  handles.push(handle);
  return { el, handle };
}

const waitForState = (el: HTMLElement, state: string) =>
  waitFor(() => expect(el.getAttribute('data-viz-state')).toBe(state));

afterEach(() => {
  handles.splice(0).forEach((handle) => handle.destroy());
  document.body.innerHTML = '';
});

/** The forms of the lines of `renderer.104` to `renderer.107`. The Renderer gives no pixels line. */
const FORMS = {
  options: /^Options: \{"options":\{.*\},"fieldConfig":\{.*\}\}$/,
  axis: /^Axis [xy]: (time, \S+Z to \S+Z|category, \d+ categories|(linear|log), \S+ to \S+, unit (null|".*"))$/,
  count: /^Series: \d+ shown, \d+ hidden$/,
  item: /^(shown|hidden) (#[0-9A-F]{6}|mixed) \d+ points: ".*"$/,
  more: /^… \d+ more not shown$/,
  legend: /^Legend: (shown|not shown)$/,
  plot: /^Plot: \d+x\d+$/,
};

/** Checks the order of `renderer.103` and the form of each line. */
function expectForms(report: string) {
  const lines = report.split('\n');
  expect(lines[0]).toMatch(FORMS.options);
  let i = 1;
  while (FORMS.axis.test(lines[i])) {
    i++;
  }
  expect(lines[i]).toMatch(FORMS.count);
  i++;
  while (FORMS.item.test(lines[i]) || FORMS.more.test(lines[i])) {
    i++;
  }
  expect(lines.slice(i)).toEqual([expect.stringMatching(FORMS.legend), expect.stringMatching(FORMS.plot)]);
}

describe('toReport', () => {
  // contract-rule: fixtures.48
  // contract-rule: renderer.102
  // contract-rule: renderer.105
  // contract-rule: renderer.106
  // contract-rule: renderer.109
  it('gives the lines of report.json for the report set, with no options, plot or pixels line', async () => {
    const { el, handle } = draw(fixtureSpec('report'));
    await waitForState(el, 'ready');
    const report = await handle.toReport();
    expect(report.endsWith('\n')).toBe(false);
    const want = JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, 'report', 'report.json'), 'utf8'));
    expect(report.split('\n').filter((line) => !/^(Options|Plot|Pixels): /.test(line))).toEqual(want);
  });

  // contract-rule: renderer.104
  it('gives the options that are not the default, after the defaults of the panel', async () => {
    const { el, handle } = draw(fixtureSpec('report'));
    await waitForState(el, 'ready');
    expect((await handle.toReport()).split('\n')[0]).toBe(
      'Options: {"options":{},"fieldConfig":{"unit":"reqps","min":0,"max":20}}'
    );
  });

  // contract-rule: delivery.38
  // contract-rule: renderer.103
  // contract-rule: renderer.107
  // contract-rule: renderer.108
  it.each(fixtureSets().filter((set) => fixtureState(set).state === 'ready'))(
    'gives the lines in the order and the forms of the contract for %s, with no pixels line',
    async (set) => {
      const { el, handle } = draw(fixtureSpec(set));
      await waitForState(el, 'ready');
      expectForms(await handle.toReport());
    }
  );

  it('marks an item that an override hides, and counts it', async () => {
    const spec = fixtureSpec('report') as { panel: { fieldConfig: { overrides: unknown[] } } };
    spec.panel.fieldConfig.overrides.push({
      matcher: { id: 'byFrameRefID', options: 'B' },
      properties: [{ id: 'custom.hideFrom', value: { viz: true, legend: false, tooltip: false } }],
    });
    const { el, handle } = draw(spec);
    await waitForState(el, 'ready');
    const lines = (await handle.toReport()).split('\n');
    expect(lines).toContain('Series: 2 shown, 1 hidden');
    expect(lines.find((line) => line.includes('hostile'))).toMatch(/^hidden #5794F2 3 points: /);
  });

  it('gives the items of a legend that the chart does not show (renderer.70)', async () => {
    const spec = fixtureSpec('report') as { panel: { options: Record<string, unknown> } };
    spec.panel.options.legend = { showLegend: false };
    const { el, handle } = draw(spec);
    await waitForState(el, 'ready');
    const lines = (await handle.toReport()).split('\n');
    expect(lines).toContain('Legend: not shown');
    expect(lines).toContain('Series: 3 shown, 0 hidden');
  });

  it('gives a line to the first maxReportSeries items only', async () => {
    const spec = fixtureSpec('report') as { data: { results: Record<string, { frames: unknown[] }> } };
    const [frame] = spec.data.results.A.frames;
    spec.data.results.A.frames = Array.from({ length: 12 }, (_, i) => {
      const copy = JSON.parse(JSON.stringify(frame));
      copy.schema.fields[1].config = { displayNameFromDS: `s${i}` };
      return copy;
    });
    const { el, handle } = draw(spec);
    await waitForState(el, 'ready');
    const lines = (await handle.toReport()).split('\n');
    expect(lines).toContain('Series: 14 shown, 0 hidden');
    expect(lines.filter((line) => /points: /.test(line))).toHaveLength(10);
    expect(lines).toContain('… 4 more not shown');
  });

  // contract-rule: renderer.110
  it('rejects in each state that is not ready, after destroy, and after an update that comes first', async () => {
    const first = draw(fixtureSpec('report'));
    await expect(first.handle.toReport()).rejects.toThrow();

    const noData = draw(fixtureSpec('no-data'));
    await waitForState(noData.el, 'no-data');
    await expect(noData.handle.toReport()).rejects.toThrow();

    const drawn = draw(fixtureSpec('report'));
    await waitForState(drawn.el, 'ready');
    const before = drawn.handle.toReport();
    act(() => drawn.handle.update(fixtureSpec('report')));
    await expect(before).rejects.toThrow();

    await waitForState(drawn.el, 'ready');
    act(() => drawn.handle.destroy());
    await expect(drawn.handle.toReport()).rejects.toThrow();
  });
  type Spec = {
    panel: {
      options: Record<string, unknown>;
      fieldConfig: { defaults: Record<string, unknown>; overrides: unknown[] };
    };
  };
  const specOf = (set: string) => {
    const spec = fixtureSpec(set) as Spec;
    spec.panel.options ??= {};
    spec.panel.fieldConfig ??= { defaults: {}, overrides: [] };
    return spec;
  };
  const byRefId = (refId: string, properties: Array<{ id: string; value: unknown }>) => ({
    matcher: { id: 'byFrameRefID', options: refId },
    properties,
  });
  const reportLines = async (spec: unknown) => {
    const { el, handle } = draw(spec);
    await waitForState(el, 'ready');
    return (await handle.toReport()).split('\n');
  };
  const unitsOf = (lines: string[], name: 'x' | 'y') =>
    lines.filter((line) => line.startsWith(`Axis ${name}: linear`)).map((line) => /unit (.*)$/.exec(line)?.[1]);

  // contract-rule: renderer.105
  it('gives each y axis the unit of its own series', async () => {
    const spec = specOf('report');
    spec.panel.fieldConfig.overrides.push(
      byRefId('A', [{ id: 'unit', value: 'reqps' }]),
      byRefId('B', [{ id: 'unit', value: 'bytes' }]),
      byRefId('C', [{ id: 'unit', value: 'ms' }])
    );
    expect(unitsOf(await reportLines(spec), 'y')).toEqual(['"reqps"', '"bytes"', '"ms"']);
  });

  it('gives the unit of the series on the axis when the first series is on the right axis', async () => {
    const spec = specOf('report');
    spec.panel.fieldConfig.overrides.push(
      byRefId('A', [
        { id: 'unit', value: 'bytes' },
        { id: 'custom.axisPlacement', value: 'right' },
      ])
    );
    const lines = await reportLines(spec);
    const axes = lines.filter((line) => line.startsWith('Axis y: linear'));
    expect(axes).toHaveLength(2);
    expect(unitsOf(lines, 'y')).toEqual(['"bytes"', '"reqps"']);
  });

  it('uses the literal display name of a byName override in the rendered report', async () => {
    const spec = specOf('report');
    spec.panel.fieldConfig.overrides.push({
      matcher: { id: 'byName', options: 'plain' },
      properties: [{ id: 'displayName', value: 'Request rate' }],
    });
    const lines = await reportLines(spec);
    expect(lines).toContainEqual(expect.stringMatching(/points: "Request rate"$/));
    expect(lines).not.toContainEqual(expect.stringMatching(/points: "plain"$/));
  });

  it('pairs the series and the items of the same name by their order', async () => {
    const spec = specOf('report');
    spec.panel.fieldConfig.overrides.push(
      byRefId('A', [
        { id: 'displayName', value: 'up' },
        { id: 'unit', value: 'reqps' },
        { id: 'color', value: { mode: 'fixed', fixedColor: '#112233' } },
      ]),
      byRefId('B', [
        { id: 'displayName', value: 'up' },
        { id: 'unit', value: 'ms' },
        { id: 'custom.axisPlacement', value: 'right' },
        { id: 'color', value: { mode: 'fixed', fixedColor: '#445566' } },
      ])
    );
    const lines = await reportLines(spec);
    expect(unitsOf(lines, 'y')).toEqual(['"reqps"', '"ms"']);
    expect(lines.filter((line) => line.endsWith(': "up"')).map((line) => line.split(' ')[1])).toEqual([
      '#112233',
      '#445566',
    ]);
  });

  it('gives the unit to the x axis of a horizontal bar chart', async () => {
    const spec = specOf('smoke-barchart');
    spec.panel.options.orientation = 'horizontal';
    spec.panel.fieldConfig.defaults.unit = 'reqps';
    const lines = await reportLines(spec);
    expect(unitsOf(lines, 'x')).toEqual(['"reqps"']);
    expect(lines.some((line) => line.startsWith('Axis y: category'))).toBe(true);
  });

  // contract-rule: renderer.106
  it('gives mixed to a bar series that draws its bars in more than one color', async () => {
    const spec = specOf('smoke-barchart');
    spec.panel.fieldConfig.defaults.color = { mode: 'thresholds' };
    spec.panel.fieldConfig.defaults.thresholds = {
      mode: 'absolute',
      steps: [
        { value: null, color: 'green' },
        { value: 40, color: 'red' },
      ],
    };
    expect((await reportLines(spec)).find((line) => line.endsWith(': "cpu"'))).toMatch(/^shown mixed /);
  });

  it('gives mixed to a candlestick series', async () => {
    const lines = await reportLines(specOf('smoke-candlestick'));
    expect(lines.filter((line) => FORMS.item.test(line))).toContainEqual(expect.stringMatching(/^shown mixed /));
  });

  it('gives a fixed color of the form #RGB as #RRGGBB', async () => {
    const spec = specOf('report');
    spec.panel.fieldConfig.overrides = [byRefId('A', [{ id: 'color', value: { mode: 'fixed', fixedColor: '#abc' } }])];
    expect(await reportLines(spec)).toContainEqual(expect.stringMatching(/^shown #AABBCC \d+ points: "plain"$/));
  });

  // contract-rule: renderer.104
  it('leaves out an option that is equal to its default with its keys in another order', async () => {
    const spec = specOf('report');
    spec.panel.fieldConfig.defaults.thresholds = {
      steps: [
        { color: 'green', value: null },
        { color: 'red', value: 80 },
      ],
      mode: 'absolute',
    };
    expect((await reportLines(spec))[0]).not.toContain('thresholds');
  });

  it.each(['smoke-state-timeline', 'smoke-status-history'])('gives the lanes of %s as categories', async (set) => {
    const lines = await reportLines(specOf(set));
    expect(lines).toContainEqual(expect.stringMatching(/^Axis y: category, [1-9]\d* categories$/));
    expect(lines.some((line) => line.startsWith('Axis y: linear'))).toBe(false);
  });

  it.each(['smoke-chord', 'smoke-nodeGraph', 'smoke-sankey', 'smoke-piechart', 'smoke-radar', 'smoke-treemap'])(
    'gives each item of %s at least one point',
    async (set) => {
      const items = (await reportLines(specOf(set))).filter((line) => FORMS.item.test(line));
      expect(items.length).toBeGreaterThan(0);
      items.forEach((line) => expect(line).not.toMatch(/ 0 points: /));
    }
  );

  // contract-rule: delivery.38
  it('gives maxReportSeries item lines and then the more line for prometheus-line', async () => {
    const lines = await reportLines(fixtureSpec('prometheus-line'));
    const items = lines.findIndex((line) => FORMS.item.test(line));
    expect(lines.slice(items, items + 10).every((line) => FORMS.item.test(line))).toBe(true);
    expect(lines[items + 10]).toMatch(FORMS.more);
  });

  it.each(fixtureSets().filter((set) => fixtureState(set).state === 'ready'))(
    'gives only option keys of chartOptions.json, each valid and not equal to its default, for %s',
    async (set) => {
      const { options, fieldConfig } = JSON.parse((await reportLines(fixtureSpec(set)))[0].slice('Options: '.length));
      const lists = Object.values(
        chartOptionLists as Record<
          string,
          Record<'options' | 'fieldConfig', Array<{ path: string; schema: object; default?: unknown }>>
        >
      );
      for (const [kind, values] of [
        ['options', options],
        ['fieldConfig', fieldConfig],
      ] as const) {
        for (const [key, value] of Object.entries(values as Record<string, unknown>)) {
          const found = lists.map((list) => list[kind].find((option) => option.path === key)).filter(Boolean);
          expect(found.length).toBeGreaterThan(0);
          found.forEach((option) => {
            expect(ajv.validate(option!.schema, value)).toBe(true);
            if ('default' in option!) {
              expect(value).not.toEqual(option!.default);
            }
          });
        }
      }
    }
  );

  it('rejects with error-all-queries-failed, and with update or destroy in the same task', async () => {
    const failed = draw(fixtureSpec('error-all-queries-failed'));
    await waitForState(failed.el, fixtureState('error-all-queries-failed').state);
    await expect(failed.handle.toReport()).rejects.toThrow();

    const updated = draw(fixtureSpec('report'));
    await waitForState(updated.el, 'ready');
    const beforeUpdate = updated.handle.toReport();
    updated.handle.update(fixtureSpec('report'));
    await expect(beforeUpdate).rejects.toThrow();

    const destroyed = draw(fixtureSpec('report'));
    await waitForState(destroyed.el, 'ready');
    const beforeDestroy = destroyed.handle.toReport();
    destroyed.handle.destroy();
    await expect(beforeDestroy).rejects.toThrow();
  });
});
