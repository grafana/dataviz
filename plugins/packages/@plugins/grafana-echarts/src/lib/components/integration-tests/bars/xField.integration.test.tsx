import { type DataFrame, FieldType, toDataFrame } from '@grafana/data';
import { drawnTexts, renderBars } from 'test/barCanvas';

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
});
