import { createTheme, type Field, FieldType, toDataFrame, type ValueFormatter } from '@grafana/data';
import { AxisColorMode, AxisPlacement, ScaleDistribution, StackingMode } from '@grafana/schema';
import { fromSymlog, toSymlog } from 'lib/echarts/axes/symlog';
import {
  AXIS_OFFSET_STEP,
  buildCartesianYAxes,
  getAxisGridSpacing,
  getAxisRange,
  getFieldAxisSides,
  getSymlogThresholds,
} from 'lib/echarts/axes/yAxes';
import { getFieldStackId } from 'lib/echarts/converters/fieldOverrides';
import { getCartesianAxisStyle } from 'lib/echarts/options/cartesian';

const theme = createTheme();
const axisStyle = getCartesianAxisStyle(theme);
const type: 'value' = 'value';
const baseYAxis = { type, scale: true };
const fallback: ValueFormatter = (value) => ({ text: `fb:${value}` });

/** Build a numeric field with a unit and optional per-field axis placement. */
const field = (name: string, unit?: string, placement?: AxisPlacement): Field => {
  const frame = toDataFrame({
    fields: [
      {
        name,
        type: FieldType.number,
        values: [1, 2, 3],
        config: { unit, ...(placement ? { custom: { axisPlacement: placement } } : {}) },
      },
    ],
  });
  return frame.fields[0];
};

/** Numeric field carrying explicit standard Min/Max bounds. */
const fieldWithBounds = (name: string, min?: number, max?: number): Field =>
  toDataFrame({
    fields: [{ name, type: FieldType.number, values: [1, 2, 3], config: { min, max } }],
  }).fields[0];

const build = (fields: Field[]) =>
  buildCartesianYAxes({ fields, baseYAxis, axisStyle, theme, fallbackFormatter: fallback });

