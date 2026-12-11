import { type RenderHandle } from '@grafana/viz-contract/renderer-api';
import { act, waitFor } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import { FIXTURES_DIR, fixtureSets, fixtureSpec, fixtureState } from 'test/rendererFixtures';
import { render } from './index';

const handles: RenderHandle[] = [];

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
});
