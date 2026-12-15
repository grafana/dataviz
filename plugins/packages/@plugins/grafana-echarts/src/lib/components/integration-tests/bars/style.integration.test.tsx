import { FieldType, toDataFrame } from '@grafana/data';
import { StackingMode } from '@grafana/schema';
import {
  barRects,
  categoryFrame,
  countOf,
  type DrawnRect,
  fills,
  lineWidths,
  renderBars,
  rgbOf,
  strokes,
  timeFrame,
} from 'test/barCanvas';
import { theme } from 'test/panel';

// Bar style (core Bar chart "Fill opacity", "Line width", "Bar radius", group and
// bar width): an 80% fill with a solid 1 px border by default, the value-end
// corner radius on the top of a stack only, and core's default bar spacing.
// Core: panelcfg.gen.ts `defaultFieldConfig`, bars.ts `radius` and `distribute`.

const green = rgbOf(theme.visualization.getColorByName('green'));
const oneSeries = () => categoryFrame([{ name: 'A', values: [10, 20, 30, 40] }]);
const twoSeries = () =>
  categoryFrame([
    { name: 'A', values: [10, 20, 30, 40] },
    { name: 'B', values: [30, 20, 10, 40] },
  ]);

/** Rounded corners draw arcs; a square bar draws a plain `rect`. */
const roundedBars = async (...args: Parameters<typeof renderBars>) =>
  countOf((await renderBars(...args)).series, 'arc');

describe('bar style', () => {
  it('fills bars at 80% of the series color by default, as core', async () => {
    expect(fills((await renderBars([oneSeries()])).series)).toContain(`rgba(${green}, 0.8)`);
  });

  it('sets the fill with "Bar fill opacity"', async () => {
    expect(fills((await renderBars([oneSeries()], { barFillOpacity: 30 })).series)).toContain(`rgba(${green}, 0.3)`);
  });

  it('draws a solid border by default (1 px, the canvas default width), and the "Line width" border when set', async () => {
    const { series } = await renderBars([oneSeries()]);
    expect(countOf(series, 'stroke')).toBeGreaterThan(0);
    expect(strokes(series)).toContain(theme.visualization.getColorByName('green').toLowerCase());
    expect(lineWidths(series).has(3)).toBe(false);
    expect(lineWidths((await renderBars([oneSeries()], { lineWidth: 3 })).series)).toContain(3);
  });

  it('draws no border with "Line width" 0', async () => {
    expect(countOf((await renderBars([oneSeries()], { lineWidth: 0 })).series, 'stroke')).toBe(0);
  });

  it('rounds the bars with "Bar radius"', async () => {
    expect(await roundedBars([oneSeries()])).toBe(0);
    expect(await roundedBars([oneSeries()], { barRadius: 6 })).toBeGreaterThan(0);
  });

  it('rounds only the value end: half the corners of a square bar', async () => {
    // A bar with all four corners round draws twice the arcs of a value-end one.
    const valueEnd = await roundedBars([oneSeries()], { barRadius: 6 });
    expect(valueEnd % 4).toBe(0);
    expect(valueEnd / 4).toBe(2);
  });

  it('rounds only the top bar of a stack, as core', async () => {
    const unstacked = await roundedBars([twoSeries()], { barRadius: 6 });
    const stacked = await roundedBars([twoSeries()], { barRadius: 6, stacking: StackingMode.Normal });
    expect(stacked).toBe(unstacked / 2);
  });

  it('fills 97% of the category with one bar, and 70% with a group, as core', async () => {
    const single = barRects((await renderBars([oneSeries()])).series);
    const grouped = barRects((await renderBars([twoSeries()])).series);
    const band = single[1].x - single[0].x;
    expect(single[0].width / band).toBeCloseTo(0.97, 1);
    // Two bars of one group, and the gap between them, span 70% of the band.
    const [first, second] = [...grouped].sort((a, b) => a.x - b.x);
    expect((second.x + second.width - first.x) / band).toBeCloseTo(0.7, 1);
  });

  it('narrows the bars with "Bar width"', async () => {
    const [bar] = barRects((await renderBars([oneSeries()], { barWidth: 30 })).series);
    const [wide] = barRects((await renderBars([oneSeries()])).series);
    expect(bar.width).toBeLessThan(wide.width / 2);
  });

  // Core "Bar alignment" (#122), on a time axis.
  it.each([
    ['ends each bar at its time for Before', -1, [1, 2, 3], (bar: DrawnRect) => bar.x + bar.width],
    ['starts each bar at its time for After', 1, [1, 2, 3], (bar: DrawnRect) => bar.x],
    // One point has no gap: ECharts sizes its bar from the time range.
    ['starts the bar of a series with one point at its time for After', 1, [2], (bar: DrawnRect) => bar.x],
  ])('%s', async (_, barAlignment, hours, edge) => {
    const first = async (alignment?: number) => {
      const frame = timeFrame('A', hours, [10, 20, 30].slice(0, hours.length));
      frame.fields[1].config = { custom: { barAlignment: alignment } };
      return barRects((await renderBars([frame], { barWidth: 50 })).series)[0];
    };
    const center = await first();
    // The time of a bar is at the middle of the bar that has no alignment. ECharts moves a bar edge to a pixel.
    expect(Math.abs(edge(await first(barAlignment)) - (center.x + center.width / 2))).toBeLessThan(1);
  });

  it('keeps the bar width and the bar edges when series have different alignments', async () => {
    const frame = (alignments: number[]) =>
      toDataFrame({
        fields: [
          { name: 'time', type: FieldType.time, values: timeFrame('A', [1, 2, 3], []).fields[0].values },
          ...alignments.map((barAlignment, i) => ({
            name: `s${i}`,
            type: FieldType.number,
            values: [10 + i, 20 + i, 30 + i],
            config: { custom: { barAlignment } },
          })),
        ],
      });
    const [center] = barRects((await renderBars([frame([0])], { barWidth: 40 })).series);
    const time = center.x + center.width / 2;
    const rects = barRects((await renderBars([frame([-1, 1])], { barWidth: 40 })).series);
    const [before, after] = [rects[0], rects[3]];
    expect(Math.abs(before.width - center.width)).toBeLessThan(1);
    expect(Math.abs(before.x + before.width - time)).toBeLessThan(1);
    expect(Math.abs(after.x - time)).toBeLessThan(1);
  });
});