describe('buildCartesianYAxes', () => {
  it('returns a single fallback axis when there are no fields', () => {
    const { yAxis, seriesYAxisIndex, leftAxisCount, rightAxisCount } = build([]);

    expect(yAxis).toHaveLength(1);
    expect(seriesYAxisIndex).toEqual([]);
    expect(leftAxisCount).toBe(1);
    expect(rightAxisCount).toBe(0);
  });

  it('groups fields that share a unit onto one left axis', () => {
    const { yAxis, seriesYAxisIndex, leftAxisCount, rightAxisCount } = build([
      field('a', 'bytes'),
      field('b', 'bytes'),
    ]);

    expect(yAxis).toHaveLength(1);
    expect(seriesYAxisIndex).toEqual([0, 0]);
    expect(yAxis[0].position).toBe('left');
    expect(yAxis[0].offset).toBe(0);
    expect(leftAxisCount).toBe(1);
    expect(rightAxisCount).toBe(0);
  });

  it('puts the first unit on the left and additional units on the right (auto)', () => {
    const { yAxis, seriesYAxisIndex } = build([field('a', 'bytes'), field('b', 'percent')]);

    expect(yAxis).toHaveLength(2);
    expect(seriesYAxisIndex).toEqual([0, 1]);
    expect(yAxis[0].position).toBe('left');
    expect(yAxis[1].position).toBe('right');
  });

  it('only the first visible axis draws split lines', () => {
    const { yAxis } = build([field('a', 'bytes'), field('b', 'percent')]);

    expect(yAxis[0].splitLine?.show).toBe(true);
    expect(yAxis[1].splitLine?.show).toBe(false);
  });

  it('honors explicit Left/Right placement overrides', () => {
    const { yAxis } = build([field('a', 'bytes', AxisPlacement.Right), field('b', 'percent', AxisPlacement.Left)]);

    expect(yAxis[0].position).toBe('right');
    expect(yAxis[1].position).toBe('left');
  });

  it('gives a Right field its own axis, apart from a field with the same unit', () => {
    const fields = [field('a', 'bytes', AxisPlacement.Right), field('b', 'bytes'), field('c', 'bytes')];
    const { yAxis, seriesYAxisIndex } = build(fields);

    expect(seriesYAxisIndex).toEqual([0, 1, 1]);
    // Auto is the left side, because no axis is on the left before it.
    expect(yAxis.map((axis) => axis.position)).toEqual(['right', 'left']);
    expect(getFieldAxisSides(fields)).toEqual(['right', 'left', 'left']);
    // The stack has the key of the axis: the Right field does not stack with the fields on the left axis.
    const [right, left, alsoLeft] = fields.map((f) => getFieldStackId(f, true));
    expect(left).toBe(alsoLeft);
    expect(right).not.toBe(left);
  });

  it('gives the Right field its own percent axis in percent stacking', () => {
    const fields = [field('a', 'bytes', AxisPlacement.Right), field('b', 'bytes'), field('c', 'bytes')];
    const { yAxis, seriesYAxisIndex } = buildCartesianYAxes({
      fields,
      baseYAxis,
      axisStyle,
      theme,
      fallbackFormatter: fallback,
      percentFields: new Set(fields),
    });

    expect(seriesYAxisIndex).toEqual([0, 1, 1]);
    expect(yAxis.map((axis) => [axis.position, axis.min, axis.max])).toEqual([
      ['right', 0, 1],
      ['left', 0, 1],
    ]);
  });

  it('puts an Auto axis on the left after a Hidden axis', () => {
    const fields = [field('a', 'bytes', AxisPlacement.Hidden), field('b', 'percent')];

    expect(build(fields).yAxis[1].position).toBe('left');
    expect(getFieldAxisSides(fields)).toEqual(['hidden', 'left']);
  });

  it('stacks multiple axes on the same side with increasing offsets', () => {
    // Three units all forced right: offsets 0, STEP, 2*STEP.
    const { yAxis, rightAxisCount } = build([
      field('a', 'bytes', AxisPlacement.Right),
      field('b', 'percent', AxisPlacement.Right),
      field('c', 'watt', AxisPlacement.Right),
    ]);

    expect(yAxis.map((axis) => axis.offset)).toEqual([0, AXIS_OFFSET_STEP, 2 * AXIS_OFFSET_STEP]);
    expect(rightAxisCount).toBe(3);
  });

  it('hides a Hidden axis but still maps its series and reserves no space', () => {
    const { yAxis, seriesYAxisIndex, leftAxisCount, rightAxisCount } = build([
      field('a', 'bytes'),
      field('b', 'percent', AxisPlacement.Hidden),
    ]);

    expect(seriesYAxisIndex).toEqual([0, 1]);
    expect(yAxis[1].axisLabel?.show).toBe(false);
    expect(yAxis[1].axisTick?.show).toBe(false);
    // Hidden axis is not counted for grid spacing.
    expect(leftAxisCount).toBe(1);
    expect(rightAxisCount).toBe(0);
  });

  it('applies explicit Min/Max bounds from the field config', () => {
    const { yAxis } = build([fieldWithBounds('a', 0, 100)]);

    expect(yAxis[0].min).toBe(0);
    expect(yAxis[0].max).toBe(100);
  });

  it('applies only the bound that is set, leaving the other for auto-fit', () => {
    const { yAxis } = build([fieldWithBounds('a', undefined, 100)]);

    expect(yAxis[0].min).toBeUndefined();
    expect(yAxis[0].max).toBe(100);
  });

  it('omits Min/Max when neither is configured', () => {
    const { yAxis } = build([field('a', 'bytes')]);

    expect(yAxis[0].min).toBeUndefined();
    expect(yAxis[0].max).toBeUndefined();
  });

  it('reads Min/Max from the representative field of a unit group', () => {
    // Both fields share the empty-unit group; the first is representative.
    const { yAxis } = build([fieldWithBounds('a', -5, 5), fieldWithBounds('b', 0, 100)]);

    expect(yAxis).toHaveLength(1);
    expect(yAxis[0].min).toBe(-5);
    expect(yAxis[0].max).toBe(5);
  });

  it('formats each axis with its own unit formatter', () => {
    const { yAxis } = build([field('a', 'percent'), field('b', 'bytes')]);

    const percentFormatter = yAxis[0].axisLabel?.formatter as (value: number) => string;
    expect(percentFormatter(50)).toContain('%');
  });

  it('sends all auto-placed units to autoSide when provided (overlay default)', () => {
    // The heatmap overlay passes `right` so its axes clear the bucket axis; even
    // the first unit lands on the right instead of the usual left.
    const { yAxis, seriesYAxisIndex } = buildCartesianYAxes({
      fields: [field('a', 'bytes'), field('b', 'percent')],
      baseYAxis,
      axisStyle,
      theme,
      fallbackFormatter: fallback,
      autoSide: 'right',
    });

    expect(yAxis).toHaveLength(2);
    expect(yAxis[0].position).toBe('right');
    expect(yAxis[1].position).toBe('right');
    expect(yAxis.map((axis) => axis.offset)).toEqual([0, AXIS_OFFSET_STEP]);
    expect(seriesYAxisIndex).toEqual([0, 1]);
  });

  it('offsets left axes past an initial (reserved) left axis and counts it', () => {
    // initialLeftCount reserves the heatmap bucket's left slot, so an explicit
    // Left overlay axis stacks outboard of it.
    const { yAxis, leftAxisCount } = buildCartesianYAxes({
      fields: [field('a', 'bytes', AxisPlacement.Left)],
      baseYAxis,
      axisStyle,
      theme,
      fallbackFormatter: fallback,
      initialLeftCount: 1,
    });

    expect(yAxis[0].position).toBe('left');
    expect(yAxis[0].offset).toBe(AXIS_OFFSET_STEP);
    expect(leftAxisCount).toBe(2);
    expect(getAxisGridSpacing({ leftAxisCount, rightAxisCount: 0 }).left).toBe(AXIS_OFFSET_STEP);
  });

  it.each([
    { near: AxisPlacement.Left, far: AxisPlacement.Right, initialLeftCount: 1 },
    { near: AxisPlacement.Right, far: AxisPlacement.Left, initialRightCount: 1 },
  ])('starts the axes on the $near after the size of its initial axis', ({ near, far, ...initial }) => {
    const { yAxis } = buildCartesianYAxes({
      fields: [field('a', 'bytes', near), field('b', 'percent', near), field('c', 'watt', far)],
      baseYAxis,
      axisStyle,
      theme,
      fallbackFormatter: fallback,
      ...initial,
      initialAxisSize: 120,
    });

    expect(yAxis.map((axis) => axis.offset)).toEqual([120, 120 + AXIS_OFFSET_STEP, 0]);
  });

  it('does not draw split lines when a side is pre-occupied by an initial axis', () => {
    // The reserved (bucket) axis owns the grid split lines, so overlay axes stay
    // clear to avoid a doubled grid.
    const { yAxis } = buildCartesianYAxes({
      fields: [field('a', 'bytes')],
      baseYAxis,
      axisStyle,
      theme,
      fallbackFormatter: fallback,
      autoSide: 'right',
      initialLeftCount: 1,
    });

    expect(yAxis[0].splitLine?.show).toBe(false);
  });
});

