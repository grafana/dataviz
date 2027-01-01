import { AxisPlacement, ScaleDistribution, VizOrientation } from '@grafana/schema';
import { cleanup } from '@testing-library/react';
import { barRects, categoryFrame, drawnTexts, renderBars } from 'test/barCanvas';
import { X_TICK_LABEL_GAP } from 'lib/echarts/axes/xTickSpacing';
import { measureTextWidth } from 'lib/grafana/fitFontSize';
import { theme } from 'test/panel';

// Orientation (core Bar chart `orientation`): Auto turns the bars in a panel
// taller than wide, Horizontal and Vertical force it, and only a bar panel turns.
// Core: public/app/plugins/panel/barchart/BarChartPanel.tsx.

const frame = () => categoryFrame([{ name: 'A', values: [10, 20, 30, 40] }]);

const labelWidth = (text: string) =>
  measureTextWidth({ text, fontSize: 12, fontFamily: theme.typography.fontFamily }) ?? 0;

/** The byte tick labels of the value axis of horizontal bars, from left to right. */
const byteTicks = async (...args: Parameters<typeof renderBars>) =>
  drawnTexts((await renderBars(...args)).axis)
    .filter(({ text }) => /^[\d.]+ [kMG]?B$/.test(text))
    .sort((a, b) => a.x - b.x);

/** True when the longest bar is wider than tall. */
const isHorizontal = async (...args: Parameters<typeof renderBars>) => {
  const rects = barRects((await renderBars(...args)).series);
  const longest = rects.reduce((best, rect) => (rect.width * rect.height > best.width * best.height ? rect : best));
  return longest.width > longest.height;
};

