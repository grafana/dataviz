import { fixtureSpec, fixtureState } from 'test/rendererFixtures';
import { ADAPTERS } from './adapters';
import { allNotices, rendererNotices, toChartNotices } from './notices';
import { parseSpec } from './parseSpec';
import { preparePanel } from './toPanelProps';
import { type VizSpec } from './vizSpec';

const parse = (input: unknown): VizSpec => {
  const result = parseSpec(input);
  if (!result.ok) {
    throw new Error(result.error.message);
  }
  return result.spec;
};

const withUnit = (unit: unknown) => {
  const spec = fixtureSpec('smoke-timeseries');
  (spec.panel as Record<string, unknown>).fieldConfig = { defaults: { unit } };
  return parse(spec);
};

describe('rendererNotices', () => {
  // contract-rule: state.8
  it('gives one query-failed notice for each failed query, when another query has no error', () => {
    expect(rendererNotices(parse(fixtureSpec('partial-error')))).toEqual(fixtureState('partial-error').notices);
  });

  it('gives no notices for the smoke sets', () => {
    expect(rendererNotices(parse(fixtureSpec('smoke-timeseries')))).toEqual([]);
  });

  // contract-rule: state.9
  it('gives unit-unknown for a unit that is not a unit id, and nothing for an empty unit', () => {
    expect(rendererNotices(withUnit('foo'))).toEqual([
      { code: 'unit-unknown', message: 'Unit foo is not a Grafana unit. The values show with foo as a suffix.' },
    ]);
    expect(rendererNotices(withUnit('reqps'))).toEqual([]);
    expect(rendererNotices(withUnit(''))).toEqual([]);
    expect(rendererNotices(withUnit(3))).toEqual([]);
  });

  // contract-rule: state.11
  it('gives the geo notices for a geo panel only', () => {
    const adapterNotices = (set: string) => {
      const spec = fixtureSpec(set);
      (spec.panel as Record<string, unknown>).options = { basemap: { type: 'xyz', name: 'Tiles' } };
      const parsed = parse(spec);
      return preparePanel(parsed, ADAPTERS[parsed.panel.type]).notices;
    };
    expect(adapterNotices('smoke-geomap').map((notice) => notice.code)).toEqual(['geo-map-tiles']);
    expect(adapterNotices('smoke-timeseries')).toEqual([]);
  });

  // contract-rule: state.7
  it('puts the notices of the Renderer first, then of the adapter, then of the spec', () => {
    const app = { code: 'chart-changed', message: 'The XY chart does not fit the new data. The chart is now a pie.' };
    const cut = { code: 'series-truncated', message: '7 series are not shown. The first 50 series are drawn.' };
    const spec = { ...withUnit('foo'), notices: [app] };
    expect(allNotices(spec, [cut]).map((notice) => notice.code)).toEqual([
      'unit-unknown',
      'series-truncated',
      'chart-changed',
    ]);
  });
});

describe('toChartNotices', () => {
  it('shows a failed query and a cut as a warning, and the other notices as info', () => {
    expect(
      toChartNotices([
        { code: 'query-failed', message: 'a' },
        { code: 'series-truncated', message: 'b' },
        { code: 'unit-unknown', message: 'c' },
        { code: 'chart-changed', message: 'd' },
      ]).map((notice) => notice.severity)
    ).toEqual(['warning', 'warning', 'info', 'info']);
  });
});