describe('getAxisGridSpacing', () => {
  it('reserves offset space per extra axis beyond the first on each side', () => {
    expect(getAxisGridSpacing({ leftAxisCount: 1, rightAxisCount: 1 })).toEqual({ left: 0, right: 0 });
    expect(getAxisGridSpacing({ leftAxisCount: 2, rightAxisCount: 3 })).toEqual({
      left: AXIS_OFFSET_STEP,
      right: 2 * AXIS_OFFSET_STEP,
    });
  });
});

describe('buildCartesianYAxes: core axis options', () => {
  const withCustom = (name: string, custom: object, unit?: string): Field =>
    toDataFrame({ fields: [{ name, type: FieldType.number, values: [1, 2], config: { unit, custom } }] }).fields[0];

  it('includes zero on a bar axis, as core Bar chart, and fits a line axis', () => {
    const bar = field('bar');
    const line = field('line', 'ms');
    const { yAxis } = buildCartesianYAxes({
      fields: [bar, line],
      baseYAxis,
      axisStyle,
      theme,
      fallbackFormatter: fallback,
      barFields: new Set([bar]),
    });
    expect(yAxis[0]).toMatchObject({ scale: false });
    expect(yAxis[1]).toMatchObject({ scale: true });
  });

  it('puts percent-stacked bars on one 0% to 100% axis, whatever their units', () => {
    const a = field('a', 'ms');
    const b = field('b', 'bytes');
    const { yAxis, seriesYAxisIndex } = buildCartesianYAxes({
      fields: [a, b],
      baseYAxis,
      axisStyle,
      theme,
      fallbackFormatter: fallback,
      percentFields: new Set([a, b]),
    });
    expect(yAxis).toHaveLength(1);
    expect(seriesYAxisIndex).toEqual([0, 0]);
    expect(yAxis[0]).toMatchObject({ min: 0, max: 1 });
    const formatter = yAxis[0].axisLabel?.formatter as (value: number) => string;
    expect(formatter(0.5)).toBe('50%');
  });

  it('draws the axis label, series color and border, and moves the axes to x for horizontal bars', () => {
    const a = withCustom('a', { axisLabel: 'Spend', axisColorMode: AxisColorMode.Series, axisBorderShow: true });
    const { yAxis, leftNameCount } = buildCartesianYAxes({
      fields: [a],
      baseYAxis,
      axisStyle,
      theme,
      fallbackFormatter: fallback,
      horizontal: true,
      colorOf: () => '#ff0000',
    });
    expect(yAxis[0]).toMatchObject({
      position: 'bottom',
      name: 'Spend',
      nameRotate: 0,
      axisLabel: { color: '#ff0000' },
      axisLine: { show: true, lineStyle: { color: '#ff0000' } },
    });
    expect(leftNameCount).toBe(1);
    expect(getAxisGridSpacing({ leftAxisCount: 1, rightAxisCount: 0, leftNameCount: 1 }).left).toBeGreaterThan(0);
  });

  it('gives the labels a box for "Width" on a vertical axis, and only cuts them on horizontal bars', () => {
    const labelOf = (horizontal: boolean) =>
      buildCartesianYAxes({
        fields: [withCustom('a', { axisWidth: 80 })],
        baseYAxis,
        axisStyle,
        theme,
        fallbackFormatter: fallback,
        horizontal,
      }).yAxis[0].axisLabel;
    // The box is smaller than the width by the space that ECharts adds, so the axis has the size of core.
    expect(labelOf(false)).toMatchObject({ width: 61, overflow: 'truncate', backgroundColor: 'transparent' });
    // On horizontal bars the labels are along x: a box of this width for each label would hide labels.
    expect(labelOf(true)).toMatchObject({ width: 80, overflow: 'truncate' });
    expect(labelOf(true)).not.toHaveProperty('backgroundColor');
  });

  it('makes the label box of "Width" smaller for an axis with a name, which takes more space than in core', () => {
    const { yAxis } = build([withCustom('a', { axisWidth: 80, axisLabel: 'Requests' })]);
    expect(yAxis[0].axisLabel).toMatchObject({ width: 53 });
  });

  it('keeps a label box of 1 px or more for a small "Width"', () => {
    const { yAxis } = build([withCustom('a', { axisWidth: 10 })]);
    expect(yAxis[0].axisLabel).toMatchObject({ width: 1 });
  });

  it('hides the grid lines with "Show grid lines: Off"', () => {
    const { yAxis } = build([withCustom('a', { axisGridShow: false })]);
    expect(yAxis[0].splitLine).toMatchObject({ show: false });
  });
});

