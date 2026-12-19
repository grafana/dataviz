import { createTheme } from '@grafana/data';
import { resolveSeriesValues } from 'lib/echarts/converters/cartesianValues';
import { type PanelOptions } from 'types';

const LONG_NO_VALUE = 'No data available for this category at all';

function makeSource(values: Array<number | null>) {
  return {
    isBar: true,
    stacked: false,
    values,
    rows: values.map((_, i) => i),
    color: '#ff0000',
    colorField: undefined,
    connected: undefined,
    xs: undefined,
    field: { name: 'Budget', type: 'number', config: {}, values },
    formatValue: (value: number) => ({ text: Number.isNaN(value) ? LONG_NO_VALUE : String(value) }),
  };
}

const layout = { plotLength: 400, bandCount: 4, horizontal: false, overlapBars: false };
const options = {} as PanelOptions;
const theme = createTheme();

function labelFontSize(values: Array<number | null>) {
  const sources = [makeSource(values)] as unknown as Parameters<typeof resolveSeriesValues>[0];
  return resolveSeriesValues(sources, layout as never, options, theme)[0].labelFontSize;
}

describe('resolveSeriesValues value label size', () => {
  it('does not shrink the labels for a NaN bar with a long "No value" text', () => {
    const withNull = labelFontSize([110, null, 130, 105]);
    const withNaN = labelFontSize([110, NaN, 130, 105]);

    expect(withNull).not.toBeNull();
    expect(withNaN).toBe(withNull);
  });
});
