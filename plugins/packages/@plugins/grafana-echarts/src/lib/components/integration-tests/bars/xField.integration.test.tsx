import { type DataFrame, FieldType, toDataFrame } from '@grafana/data';
import { getPaletteColorByIndex } from 'lib/echarts/style';
import { barRects, drawnTexts, fills, renderBars, rgbOf } from 'test/barCanvas';
import { theme } from 'test/panel';

/** The fill of a bar in classic palette slot `index`. */
const paletteFill = (index: number) => `rgba(${rgbOf(getPaletteColorByIndex(index, theme))}, 0.8)`;

// "X Axis" (core Bar chart `xField`): the named field gives the categories of the x-axis.
// Core: utils.ts `prepSeries`.

const frame = (): DataFrame =>
  toDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: [1783137600000, 1783141200000, 1783144800000] },
      { name: 'region', type: FieldType.string, values: ['North', 'South', 'East'] },
      { name: 'city', type: FieldType.string, values: ['Oslo', 'Rome', 'Riga'] },
      { name: 'rank', type: FieldType.number, values: [101, 102, 103] },
      { name: 'Sales', type: FieldType.number, values: [40, 25, 33] },
    ],
  });

/** The texts drawn on the axis and grid layers. */
const axisTexts = async (...args: Parameters<typeof renderBars>) => {
  const { axis, grid } = await renderBars(...args);
  return [...drawnTexts(axis), ...drawnTexts(grid)].map(({ text }) => text);
};

describe('bar "X Axis" field', () => {
  it('draws the categories of the named string field, not the time axis', async () => {
    const texts = await axisTexts([frame()], { xField: 'city' });
    expect(texts).toEqual(expect.arrayContaining(['Oslo', 'Rome', 'Riga']));
    expect(texts).not.toContain('North');
  });

  it('draws a number field as categories, and not as a series', async () => {
    const texts = await axisTexts([frame()], { xField: 'rank' });
    expect(texts).toEqual(expect.arrayContaining(['101', '102', '103']));
    const { series } = await renderBars([frame()], { xField: 'rank' });
    const plain = await renderBars([frame()], { xField: 'city' });
    // `rank` draws bars only when it is a value field.
    expect(series.filter(({ type }) => type === 'rect').length).toBeLessThan(
      plain.series.filter(({ type }) => type === 'rect').length
    );
  });

  it('keeps the default x-axis when no field has the name', async () => {
    expect(await axisTexts([frame()], { xField: 'missing' })).toEqual(await axisTexts([frame()]));
  });

  it('finds the field by its display name', async () => {
    const named = frame();
    named.fields[2].config = { displayName: 'Town' };
    expect(await axisTexts([named], { xField: 'Town' })).toEqual(expect.arrayContaining(['Oslo', 'Rome', 'Riga']));
  });

  it('applies only when a series is a bar: a line panel keeps the time axis', async () => {
    const line = { seriesType: 'line' } as const;
    expect(await axisTexts([frame()], { ...line, xField: 'city' })).toEqual(await axisTexts([frame()], line));
  });

  it('joins several time frames first, as core, so each frame keeps its series', async () => {
    const time = { name: 'time', type: FieldType.time, values: [1783137600000, 1783141200000, 1783144800000] };
    const a = toDataFrame({
      refId: 'A',
      fields: [
        time,
        { name: 'city', type: FieldType.string, values: ['Oslo', 'Rome', 'Riga'] },
        { name: 'Sales', type: FieldType.number, values: [40, 25, 33] },
      ],
    });
    const b = toDataFrame({ refId: 'B', fields: [time, { name: 'Cost', type: FieldType.number, values: [4, 2, 3] }] });
    const { axis, grid, series } = await renderBars([a, b], { xField: 'city' });
    expect([...drawnTexts(axis), ...drawnTexts(grid)].map(({ text }) => text)).toEqual(
      expect.arrayContaining(['Oslo', 'Rome', 'Riga'])
    );
    // Sales and Cost: 3 bars each.
    expect(barRects(series)).toHaveLength(6);
    expect(fills(series)).toEqual(new Set([paletteFill(0), paletteFill(1)]));
  });

  it('gives each series its palette color when the field is a time field, with short time labels', async () => {
    const { axis, grid, series } = await renderBars([frame()], { xField: 'time' });
    // `rank` and `Sales`: the time field takes no palette slot.
    expect(fills(series)).toEqual(new Set([paletteFill(0), paletteFill(1)]));
    // Rows one hour apart: the hour format of `systemDateFormats.interval`, as core.
    const labels = [...drawnTexts(axis), ...drawnTexts(grid)].filter(({ text }) => /^\d\d\/\d\d \d\d:\d\d$/.test(text));
    expect(labels).toHaveLength(3);
  });
});