describe('buildCartesianYAxes: percent stacking', () => {
  const percentAxes = (fields: Field[], percentFields: Field[]) =>
    buildCartesianYAxes({
      fields,
      baseYAxis,
      axisStyle,
      theme,
      fallbackFormatter: fallback,
      percentFields: new Set(percentFields),
    });
  const ends = (axis: { min?: unknown; max?: unknown }, extent: { min: number; max: number }) =>
    [axis.min, axis.max].map((value) => (typeof value === 'function' ? value(extent) : value));

  it('draws only stacked fields on a fixed 0% to 100% axis', () => {
    const a = field('a');
    const b = field('b');
    const { yAxis, seriesYAxisIndex } = percentAxes([a, b], [a, b]);
    expect(yAxis).toHaveLength(1);
    expect(seriesYAxisIndex).toEqual([0, 0]);
    expect(ends(yAxis[0], { min: 0.2, max: 0.9 })).toEqual([0, 1]);
  });

  it('draws a field that does not stack, with the unit of a stacked field, on the percent axis (#504)', () => {
    const a = field('a');
    const b = field('b');
    const c = field('c');
    const { yAxis, seriesYAxisIndex } = percentAxes([a, b, c], [a, b]);
    expect(yAxis).toHaveLength(1);
    expect(seriesYAxisIndex).toEqual([0, 0, 0]);
    // As core: 0% and 100% are soft limits, so the axis grows to the raw value 3 (300%).
    expect(ends(yAxis[0], { min: 0.2, max: 3 })).toEqual([0, 3]);
    expect(ends(yAxis[0], { min: 0.2, max: 0.5 })).toEqual([0, 1]);
    const formatter = (yAxis[0].axisLabel as { formatter: (value: number) => string }).formatter;
    expect(formatter(3)).toBe('300%');
  });

  it('gives a field that does not stack, with a different unit, its own axis', () => {
    const a = field('a');
    const c = field('c', 'ms');
    const { yAxis, seriesYAxisIndex } = percentAxes([a, c], [a]);
    expect(yAxis).toHaveLength(2);
    expect(seriesYAxisIndex).toEqual([0, 1]);
  });
});

