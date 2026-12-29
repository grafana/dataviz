import { createTheme, type DisplayProcessor } from '@grafana/data';
import { interpolateOranges, interpolateSpectral } from 'd3-scale-chromatic';
import { COLOR_SCHEMES, CORE_HEATMAP_SCHEMES, getCoreHeatmapColors } from './constants';
import {
  getHeatmapColorAt,
  getHeatmapColorGroup,
  getHeatmapColorScale,
  getHeatmapColorScaleLegend,
  getHeatmapVisualMap,
  type HeatmapVisualMapParams,
} from './heatmapVisualMap';

const dark = createTheme({ colors: { mode: 'dark' } });
const light = createTheme({ colors: { mode: 'light' } });
const formatDisplayValue: DisplayProcessor = (value) => ({ text: String(value), numeric: Number(value) });

const visualMap = (params: Partial<HeatmapVisualMapParams>) =>
  getHeatmapVisualMap({
    valueMin: 0,
    valueMax: 8,
    dimension: 2,
    theme: dark,
    seriesIndex: 0,
    formatDisplayValue,
    ...params,
  });

// The expected colors are the result of `quantizeScheme` of core Heatmap:
// https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/heatmap/palettes.ts
describe('getCoreHeatmapColors', () => {
  it('gives the default number of steps of core', () => {
    expect(getCoreHeatmapColors('Oranges', true)).toHaveLength(64);
  });

  it.each(Object.keys(CORE_HEATMAP_SCHEMES) as Array<keyof typeof CORE_HEATMAP_SCHEMES>)(
    'gives the colors of the d3 scheme %s',
    (scheme) => {
      const colors = getCoreHeatmapColors(scheme, true, 4);
      expect(colors).toHaveLength(4);
      expect(colors.every((color) => /^(#|rgb)/.test(color))).toBe(true);
    }
  );

  it('reverses a scheme in the theme in which core reverses it', () => {
    // `Oranges` is `dark`: the dark theme has the dark color for the low value.
    expect(getCoreHeatmapColors('Oranges', true, 2)).toEqual([interpolateOranges(1), interpolateOranges(0)]);
    expect(getCoreHeatmapColors('Oranges', false, 2)).toEqual([interpolateOranges(0), interpolateOranges(1)]);
    // `Spectral` is `always`.
    expect(getCoreHeatmapColors('Spectral', false, 3)).toEqual([1, 0.5, 0].map(interpolateSpectral));
  });

  it('reverses the colors again for `reverse`', () => {
    expect(getCoreHeatmapColors('Oranges', true, 5, true)).toEqual(getCoreHeatmapColors('Oranges', true, 5).reverse());
  });

  it('keeps the number of steps in the range of the core editor', () => {
    expect(getCoreHeatmapColors('Oranges', true, 1)).toHaveLength(2);
    expect(getCoreHeatmapColors('Oranges', true, 500)).toHaveLength(128);
  });
});

describe('getHeatmapVisualMap', () => {
  it('gives one piece of the same width for each step of a core scheme, highest value first', () => {
    const map = visualMap({ scheme: 'Oranges', color: { steps: 4 } });
    const colors = getCoreHeatmapColors('Oranges', true, 4);
    expect(map).toMatchObject({ type: 'piecewise', showLabel: false, selectedMode: false });
    expect(map).not.toHaveProperty('text');
    // `toEqual`: the end pieces must have no outer limit, or a value at the end of the range gets no color.
    expect('pieces' in map && map.pieces).toEqual([
      { gte: 6, color: colors[3] },
      { gte: 4, lt: 6, color: colors[2] },
      { gte: 2, lt: 4, color: colors[1] },
      { lt: 2, color: colors[0] },
    ]);
  });

  it('gives the pieces lowest value first for the bottom placement', () => {
    const map = visualMap({ scheme: 'Oranges', color: { steps: 2 }, placement: 'bottom' });
    expect(map).toMatchObject({ pieces: [{ lt: 4 }, { gte: 4 }], orient: 'horizontal' });
  });

  it('uses the fixed color range and the theme', () => {
    const map = visualMap({ scheme: 'Oranges', theme: light, color: { steps: 2, min: 10, max: 20, reverse: true } });
    expect(map).toMatchObject({
      pieces: [
        { gte: 15, color: interpolateOranges(0) },
        { lt: 15, color: interpolateOranges(1) },
      ],
    });
  });

  it('keeps a gradient continuous, and reverses it for `reverse`', () => {
    expect(visualMap({ scheme: 'blues', color: { steps: 4 } })).toMatchObject({
      type: 'continuous',
      inRange: { color: COLOR_SCHEMES.blues },
    });
    expect(visualMap({ scheme: 'blues', color: { reverse: true } })).toMatchObject({
      inRange: { color: [...COLOR_SCHEMES.blues].reverse() },
    });
  });

  it('keeps opacity mode continuous for a core scheme', () => {
    expect(visualMap({ scheme: 'Oranges', color: { mode: 'opacity' } }).type).toBe('continuous');
  });
});

describe('getHeatmapColorScaleLegend', () => {
  const plot = { plotWidth: 762, plotHeight: 322 };
  const scale = (params: Partial<HeatmapVisualMapParams>) =>
    getHeatmapColorScaleLegend({
      valueMin: 0,
      valueMax: 8,
      dimension: 2,
      theme: dark,
      seriesIndex: 0,
      formatDisplayValue,
      ...plot,
      ...params,
    });

  it('draws the steps of a core scheme as one bar of the core size, with the steps 1 px over each other', () => {
    expect(scale({ scheme: 'Oranges', color: { steps: 4 } }).visualMap).toMatchObject({
      orient: 'vertical',
      right: 41 - 8 - 9,
      top: 'middle',
      padding: 0,
      itemWidth: 9,
      itemHeight: (280 + 3) / 4,
      itemGap: -1,
    });
    expect(scale({ scheme: 'Oranges', color: { steps: 4 }, placement: 'bottom' }).visualMap).toMatchObject({
      orient: 'horizontal',
      left: 25,
      bottom: 26,
      itemWidth: (300 + 3) / 4,
      itemHeight: 9,
      itemGap: -1,
    });
  });

  it.each([0, 0.5, 280])('keeps the steps in order and the bar length for a bar of %d px', (length) => {
    const { visualMap } = scale({ scheme: 'Oranges', plotHeight: length + 20 });
    const steps = 'pieces' in visualMap ? (visualMap.pieces?.length ?? 0) : 0;
    const item = Number(visualMap.itemHeight);
    const gap = Number('itemGap' in visualMap && visualMap.itemGap);
    expect(item + gap).toBeGreaterThanOrEqual(0);
    expect(steps * item + (steps - 1) * gap).toBeCloseTo(length, 6);
  });

  it('places a continuous bar so that its handles stay in the color scale space', () => {
    const vertical = scale({ scheme: 'blues' }).visualMap;
    const horizontal = scale({ scheme: 'blues', placement: 'bottom' }).visualMap;
    expect(vertical).toMatchObject({ right: 41 - 8 - 9 - 1.9, top: 'middle', itemWidth: 9, itemHeight: 280 });
    expect(horizontal).toMatchObject({ left: 25 - 2.3, bottom: 26 - 1.9, itemWidth: 9, itemHeight: 300 });
  });

  it('hides the value labels of the handles and of the hover marker: the labels of the scale show the values', () => {
    const { visualMap } = scale({ scheme: 'blues' });
    const formatter = 'formatter' in visualMap ? visualMap.formatter : undefined;
    expect(typeof formatter === 'function' && formatter(4, 4)).toBe('');
  });

  it('gives the labels and the space of the color scale', () => {
    expect(scale({ scheme: 'Oranges' })).toMatchObject({ right: 41, bottom: 0, labels: { type: 'group' } });
    expect(scale({ scheme: 'Oranges', placement: 'bottom' })).toMatchObject({ right: 0, bottom: 45 });
    expect(scale({ scheme: 'Oranges', width: 120 })).toMatchObject({ right: 120, visualMap: { right: 120 - 17 } });
  });

  it('gives no labels, no space and no bar size when the color scale is hidden', () => {
    const hidden = scale({ scheme: 'Oranges', placement: 'none' });
    expect(hidden).toMatchObject({ right: 0, bottom: 0, visualMap: { show: false } });
    expect(hidden.labels).toBeUndefined();
    expect(hidden.visualMap).not.toHaveProperty('itemHeight');
  });

  const labelTexts = ({ labels }: ReturnType<typeof scale>) => {
    const children = (labels && 'children' in labels && labels.children) || [];
    return children.map((child) => ('style' in child && child.style && 'text' in child.style ? child.style.text : ''));
  };

  it('labels the fixed color range', () => {
    const texts = labelTexts(scale({ scheme: 'Oranges', color: { min: 10, max: 20 } }));
    expect([texts[0], texts[texts.length - 1]]).toEqual(['10', '20']);
  });

  it('labels a range of one value with that value, as core, and gives its colors a wider range', () => {
    const one = scale({ scheme: 'blues', valueMin: 7, valueMax: 7 });
    expect(labelTexts(one)).toEqual(['7', '7']);
    expect(one.visualMap).toMatchObject({ min: 7, max: 8 });
  });
});

describe('getHeatmapColorAt', () => {
  const continuous = {
    type: 'continuous' as const,
    min: 0,
    max: 10,
    inRange: { color: ['#000000', '#ffffff', 'rgba(255, 0, 0, 0.5)'] },
  };

  it('interpolates between the two color stops around the value', () => {
    expect(getHeatmapColorAt(continuous, 0)).toBe('rgba(0, 0, 0, 1)');
    expect(getHeatmapColorAt(continuous, 2.5)).toBe('rgba(128, 128, 128, 1)');
    expect(getHeatmapColorAt(continuous, 7.5)).toBe('rgba(255, 128, 128, 0.75)');
  });

  it('keeps a value outside the range on the first or the last stop', () => {
    expect(getHeatmapColorAt(continuous, -5)).toBe('rgba(0, 0, 0, 1)');
    expect(getHeatmapColorAt(continuous, 50)).toBe('rgba(255, 0, 0, 0.5)');
  });

  it('gives the color of the piece of the value on the scale of a core scheme', () => {
    // Four pieces of the width 2 from 0 to 8. The end pieces have no outer limit.
    const map = visualMap({ scheme: 'Oranges', color: { steps: 4 } });
    const colors = getCoreHeatmapColors('Oranges', true, 4);
    expect([-1, 0, 3, 4, 100].map((value) => getHeatmapColorAt(map, value))).toEqual([
      colors[0],
      colors[0],
      colors[1],
      colors[2],
      colors[3],
    ]);
  });

  it('gives no color when the scale has no stops or the value is not a number', () => {
    expect(getHeatmapColorAt({ type: 'continuous', min: 0, max: 10 }, 5)).toBeUndefined();
    expect(getHeatmapColorAt(continuous, NaN)).toBeUndefined();
  });
});

describe('getHeatmapColorScale', () => {
  const colorScale = (params: Partial<HeatmapVisualMapParams>) =>
    getHeatmapColorScale(visualMap(params), { valueMin: 0, valueMax: 8, ...params });

  it.each(['right', 'bottom', 'none'] as const)(
    'gives one band for each step of a core scheme, lowest value first, with the placement %s',
    (placement) => {
      const [low, high] = getCoreHeatmapColors('Oranges', true, 2);
      expect(colorScale({ scheme: 'Oranges', color: { steps: 2 }, placement })).toEqual({
        gradient: `linear-gradient(90deg, ${low} 0% 50%, ${high} 50% 100%)`,
        min: 0,
        max: 8,
      });
    }
  );

  it('gives the color stops of a gradient, in the sequence of the cells', () => {
    const stops = COLOR_SCHEMES.blues;
    expect(colorScale({ scheme: 'blues' }).gradient).toBe(`linear-gradient(90deg, ${stops.join(', ')})`);
    expect(colorScale({ scheme: 'blues', color: { reverse: true } }).gradient).toBe(
      `linear-gradient(90deg, ${[...stops].reverse().join(', ')})`
    );
  });

  it('has the range of the color scale of the chart', () => {
    expect(colorScale({ color: { min: 2, max: 5 } })).toMatchObject({ min: 2, max: 5 });
    expect(colorScale({ valueMin: 3, valueMax: 3 })).toMatchObject({ min: 3, max: 4 });
  });
});

describe('getHeatmapColorGroup', () => {
  it('gives one group to the values of one piece of a core scheme', () => {
    // Four pieces of the width 2 from 0 to 8. The end pieces have no outer limit.
    const map = visualMap({ scheme: 'Oranges', color: { steps: 4 } });
    const groups = [-1, 0, 1.9, 2, 3, 100].map((value) => getHeatmapColorGroup(map, value));
    expect(groups[0]).toBe(groups[1]);
    expect(groups[1]).toBe(groups[2]);
    expect(groups[3]).toBe(groups[4]);
    expect(new Set(groups).size).toBe(3);
    // Values of one group have one color.
    expect(getHeatmapColorAt(map, 0)).toBe(getHeatmapColorAt(map, 1.9));
  });

  it('gives 256 groups to the range of a continuous scale, and one group to each side out of the range', () => {
    const map = { type: 'continuous' as const, min: 0, max: 256 };
    expect([0, 0.9, 1, 255.5, 256].map((value) => getHeatmapColorGroup(map, value))).toEqual([0, 0, 1, 255, 255]);
    const [below, above] = [getHeatmapColorGroup(map, -1), getHeatmapColorGroup(map, 257)];
    expect(below).not.toBe(above);
    expect([below, above].every((group) => group < 0 || group > 255)).toBe(true);
  });

  it('gives one group to the cells with no value', () => {
    const map = { type: 'continuous' as const, min: 0, max: 10 };
    expect(getHeatmapColorGroup(map, null)).toBe(getHeatmapColorGroup(map, NaN));
    expect(getHeatmapColorGroup(map, null)).not.toBe(getHeatmapColorGroup(map, 0));
  });
});