describe('bar orientation', () => {
  it('turns Auto bars in a panel taller than wide', async () => {
    expect(await isHorizontal([frame()], { orientation: VizOrientation.Auto }, { width: 300, height: 600 })).toBe(true);
    expect(await isHorizontal([frame()], { orientation: VizOrientation.Auto }, { width: 600, height: 300 })).toBe(
      false
    );
  });

  it('forces the direction with Horizontal and Vertical', async () => {
    expect(await isHorizontal([frame()], { orientation: VizOrientation.Horizontal })).toBe(true);
    expect(await isHorizontal([frame()], { orientation: VizOrientation.Vertical }, { width: 300, height: 600 })).toBe(
      false
    );
  });

  it('draws the first category at the top of horizontal bars, as core', async () => {
    const { axis, grid } = await renderBars([frame()], { orientation: VizOrientation.Horizontal });
    const labels = [...drawnTexts(axis), ...drawnTexts(grid)].filter(({ text }) => /^Q\d$/.test(text));
    const top = labels.reduce((best, label) => (label.y < best.y ? label : best));
    expect(top.text).toBe('Q1');
  });

  it('draws the threshold lines across the value axis of horizontal bars', async () => {
    const withThresholds = categoryFrame([
      {
        name: 'A',
        values: [10, 20, 30, 40],
        config: {
          thresholds: {
            mode: 'absolute',
            steps: [
              { value: -Infinity, color: 'green' },
              { value: 25, color: 'red' },
            ],
          },
          custom: { thresholdsStyle: { mode: 'line' } },
        },
      },
    ]);
    // Mark lines paint on the grid layer.
    const { grid } = await renderBars([withThresholds], { orientation: VizOrientation.Horizontal });
    const red = theme.visualization.getColorByName('red').toLowerCase();
    // The red line runs from one point to another at the same x.
    const start = grid.findIndex((event) => event.type === 'strokeStyle' && event.props.value === red);
    const path = grid
      .slice(start)
      .filter((event) => event.type === 'moveTo' || event.type === 'lineTo')
      .slice(0, 2);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(Number(path[0].props.x)).toBeCloseTo(Number(path[1].props.x), 0);
    expect(Number(path[0].props.y)).not.toBeCloseTo(Number(path[1].props.y), 0);
  });

  it('keeps a category line chart upright', async () => {
    const { axis, grid } = await renderBars([frame()], { seriesType: 'line', orientation: VizOrientation.Horizontal });
    // The categories stay on one row along x.
    const labels = [...drawnTexts(axis), ...drawnTexts(grid)].filter(({ text }) => /^Q\d$/.test(text));
    expect(labels).toHaveLength(4);
    expect(new Set(labels.map(({ y }) => Math.round(y))).size).toBe(1);
  });

  // #1363
  it.each([
    { name: 'short names', width: 340, values: [1e9, 4e8, 2e8, 1e8] },
    { name: 'a range just above a tick', width: 340, values: [1.23e9, 4e8, 2e8, 1e8] },
    {
      name: 'long names',
      width: 340,
      values: [1.23e9, 4e8, 2e8, 1e8],
      labels: ['a long category name', 'b', 'c', 'd'],
    },
    { name: 'a wide panel', width: 600, values: [9.87e8, 4e8, 2e8, 1e8] },
    { name: 'a fixed Max far above the data', width: 340, values: [5, 4, 3, 2], max: 8e8 },
    {
      name: 'a wide name and a longer narrow name',
      width: 400,
      values: [1.23e9, 4e8, 2e8, 1e8],
      labels: ['WWWWWWWWWWWW', 'iiiiiiiiiiiiiiii', 'c', 'd'],
    },
  ])('keeps the byte labels of horizontal bars apart, from 0 B: $name', async ({ width, values, labels, max }) => {
    const bytes = categoryFrame([{ name: 'A', values, config: { unit: 'decbytes', max } }], labels);
    const { axis } = await renderBars(
      [bytes],
      { orientation: VizOrientation.Horizontal, showValues: 'never' },
      { width, height: 300 }
    );
    const ticks = drawnTexts(axis)
      .filter(({ text }) => /^[\d.]+ [kMG]?B$/.test(text))
      .sort((a, b) => a.x - b.x);
    const widthOf = (text: string) =>
      measureTextWidth({ text, fontSize: 12, fontFamily: theme.typography.fontFamily }) ?? 0;

    expect(ticks[0].text).toBe('0 B');
    expect(ticks.length).toBeGreaterThan(2);
    const steps = ticks.slice(1).map((tick, i) => tick.x - ticks[i].x);
    const last = ticks[ticks.length - 1];
    expect(last.x + widthOf(last.text) / 2).toBeLessThanOrEqual(width);
    // The labels are centered on their ticks, and no label is missing between two others.
    steps.forEach((step, i) => expect(step).toBeGreaterThan((widthOf(ticks[i].text) + widthOf(ticks[i + 1].text)) / 2));
    steps.forEach((step) => expect(step).toBeCloseTo(steps[0], 0));
  });

  // The last label makes the axis shorter, so the tick step must be for the shorter axis.
  it.each([
    { name: 'long names', values: [1.23e9, 4e8, 2e8, 1e8], labels: ['a long category name', 'b', 'c', 'd'] },
    { name: 'short names', values: [4.4e8, 4e8, 2e8, 1e8] },
  ])('keeps the tick label gap of horizontal bars at each width: $name', async ({ values, labels }) => {
    const bytes = categoryFrame([{ name: 'A', values, config: { unit: 'decbytes' } }], labels);
    for (const width of [220, 240, 340, 480, 620]) {
      const ticks = await byteTicks(
        [bytes],
        { orientation: VizOrientation.Horizontal, showValues: 'never' },
        { width, height: 300 }
      );
      cleanup();
      ticks.slice(1).forEach((tick, i) => {
        const gap = tick.x - ticks[i].x - (labelWidth(ticks[i].text) + labelWidth(tick.text)) / 2;
        expect({ width, gap: Math.max(gap, X_TICK_LABEL_GAP - 0.5) }).toEqual({ width, gap });
      });
    }
  });

  it('keeps the last tick label of horizontal bars in the space for the bar values', async () => {
    const bytes = categoryFrame([{ name: 'A', values: [9.7e8, 4e8, 2e8, 1e8], config: { unit: 'decbytes' } }]);
    const ticks = await byteTicks(
      [bytes],
      { orientation: VizOrientation.Horizontal, showValues: 'always' },
      { width: 340, height: 300 }
    );
    const last = ticks[ticks.length - 1];
    const rightSpace = 340 - (last.x + labelWidth(last.text) / 2);

    // Four times the font size is kept for the bar values. The label must not add its own space to it.
    expect(rightSpace).toBeGreaterThanOrEqual(0);
    expect(rightSpace).toBeLessThan(48);
  });

  it.each([ScaleDistribution.Log, ScaleDistribution.Symlog])(
    'keeps a wide last label of horizontal bars in the panel on a %s axis',
    async (type) => {
      const config = { unit: 'suffix: requests per second', custom: { scaleDistribution: { type, log: 10 } } };
      const wide = categoryFrame([{ name: 'A', values: [1000, 100, 10, 1], config }]);
      const { axis } = await renderBars(
        [wide],
        { orientation: VizOrientation.Horizontal, showValues: 'always' },
        { width: 800, height: 300 }
      );
      const ticks = drawnTexts(axis).filter(({ text }) => text.endsWith('requests per second'));
      const right = Math.max(...ticks.map(({ text, x }) => x + labelWidth(text) / 2));
      expect(ticks.length).toBeGreaterThan(1);
      expect(right).toBeLessThanOrEqual(800);
    }
  );

  it('keeps the tick label gap of horizontal bars with a wide lowest label', async () => {
    const config = { unit: 'suffix: requests', min: -1000 };
    const negative = categoryFrame([{ name: 'A', values: [950, 400, 200, 100], config }], ['a', 'b', 'c', 'd']);
    for (const width of [260, 360, 480, 620]) {
      const { axis } = await renderBars(
        [negative],
        { orientation: VizOrientation.Horizontal, showValues: 'never' },
        { width, height: 300 }
      );
      const ticks = drawnTexts(axis)
        .filter(({ text }) => text.endsWith('requests'))
        .sort((a, b) => a.x - b.x);
      cleanup();
      expect(ticks.length).toBeGreaterThan(1);
      const [first, last] = [ticks[0], ticks[ticks.length - 1]];
      expect(first.x - labelWidth(first.text) / 2).toBeGreaterThanOrEqual(0);
      expect(last.x + labelWidth(last.text) / 2).toBeLessThanOrEqual(width);
      ticks.slice(1).forEach((tick, i) => {
        const gap = tick.x - ticks[i].x - (labelWidth(ticks[i].text) + labelWidth(tick.text)) / 2;
        expect({ width, gap: Math.max(gap, X_TICK_LABEL_GAP - 0.5) }).toEqual({ width, gap });
      });
    }
  });

  it('keeps the tick label gap of horizontal bars on every axis of two units', async () => {
    // The wide last label of one unit makes the axis of the other unit shorter too.
    const two = categoryFrame([
      { name: 'A', values: [9.7e8, 4e8, 2e8, 1e8], config: { unit: 'decbytes' } },
      { name: 'B', values: [950, 400, 200, 100], config: { unit: 'suffix: requests per second' } },
    ]);
    for (const width of [300, 360, 420, 480, 540, 620]) {
      const ticks = await byteTicks(
        [two],
        { orientation: VizOrientation.Horizontal, showValues: 'never' },
        { width, height: 300 }
      );
      cleanup();
      expect(ticks.length).toBeGreaterThan(1);
      ticks.slice(1).forEach((tick, i) => {
        const gap = tick.x - ticks[i].x - (labelWidth(ticks[i].text) + labelWidth(tick.text)) / 2;
        expect({ width, gap: Math.max(gap, X_TICK_LABEL_GAP - 0.5) }).toEqual({ width, gap });
      });
    }
  });

  it.each([90, -90, 45])(
    'keeps a wide lowest label in the panel with category names at %i degrees',
    async (xTickRotate) => {
      const config = { unit: 'suffix: requests', min: -1000 };
      const labels = ['a long category name here', 'b', 'c', 'd'];
      const { axis } = await renderBars(
        [categoryFrame([{ name: 'A', values: [950, 400, 200, 100], config }], labels)],
        { orientation: VizOrientation.Horizontal, showValues: 'always', xTickRotate },
        { width: 520, height: 300 }
      );
      const ticks = drawnTexts(axis).filter(({ text }) => text.endsWith('requests'));
      expect(ticks.length).toBeGreaterThan(1);
      expect(Math.min(...ticks.map(({ text, x }) => x - labelWidth(text) / 2))).toBeGreaterThanOrEqual(0);
    }
  );

  it.each([160, 200, 260, 280])(
    'keeps the bars and the space of their values beside long category names in a panel of %i px',
    async (width) => {
      const values = [1.23e9, 4e8, 2e8, 1e8];
      const { series } = await renderBars(
        [
          categoryFrame(
            [{ name: 'A', values, config: { unit: 'decbytes' } }],
            ['a long category name here', 'b', 'c', 'd']
          ),
        ],
        { orientation: VizOrientation.Horizontal, showValues: 'always' },
        { width, height: 300 }
      );
      const bars = barRects(series);
      expect(Math.max(...bars.map((bar) => bar.width))).toBeGreaterThan(30);
      // Four times the font size, and the padding of the panel.
      expect(Math.max(...bars.map((bar) => bar.x + bar.width))).toBeLessThanOrEqual(width - 48);
    }
  );

  it.each([
    { showValues: 'always' as const, width: 340 },
    { showValues: 'always' as const, width: 700 },
    { showValues: 'auto' as const, width: 900 },
  ])(
    'keeps a value with a wide unit in a panel of $width px, Show values: $showValues',
    async ({ width, showValues }) => {
      const config = { unit: 'suffix: requests per second' };
      const { series } = await renderBars(
        [categoryFrame([{ name: 'A', values: [950, 400, 200, 100], config }])],
        { orientation: VizOrientation.Horizontal, showValues },
        { width, height: 300 }
      );
      const values = drawnTexts(series).filter(({ text }) => text.endsWith('requests per second'));
      expect(values.map(({ text }) => parseInt(text, 10))).toEqual([950, 400, 200, 100]);
      values.forEach(({ text, x, font }) => {
        const fontSize = parseFloat(font?.match(/([\d.]+)px/)?.[1] ?? '');
        const textWidth = measureTextWidth({ text, fontSize, fontFamily: theme.typography.fontFamily }) ?? Infinity;
        expect(x + textWidth).toBeLessThanOrEqual(width);
      });
    }
  );

  it('keeps space for the bars when a wide unit does not fit in the panel', async () => {
    const config = { unit: 'suffix: requests per second' };
    const wide = categoryFrame([{ name: 'A', values: [950, 400, 200, 100], config }], ['a', 'b', 'c', 'd']);
    const { series } = await renderBars(
      [wide],
      { orientation: VizOrientation.Horizontal, showValues: 'never' },
      { width: 120, height: 300 }
    );
    expect(Math.max(...barRects(series).map(({ width }) => width))).toBeGreaterThan(35);
  });

  it.each([9.5e-21, 9.5e-30])('draws the tick labels of horizontal bars for a value of %s', async (value) => {
    const tiny = categoryFrame([{ name: 'A', values: [value, value / 2, 0, 0], config: { unit: 'none' } }]);
    const { axis } = await renderBars([tiny], { orientation: VizOrientation.Horizontal, showValues: 'never' });
    const ticks = drawnTexts(axis).filter(({ text }) => /^\d/.test(text));
    expect(ticks.length).toBeGreaterThan(1);
  });

  describe('with many category names', () => {
    /** The height and the left side in pixels of the plot, and the number of names beside it. */
    const layoutOf = async (
      count: number,
      height: number,
      showValues: 'always' | 'never',
      configs: object[] = [{}]
    ) => {
      const fields = configs.map((config, i) => ({
        name: `S${i}`,
        values: Array.from({ length: count }, (_, row) => 100 + row),
        config,
      }));
      const names = fields[0].values.map((_, row) => `c${row}`);
      const { axis, grid, series } = await renderBars(
        [categoryFrame(fields, names)],
        { orientation: VizOrientation.Horizontal, showValues },
        { width: 340, height }
      );
      const tops = barRects(series).map(({ y }) => y);
      cleanup();
      return {
        // Each category has one bar for each field, at the same place in the category.
        plot: ((Math.max(...tops) - Math.min(...tops)) * count) / (count - 1 + (fields.length - 1) / fields.length),
        left: Math.min(...barRects(series).map(({ x }) => x)),
        names: drawnTexts([...axis, ...grid]).filter(({ text }) => /^c\d+$/.test(text)).length,
      };
    };

    it.each([
      { count: 50, height: 200 },
      { count: 60, height: 300 },
      { count: 100, height: 300 },
      { count: 250, height: 600 },
    ])('keeps the height of the plot for $count bars in a panel of $height px', async ({ count, height }) => {
      for (const showValues of ['always', 'never'] as const) {
        const few = await layoutOf(4, height, showValues);
        const many = await layoutOf(count, height, showValues);
        expect(Math.abs(many.plot - few.plot)).toBeLessThan(1);
        // ECharts keeps a space of 1.3 times the height of the text for each name.
        expect(many.plot / many.names).toBeLessThan(20);
      }
    });

    it.each([
      { name: 'a log axis', custom: { scaleDistribution: { type: ScaleDistribution.Log, log: 10 } } },
      { name: 'a hidden axis', custom: { axisPlacement: AxisPlacement.Hidden } },
    ])('keeps space for the names beside $name', async ({ custom }) => {
      const { left } = await layoutOf(100, 300, 'never', [{ custom }]);
      expect(left).toBeGreaterThanOrEqual(labelWidth('c99') + 8);
    });

    it('draws as many names beside two axes with a name as their space allows', async () => {
      const { plot, names } = await layoutOf(75, 300, 'never', [
        { unit: 'short', custom: { axisLabel: 'One' } },
        { unit: 'decbytes', custom: { axisLabel: 'Two', axisPlacement: 'right' } },
      ]);
      expect(plot / names).toBeLessThan(20);
    });
  });

  it('keeps no space for an axis name that the panel does not draw', async () => {
    const values = [9.7e8, 4e8, 2e8, 1e8];
    // One axis for the unit: it takes the name of the first field only.
    const named = categoryFrame([
      { name: 'A', values, config: { unit: 'decbytes' } },
      { name: 'B', values, config: { unit: 'decbytes', custom: { axisLabel: 'Size' } } },
    ]);
    const ticks = await byteTicks(
      [named],
      { orientation: VizOrientation.Horizontal, showValues: 'always' },
      { width: 340, height: 300 }
    );
    const last = ticks[ticks.length - 1];
    expect(340 - (last.x + labelWidth(last.text) / 2)).toBeLessThan(48);
  });
});