describe('getAxisRange', () => {
  const extent = { min: 5, max: 50 };
  const end = (value: unknown) => (typeof value === 'function' ? value(extent) : value);

  it('extends the data range to the soft min and max', () => {
    const range = getAxisRange({ custom: { axisSoftMin: 0, axisSoftMax: 100 }, includeZero: false, percent: false });
    expect([end(range.min), end(range.max)]).toEqual([0, 100]);
  });

  it('lets explicit Min/Max win over soft limits', () => {
    const range = getAxisRange({ min: 2, max: 9, custom: { axisSoftMax: 100 }, includeZero: true, percent: false });
    expect([range.min, range.max]).toEqual([2, 9]);
  });

  it('centers zero', () => {
    const range = getAxisRange({ custom: { axisCenteredZero: true }, includeZero: false, percent: false });
    expect([end(range.min), end(range.max)]).toEqual([-50, 50]);
  });

  // Core `UPlotScaleBuilder`: the soft limits apply after the symmetric extent. A soft min of 20 is in the range.
  it('applies the soft limits after centered zero, as core', () => {
    const custom = { axisCenteredZero: true, axisSoftMin: 20, axisSoftMax: 100 };
    const range = getAxisRange({ custom, includeZero: true, percent: false });
    expect([end(range.min), end(range.max)]).toEqual([-50, 100]);
  });

  it('extends only the min end of a centered axis to a soft min below the data, as core', () => {
    const custom = { axisCenteredZero: true, axisSoftMin: -100 };
    const range = getAxisRange({ custom, includeZero: true, percent: false });
    expect([end(range.min), end(range.max)]).toEqual([-100, 50]);
  });

  it('draws a log axis, which never includes zero', () => {
    const range = getAxisRange({
      custom: { scaleDistribution: { type: ScaleDistribution.Log, log: 10 } },
      includeZero: true,
      percent: false,
    });
    expect(range).toMatchObject({ type: 'log', logBase: 10 });
    expect(range).not.toHaveProperty('scale');
  });

  it('ignores soft limits on a log axis, as core uPlot.rangeLog', () => {
    const range = getAxisRange({
      custom: { scaleDistribution: { type: ScaleDistribution.Log, log: 2 }, axisSoftMin: 0.1, axisSoftMax: 10 },
      includeZero: false,
      percent: false,
    });
    expect(range).toMatchObject({ type: 'log', min: undefined, max: undefined });
  });

  it('gives the symlog positions of the core range on a symlog axis', () => {
    const symlogExtent = { min: toSymlog(-3, 1), max: toSymlog(900, 1) };
    const range = getAxisRange({
      max: 5000,
      custom: { scaleDistribution: { type: ScaleDistribution.Symlog, log: 10 }, axisSoftMin: -1e6 },
      includeZero: false,
      percent: false,
      symlog: 1,
    });
    expect(range).not.toHaveProperty('type');
    const ends = [range.min, range.max].map((value) => (typeof value === 'function' ? value(symlogExtent) : value));
    // The end with no Max or Min moves to a power of the base. The Max stays as set, as core.
    expect(ends.map((position) => fromSymlog(position ?? NaN, 1))).toEqual([-10, 5000]);
  });

  it('centers zero and includes the zero of a bar axis on a symlog axis', () => {
    const symlogExtent = { min: toSymlog(3, 1), max: toSymlog(900, 1) };
    const ends = (custom: object, includeZero: boolean) => {
      const range = getAxisRange({
        custom: { scaleDistribution: { type: ScaleDistribution.Symlog, log: 10 }, ...custom },
        includeZero,
        percent: false,
        symlog: 1,
      });
      return [range.min, range.max].map((value) =>
        fromSymlog(typeof value === 'function' ? value(symlogExtent) : NaN, 1)
      );
    };
    expect(ends({}, false)).toEqual([1, 1000]);
    expect(ends({ axisCenteredZero: true }, false)).toEqual([-1000, 1000]);
    expect(ends({}, true)).toEqual([0, 1000]);
  });
});