// Core Time series "Bar width factor" (#128): the factor of a field wins over the panel "Bar width".
describe('bar width factor of a field', () => {
  // The bars of one x axis with different widths have one left edge, so the field with a factor is on its own axis.
  it.each([
    ['first', [0.2, undefined]],
    ['last', [undefined, 0.2]],
  ])('draws each bar at the center of its time when the field with a factor is %s', async (_, factors) => {
    const frame = (barWidthFactors: Array<number | undefined>) =>
      toDataFrame({
        fields: [
          { name: 'time', type: FieldType.time, values: timeFrame('A', [1, 2, 3], []).fields[0].values },
          ...barWidthFactors.map((barWidthFactor, i) => ({
            name: `s${i}`,
            type: FieldType.number,
            values: [10 + i, 20 + i, 30 + i],
            config: { custom: { barWidthFactor } },
          })),
        ],
      });
    const [panel] = barRects((await renderBars([frame([undefined])], { barWidth: 80 })).series);
    const time = panel.x + panel.width / 2;
    const rects = barRects((await renderBars([frame(factors)], { barWidth: 80 })).series);
    // The two bars of the first time. The plot edge cuts the last bars, so an index does not find them.
    const [narrow, wide] = rects
      .filter((bar) => Math.abs(bar.x + bar.width / 2 - time) < panel.width)
      .sort((a, b) => a.width - b.width);
    expect(narrow.width / wide.width).toBeCloseTo(0.25, 1);
    expect(Math.abs(wide.width - panel.width)).toBeLessThan(1);
    expect(Math.abs(narrow.x + narrow.width / 2 - time)).toBeLessThan(1);
    expect(Math.abs(wide.x + wide.width / 2 - time)).toBeLessThan(1);
  });

  it('keeps the edge of an aligned bar at its time', async () => {
    const first = async (custom: Record<string, unknown>) => {
      const frame = timeFrame('A', [1, 2, 3], [10, 20, 30]);
      frame.fields[1].config = { custom };
      return barRects((await renderBars([frame], { barWidth: 80 })).series)[0];
    };
    const center = await first({});
    const after = await first({ barAlignment: 1, barWidthFactor: 0.2 });
    expect(Math.abs(after.x - (center.x + center.width / 2))).toBeLessThan(1);
    expect(after.width / center.width).toBeCloseTo(0.25, 1);
  });
});
