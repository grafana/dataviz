import { type DataFrame, DataFrameType, type Field, FieldType, toDataFrame } from '@grafana/data';
import { AxisColorMode, AxisPlacement, ScaleDistribution } from '@grafana/schema';
import { render } from '@testing-library/react';
import { type SeriesType } from 'editor/types';
import { AXIS_ZLEVEL, normalizeCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { getAxisCanvasEvents, getCanvasEvents, getComponent, height, width } from 'test/panel';
import { type PanelOptions } from 'types';

// Canvas integration tests focused on the y-axis. The axis is pushed onto its
// own zlevel (`zLevel.axis`) so its draw calls land on a dedicated canvas that
// can be snapshotted in isolation from the grid and series, keeping the
// committed snapshot small. The grid + series layers are handed to the compare
// viewer as context only. See `test/canvas.ts` and `test/panel`.

const zLevel = { series: SERIES_ZLEVEL, axis: AXIS_ZLEVEL };

/** Numeric field with an optional unit and per-field y-axis placement override. */
const generateNumberField = (name: string, values: number[], unit?: string, placement?: AxisPlacement): Field => ({
  name,
  type: FieldType.number,
  values,
  config: {
    displayName: name,
    ...(unit ? { unit } : {}),
    ...(placement ? { custom: { axisPlacement: placement } } : {}),
  },
});

/** Numeric field carrying explicit standard Min/Max axis bounds. */
const generateBoundedField = (name: string, values: number[], min?: number, max?: number): Field => ({
  name,
  type: FieldType.number,
  values,
  config: { displayName: name, min, max },
});

const generateTimeField = (values: number[]): Field => ({ name: 'time', type: FieldType.time, values, config: {} });
const times = [1783137094497, 1783140694497, 1783144294497, 1783147894497];

describe('Panel canvas axis renders', () => {
  // The grid/axis layer for a plain single-axis time series. Committed as the
  // default (grid) layer; the series layer is viewer-only context. Moved here
  // from Panel.canvas.test.tsx so all grid/axis snapshots live together.
  it('grid', async () => {
    const frame = toDataFrame({
      fields: [generateTimeField(times), generateNumberField('cpu', [10, 20, 30, 10])],
    });

    const { container } = render(
      getComponent([frame], 'line', {
        zLevel: { series: SERIES_ZLEVEL },
        animation: { enabled: false },
      })
    );

    const { defaultEvents, seriesEvents } = await getCanvasEvents(container);

    expect(normalizeCanvasEvents(defaultEvents)).toMatchCanvasSnapshot(seriesEvents, {
      width,
      height,
    });
  });

  // Core "Time zone" option (#131): the same chart as `grid`, which has the dashboard zone `utc`. Tokyo is 9 hours
  // after UTC, so each x label shows a time that is 9 hours later.
  it('time axis in the zone of the timezone option', async () => {
    const frame = toDataFrame({
      fields: [generateTimeField(times), generateNumberField('cpu', [10, 20, 30, 10])],
    });

    const { container } = render(
      getComponent([frame], 'line', {
        timezone: ['Asia/Tokyo'],
        zLevel: { series: SERIES_ZLEVEL },
        animation: { enabled: false },
      })
    );

    const { defaultEvents, seriesEvents } = await getCanvasEvents(container);

    expect(normalizeCanvasEvents(defaultEvents)).toMatchCanvasSnapshot(seriesEvents, {
      width,
      height,
    });
  });

  // A single y-axis rendered by each axis-bearing chart family. Confirms every
  // renderer draws exactly one value/category axis on the dedicated axis layer.
  describe('single y-axis renderers', () => {
    const cartesianFrame = toDataFrame({
      fields: [generateTimeField(times), generateNumberField('cpu', [10, 20, 30, 10])],
    });
    const categoryFrame = toDataFrame({
      fields: [
        { name: 'category', type: FieldType.string, values: ['Sales', 'Admin', 'IT'] },
        generateNumberField('Budget', [43, 10, 30]),
      ],
    });
    const candlestickFrame = toDataFrame({
      name: 'BTC',
      fields: [
        generateTimeField(times),
        generateNumberField('open', [10, 18, 22, 15]),
        generateNumberField('high', [20, 25, 28, 24]),
        generateNumberField('low', [5, 12, 18, 11]),
        generateNumberField('close', [18, 22, 15, 21]),
      ],
    });
    const heatmapRowsFrame = toDataFrame({
      meta: { type: DataFrameType.HeatmapRows },
      fields: [
        generateTimeField(times),
        generateNumberField('low', [5, 6, 7, 8]),
        generateNumberField('high', [9, 10, 11, 12]),
      ],
    });
    const matrixFrame = toDataFrame({
      fields: [
        { name: 'row', type: FieldType.string, values: ['a', 'b', 'c'] },
        generateNumberField('c1', [1, 5, 9]),
        generateNumberField('c2', [3, 7, 2]),
      ],
    });

    const cases: Array<{ name: string; frames: DataFrame[]; seriesType: SeriesType; options?: Partial<PanelOptions> }> =
      [
        { name: 'time (line)', frames: [cartesianFrame], seriesType: 'line' },
        { name: 'category (bar)', frames: [categoryFrame], seriesType: 'bar' },
        { name: 'multi-value (candlestick)', frames: [candlestickFrame], seriesType: 'candlestick' },
        { name: 'heatmap (binned)', frames: [heatmapRowsFrame], seriesType: 'heatmap' },
        {
          name: 'heatmap (matrix)',
          frames: [matrixFrame],
          seriesType: 'heatmap',
          options: { heatmapLayout: 'matrix' },
        },
      ];

    it.each(cases)('$name', async ({ frames, seriesType, options }) => {
      const { container } = render(
        getComponent(frames, seriesType, { zLevel, animation: { enabled: false }, ...options })
      );

      const { defaultEvents, seriesEvents, axisEvents } = await getAxisCanvasEvents(container);

      // Commit the isolated axis layer; grid + series are viewer-only context.
      expect(normalizeCanvasEvents(axisEvents)).toMatchCanvasSnapshot([...defaultEvents, ...seriesEvents], {
        width,
        height,
      });
    });
  });

  // Explicit standard Min/Max options pin the value axis bounds; the axis ticks
  // and grid lines are laid out to those bounds instead of ECharts' data-fit
  // scale. Snapshots the axis layer to catch regressions in the min/max wiring.
  it('value axis honors explicit Min/Max bounds', async () => {
    const frame = toDataFrame({
      fields: [generateTimeField(times), generateBoundedField('cpu', [10, 20, 30, 10], 0, 100)],
    });

    const { container } = render(getComponent([frame], 'line', { zLevel, animation: { enabled: false } }));

    const { defaultEvents, seriesEvents, axisEvents } = await getAxisCanvasEvents(container);

    expect(normalizeCanvasEvents(axisEvents)).toMatchCanvasSnapshot([...defaultEvents, ...seriesEvents], {
      width,
      height,
    });
  });

  // A log 2 axis ignores "Soft max", as core `uPlot.rangeLog`: the axis stops at the data max 4, not at 10 (#564).
  it('log axis ignores the soft max', async () => {
    const frame = toDataFrame({
      fields: [
        generateTimeField(times),
        {
          ...generateNumberField('cpu', [1, 2, 3, 4]),
          config: {
            displayName: 'cpu',
            custom: { scaleDistribution: { type: ScaleDistribution.Log, log: 2 }, axisSoftMax: 10 },
          },
        },
      ],
    });

    const { container } = render(getComponent([frame], 'line', { zLevel, animation: { enabled: false } }));

    const { defaultEvents, seriesEvents, axisEvents } = await getAxisCanvasEvents(container);

    expect(normalizeCanvasEvents(axisEvents)).toMatchCanvasSnapshot([...defaultEvents, ...seriesEvents], {
      width,
      height,
    });
  });

  // "Scale: Symlog" on a category axis: the ticks are powers of 10 on the two sides of zero, and each zero value
  // draws at its own category. The snapshot has the axis layer and the series layer.
  it('symlog axis: a line with mixed signs and zeros on a category axis', async () => {
    const frame = toDataFrame({
      fields: [
        { name: 'category', type: FieldType.string, values: ['A', 'B', 'C', 'D', 'E', 'F'] },
        {
          ...generateNumberField('cpu', [-40, 0, 3, 9000, 0, 50]),
          config: {
            displayName: 'cpu',
            custom: { scaleDistribution: { type: ScaleDistribution.Symlog, log: 10, linearThreshold: 1 } },
          },
        },
      ],
    });

    const { container } = render(getComponent([frame], 'line', { zLevel, animation: { enabled: false } }));

    const { defaultEvents, seriesEvents, axisEvents } = await getAxisCanvasEvents(container);

    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  // Two series with distinct units get one y-axis each; the per-field
  // `axisPlacement` override decides the side (or hides the axis). Verifies the
  // Phase 2 multi-axis layout across the placement combinations.
  describe('two y-axis placements', () => {
    const twoSeriesFrame = (placementA?: AxisPlacement, placementB?: AxisPlacement) =>
      toDataFrame({
        fields: [
          generateTimeField(times),
          generateNumberField('bytesSeries', [10, 20, 30, 10], 'bytes', placementA),
          generateNumberField('percentSeries', [40, 55, 45, 60], 'percent', placementB),
        ],
      });

    const cases: Array<{ name: string; a?: AxisPlacement; b?: AxisPlacement }> = [
      { name: 'left-right', a: AxisPlacement.Left, b: AxisPlacement.Right },
      { name: 'left-left', a: AxisPlacement.Left, b: AxisPlacement.Left },
      { name: 'right-right', a: AxisPlacement.Right, b: AxisPlacement.Right },
      { name: 'left-hidden', a: AxisPlacement.Left, b: AxisPlacement.Hidden },
      { name: 'hidden-hidden', a: AxisPlacement.Hidden, b: AxisPlacement.Hidden },
    ];

    it.each(cases)('$name', async ({ a, b }) => {
      const { container } = render(
        getComponent([twoSeriesFrame(a, b)], 'line', { zLevel, animation: { enabled: false } })
      );

      const { defaultEvents, seriesEvents, axisEvents } = await getAxisCanvasEvents(container);

      expect(normalizeCanvasEvents(axisEvents)).toMatchCanvasSnapshot([...defaultEvents, ...seriesEvents], {
        width,
        height,
      });
    });
  });

  // Each axis field option at a value that is not the default (#1017).
  it.each([
    { name: 'axisCenteredZero', custom: { axisCenteredZero: true } },
    { name: 'axisColorMode', custom: { axisColorMode: AxisColorMode.Series } },
    { name: 'axisGridShow', custom: { axisGridShow: false } },
    // The width 40 leaves a label box that cuts the 6 digit labels.
    { name: 'axisWidth', custom: { axisWidth: 40 } },
  ])('draws the y-axis with $name', async ({ custom }) => {
    const field = generateNumberField('cpu', [100000, 200000, 300000, 100000]);
    field.config.custom = custom;
    const frame = toDataFrame({ fields: [generateTimeField(times), field] });

    const { container } = render(getComponent([frame], 'line', { zLevel, animation: { enabled: false } }));

    const { defaultEvents, seriesEvents, axisEvents } = await getAxisCanvasEvents(container);

    expect(normalizeCanvasEvents(axisEvents)).toMatchCanvasSnapshot([...defaultEvents, ...seriesEvents], {
      width,
      height,
    });
  });

  // A Right field has its own axis and range, apart from the fields with its unit on the left axis (#915).
  it('right axis for one field of a shared unit', async () => {
    const frame = toDataFrame({
      fields: [
        { name: 'category', type: FieldType.string, values: ['A', 'B', 'C', 'D'] },
        generateNumberField('large', [500, 2000, 1200, 800], 'bytes', AxisPlacement.Right),
        generateNumberField('small', [5, 50, 20, 35], 'bytes'),
        generateNumberField('alsoSmall', [10, 40, 30, 15], 'bytes'),
      ],
    });
    const { container } = render(getComponent([frame], 'bar', { zLevel, animation: { enabled: false } }));

    const { defaultEvents, seriesEvents, axisEvents } = await getAxisCanvasEvents(container);

    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  // A named right axis and points on the last time (#565): the name and the whole last point stay in the panel.
  it('right axis name and edge points', async () => {
    const field = generateNumberField('requests', [1, 3, 2, 4], undefined, AxisPlacement.Right);
    field.config.custom = { ...field.config.custom, axisLabel: 'Requests', showPoints: 'always', pointSize: 8 };
    const frame = toDataFrame({ fields: [generateTimeField(times), field] });

    const { container } = render(getComponent([frame], 'line', { zLevel, animation: { enabled: false } }));

    const { defaultEvents, seriesEvents, axisEvents } = await getAxisCanvasEvents(container);

    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  // "Axis > Width" with short tick labels (#997): each label is in a box, and the plot starts after the width.
  it('axis width with short tick labels', async () => {
    const field = generateNumberField('requests', [1, 3, 2, 4]);
    field.config.custom = { axisWidth: 80 };
    const frame = toDataFrame({ fields: [generateTimeField(times), field] });

    const { container } = render(getComponent([frame], 'line', { zLevel, animation: { enabled: false } }));

    const { defaultEvents, seriesEvents, axisEvents } = await getAxisCanvasEvents(container);

    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  // A named left axis in bar mode with short tick labels (#463): the label stays inside the panel.
  it('bar mode left axis name with short tick labels', async () => {
    const field = generateNumberField('requests', [1, 3, 2, 4], undefined, AxisPlacement.Left);
    field.config.custom = { ...field.config.custom, axisLabel: 'Requests' };
    const frame = toDataFrame({
      fields: [{ name: 'category', type: FieldType.string, values: ['A', 'B', 'C', 'D'] }, field],
    });

    const { container } = render(
      getComponent([frame], 'bar', { zLevel, animation: { enabled: false }, editorMode: 'advanced' })
    );

    const { defaultEvents, seriesEvents, axisEvents } = await getAxisCanvasEvents(container);

    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  // Three named left axes on a category axis in bar mode at 400px width: outerBounds
  // must reserve space once without pushing the bars out of the plot area.
  it('bar mode three named left axes', async () => {
    const reqs = generateNumberField('requests', [1, 3, 2, 4], 'reqps', AxisPlacement.Left);
    reqs.config.custom = { ...reqs.config.custom, axisLabel: 'Requests' };
    const errs = generateNumberField('errors', [2, 1, 4, 2], 'short', AxisPlacement.Left);
    errs.config.custom = { ...errs.config.custom, axisLabel: 'Errors' };
    const lat = generateNumberField('latency', [10, 25, 15, 30], 'ms', AxisPlacement.Left);
    lat.config.custom = { ...lat.config.custom, axisLabel: 'Latency' };
    const frame = toDataFrame({
      fields: [{ name: 'category', type: FieldType.string, values: ['A', 'B', 'C', 'D'] }, reqs, errs, lat],
    });

    const { container } = render(
      getComponent([frame], 'bar', { zLevel, animation: { enabled: false }, editorMode: 'advanced' })
    );

    const { defaultEvents, seriesEvents, axisEvents } = await getAxisCanvasEvents(container);

    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  // Three distinct units placed left-left-right: two stacked (offset) left axes
  // and one right axis.
  it('three y-axes (left-left-right)', async () => {
    const frame = toDataFrame({
      fields: [
        generateTimeField(times),
        generateNumberField('bytesSeries', [10, 20, 30, 10], 'bytes', AxisPlacement.Left),
        generateNumberField('wattSeries', [5, 6, 7, 8], 'watt', AxisPlacement.Left),
        generateNumberField('percentSeries', [40, 55, 45, 60], 'percent', AxisPlacement.Right),
      ],
    });

    const { container } = render(getComponent([frame], 'line', { zLevel, animation: { enabled: false } }));

    const { defaultEvents, seriesEvents, axisEvents } = await getAxisCanvasEvents(container);

    expect(normalizeCanvasEvents(axisEvents)).toMatchCanvasSnapshot([...defaultEvents, ...seriesEvents], {
      width,
      height,
    });
  });

  // A binned heatmap with cartesian overlays: the bucket axis stays on the left
  // while one value axis per overlay unit stacks on the right (defaulting to the
  // right so they clear the bucket axis). See `buildBinnedHeatmapOption`.
  describe('heatmap overlay y-axes', () => {
    const heatmapCells = toDataFrame({
      meta: { type: DataFrameType.HeatmapRows },
      fields: [
        generateTimeField(times),
        generateNumberField('low', [5, 6, 7, 8]),
        generateNumberField('high', [9, 10, 11, 12]),
      ],
    });

    // Two overlay fields with distinct units, promoted to cartesian overlays via
    // the per-field `seriesType` override. An optional placement on the percent
    // field exercises the hidden-axis path.
    const overlayFrame = (percentPlacement?: AxisPlacement) =>
      toDataFrame({
        fields: [
          generateTimeField(times),
          {
            name: 'bytesOverlay',
            type: FieldType.number,
            values: [10, 20, 30, 10],
            config: { unit: 'bytes', custom: { seriesType: 'line' } },
          },
          {
            name: 'percentOverlay',
            type: FieldType.number,
            values: [40, 55, 45, 60],
            config: {
              unit: 'percent',
              custom: { seriesType: 'line', ...(percentPlacement ? { axisPlacement: percentPlacement } : {}) },
            },
          },
        ],
      });

    const cases: Array<{ name: string; percentPlacement?: AxisPlacement }> = [
      { name: 'two units (right-right)' },
      { name: 'unit hidden', percentPlacement: AxisPlacement.Hidden },
    ];

    it.each(cases)('$name', async ({ percentPlacement }) => {
      const { container } = render(
        getComponent([heatmapCells, overlayFrame(percentPlacement)], 'heatmap', {
          zLevel,
          animation: { enabled: false },
        })
      );

      const { defaultEvents, seriesEvents, axisEvents } = await getAxisCanvasEvents(container);

      expect(normalizeCanvasEvents(axisEvents)).toMatchCanvasSnapshot([...defaultEvents, ...seriesEvents], {
        width,
        height,
      });
    });
  });
});