describe('buildCartesianYAxes: symlog', () => {
  const symlogField = (unit: string, type: ScaleDistribution, linearThreshold?: number): Field =>
    toDataFrame({
      fields: [
        {
          name: unit,
          type: FieldType.number,
          values: [-100, 0, 100],
          config: { unit, custom: { scaleDistribution: { type, log: 10, linearThreshold } } },
        },
      ],
    }).fields[0];

  it('takes the threshold of the first field of each unit, and none in percent stacking', () => {
    const fields = [
      symlogField('a', ScaleDistribution.Symlog, 5),
      symlogField('a', ScaleDistribution.Linear),
      symlogField('b', ScaleDistribution.Log),
      symlogField('c', ScaleDistribution.Symlog),
    ];
    expect(getSymlogThresholds(fields, StackingMode.None)).toEqual([5, 5, undefined, 1]);
    expect(getSymlogThresholds(fields, StackingMode.Percent)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('puts the ticks at the symlog positions and labels them with the values', () => {
    const fields = [symlogField('a', ScaleDistribution.Symlog)];
    const { yAxis } = buildCartesianYAxes({
      fields,
      baseYAxis,
      axisStyle,
      theme,
      fallbackFormatter: fallback,
      symlog: getSymlogThresholds(fields, StackingMode.None),
    });
    const { axisLabel, type: axisType } = yAxis[0];
    expect(axisType).toBe('value');
    expect(axisLabel?.customValues?.slice(0, 4)).toEqual([0, toSymlog(1, 1), toSymlog(-1, 1), toSymlog(10, 1)]);
    const formatter = axisLabel?.formatter as (value: number) => string;
    expect(formatter(toSymlog(1000, 1))).toBe('1000 a');
  });
});
