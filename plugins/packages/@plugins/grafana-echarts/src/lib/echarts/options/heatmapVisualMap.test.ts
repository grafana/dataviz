import { getHeatmapColorAt } from 'lib/echarts/options/heatmapVisualMap';

describe('getHeatmapColorAt', () => {
  const visualMap = { min: 0, max: 10, inRange: { color: ['#000000', '#ffffff', 'rgba(255, 0, 0, 0.5)'] } };

  it('interpolates between the two color stops around the value', () => {
    expect(getHeatmapColorAt(visualMap, 0)).toBe('rgba(0, 0, 0, 1)');
    expect(getHeatmapColorAt(visualMap, 2.5)).toBe('rgba(128, 128, 128, 1)');
    expect(getHeatmapColorAt(visualMap, 7.5)).toBe('rgba(255, 128, 128, 0.75)');
  });

  it('keeps a value outside the range on the first or the last stop', () => {
    expect(getHeatmapColorAt(visualMap, -5)).toBe('rgba(0, 0, 0, 1)');
    expect(getHeatmapColorAt(visualMap, 50)).toBe('rgba(255, 0, 0, 0.5)');
  });

  it('gives no color when the scale has no stops or the value is not a number', () => {
    expect(getHeatmapColorAt({ min: 0, max: 10 }, 5)).toBeUndefined();
    expect(getHeatmapColorAt(visualMap, NaN)).toBeUndefined();
  });
});
