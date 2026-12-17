import { type DataFrame, DataFrameType, FieldType, toDataFrame } from '@grafana/data';
import { AxisPlacement, GraphGradientMode, StackingMode } from '@grafana/schema';
import { render } from '@testing-library/react';
import { AXIS_ZLEVEL, normalizeCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { getAxisCanvasEvents, getComponent, height, width } from 'test/panel';
import { type PanelOptions } from 'types';

// Canvas baselines of the histogram mode of the cartesian panel. The claims behind them (bucket bounds, bar
// widths, stacking and hidden series against the core buckets) are in `histogram.integration.test.tsx`.
//
// `editorMode: 'advanced'` keeps `animation.enabled` off, so the draw calls are deterministic.

const values = (
  fields: Record<string, number[]>,
  unit?: string,
  config: { min?: number; max?: number; custom?: Record<string, unknown> } = {}
): DataFrame =>
  toDataFrame({
    fields: [
      {
        name: 'time',
        type: FieldType.time,
        values: Object.values(fields)[0].map((_, i) => 1783137600000 + i * 60_000),
      },
      ...Object.entries(fields).map(([name, data]) => ({
        name,
        type: FieldType.number,
        values: data,
        config: { unit, ...config },
      })),
    ],
  });

const heights = [152, 158, 160, 161, 165, 165, 168, 170, 170, 171, 175, 177, 180, 181, 186, 199];
// A second group of heights, 7 mm taller, so the buckets of the two fields overlap.
const taller = heights.map((value) => value + 7);

const renderHistogram = async (frames: DataFrame[], options: Partial<PanelOptions> = {}) => {
  const { container } = render(
    getComponent(frames, 'bar', {
      zLevel: { series: SERIES_ZLEVEL, axis: AXIS_ZLEVEL },
      animation: { enabled: false },
      editorMode: 'advanced',
      seriesType: 'histogram',
      ...options,
    })
  );
  return getAxisCanvasEvents(container);
};

describe('cartesian histogram', () => {
  it('draws automatic buckets of one field', async () => {
    const { defaultEvents, axisEvents, seriesEvents } = await renderHistogram([
      values({ Height: heights }, 'lengthmm'),
    ]);
    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  it('draws the buckets of two fields over each other', async () => {
    const { defaultEvents, axisEvents, seriesEvents } = await renderHistogram(
      [values({ Height: heights, Taller: taller })],
      {
        bucketSize: 10,
      }
    );
    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  it.each([
    ['5 buckets with Bucket count 5', [values({ Height: heights })], { bucketCount: 5 }],
    [
      'buckets that start at 5 with Bucket offset 5',
      [values({ Height: heights })],
      { bucketSize: 10, bucketOffset: 5 },
    ],
    [
      'the values of two fields in one series with Combine series',
      [values({ Height: heights, Taller: taller })],
      { bucketSize: 10, combine: true },
    ],
  ] as Array<[string, DataFrame[], Partial<PanelOptions>]>)('draws %s', async (_name, frames, options) => {
    const { defaultEvents, axisEvents, seriesEvents } = await renderHistogram(frames, options);
    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  it('stacks the buckets of two fields with Stacking Normal', async () => {
    const { defaultEvents, axisEvents, seriesEvents } = await renderHistogram(
      [values({ Height: heights, Taller: taller })],
      {
        bucketSize: 10,
        stacking: StackingMode.Normal,
      }
    );
    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  it('draws a pre-bucketed frame with an empty bucket', async () => {
    const frame = toDataFrame({
      fields: [
        { name: 'xMin', type: FieldType.number, values: [0, 100, 200, 300], config: { unit: 'ms' } },
        { name: 'xMax', type: FieldType.number, values: [100, 200, 300, 400], config: { unit: 'ms' } },
        { name: 'count', type: FieldType.number, values: [12, 30, 0, 5] },
      ],
    });
    const { defaultEvents, axisEvents, seriesEvents } = await renderHistogram([frame]);
    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  it('draws the buckets in the field min and max', async () => {
    const { defaultEvents, axisEvents, seriesEvents } = await renderHistogram(
      [values({ Height: heights }, undefined, { min: 157.5, max: 182 })],
      { bucketSize: 5 }
    );
    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  it('stacks two stacking groups of field settings on their own', async () => {
    const stacking = (group: string) => ({ custom: { stacking: { mode: StackingMode.Normal, group } } });
    const { defaultEvents, axisEvents, seriesEvents } = await renderHistogram(
      [
        values({ Height: heights, Taller: taller }, undefined, stacking('A')),
        values({ Shorter: heights.map((value) => value - 7) }, undefined, stacking('B')),
      ],
      { bucketSize: 10 }
    );
    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  it.each([GraphGradientMode.Opacity, GraphGradientMode.Hue])(
    'draws the %s gradient of the field settings, with a fill opacity and a line width',
    async (gradientMode) => {
      const { defaultEvents, axisEvents, seriesEvents } = await renderHistogram(
        [values({ Height: heights }, undefined, { custom: { gradientMode, fillOpacity: 60, lineWidth: 2 } })],
        { bucketSize: 5 }
      );
      expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
        width,
        height,
      });
    }
  );

  it('draws the Scheme gradient of a continuous color scheme on the count axis', async () => {
    const config = {
      color: { mode: 'continuous-GrYlRd' },
      custom: { gradientMode: GraphGradientMode.Scheme, fillOpacity: 60, lineWidth: 2 },
    };
    const { defaultEvents, axisEvents, seriesEvents } = await renderHistogram(
      [values({ Height: heights }, undefined, config)],
      { bucketSize: 5 }
    );
    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  // The x range includes 0, so a border that ECharts puts where x is 0 would be in the middle of the plot (#411).
  it('draws no Label, no border and no ticks of the count axis with Placement Hidden', async () => {
    const { defaultEvents, axisEvents, seriesEvents } = await renderHistogram(
      [
        values({ Requests: [-2, -1, 0, 0, 1, 1, 1, 2, 3] }, undefined, {
          custom: { axisPlacement: AxisPlacement.Hidden, axisLabel: 'Requests', axisBorderShow: true },
        }),
      ],
      { bucketSize: 1 }
    );
    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  it.each([AxisPlacement.Left, AxisPlacement.Right])(
    'draws the Label and the border of the count axis with Placement %s',
    async (axisPlacement) => {
      const { defaultEvents, axisEvents, seriesEvents } = await renderHistogram(
        [
          values({ Requests: [-2, -1, 0, 0, 1, 1, 1, 2, 3] }, undefined, {
            custom: { axisPlacement, axisLabel: 'Requests', axisBorderShow: true },
          }),
        ],
        { bucketSize: 1 }
      );
      expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
        width,
        height,
      });
    }
  );

  it('draws the buckets of a heatmap-cells frame that has a bucket below 0', async () => {
    // A native histogram with a zero bucket (-0.001 to 0.001), the frame of issue 391.
    const frame = toDataFrame({
      meta: { type: DataFrameType.HeatmapCells },
      fields: [
        { name: 'xMax', type: FieldType.time, values: [1783137600000, 1783137600000, 1783137600000, 1783137600000] },
        { name: 'yMin', type: FieldType.number, values: [-0.001, 0.001, 0.002, 0.004] },
        { name: 'yMax', type: FieldType.number, values: [0.001, 0.002, 0.004, 0.008] },
        { name: 'count', type: FieldType.number, values: [40, 2, 8, 30] },
      ],
    });
    const { defaultEvents, axisEvents, seriesEvents } = await renderHistogram([frame]);
    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  it('draws the default zero threshold of a native histogram on a symlog x axis', async () => {
    // The frame of issue 476: 16 exponential buckets from 0.001 and the default zero threshold.
    const threshold = 2 ** -128;
    const yMin = [-threshold];
    const yMax = [threshold];
    const count = [40];
    for (let i = 0; i < 16; i++) {
      yMin.push(0.001 * 2 ** i);
      yMax.push(0.001 * 2 ** (i + 1));
      count.push(i + 1);
    }
    const frame = toDataFrame({
      meta: { type: DataFrameType.HeatmapCells },
      fields: [
        { name: 'xMax', type: FieldType.time, values: yMin.map(() => 1783137600000) },
        { name: 'yMin', type: FieldType.number, values: yMin },
        { name: 'yMax', type: FieldType.number, values: yMax },
        { name: 'count', type: FieldType.number, values: count },
      ],
    });
    const { defaultEvents, axisEvents, seriesEvents } = await renderHistogram([frame]);
    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  it('draws negative and positive exponential buckets on a symlog x axis', async () => {
    // Real Prometheus bounds for schema 1: 2 ** (k / 2), with six buckets on each side and a zero bucket.
    const yMin: number[] = [];
    const yMax: number[] = [];
    const count: number[] = [];
    for (let i = 5; i >= 0; i--) {
      yMin.push(-(2 ** ((i + 1) / 2)));
      yMax.push(-(2 ** (i / 2)));
      count.push(6 - i);
    }
    yMin.push(-1);
    yMax.push(1);
    count.push(40);
    for (let i = 0; i < 6; i++) {
      yMin.push(2 ** (i / 2));
      yMax.push(2 ** ((i + 1) / 2));
      count.push(i + 1);
    }
    const frame = toDataFrame({
      meta: { type: DataFrameType.HeatmapCells },
      fields: [
        { name: 'xMax', type: FieldType.time, values: yMin.map(() => 1783137600000) },
        { name: 'yMin', type: FieldType.number, values: yMin },
        { name: 'yMax', type: FieldType.number, values: yMax },
        { name: 'count', type: FieldType.number, values: count },
      ],
    });
    const { defaultEvents, axisEvents, seriesEvents } = await renderHistogram([frame]);
    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  it('draws the named buckets of a heatmap-rows frame on an ordinal axis', async () => {
    const frame = toDataFrame({
      meta: { type: DataFrameType.HeatmapRows },
      fields: [
        { name: 'time', type: FieldType.time, values: [1783137600000, 1783137660000, 1783137720000] },
        { name: '0.005', type: FieldType.number, values: [2, 3, 1] },
        { name: '0.01', type: FieldType.number, values: [5, 4, 6] },
        { name: '0.1', type: FieldType.number, values: [9, 12, 10] },
        { name: '1', type: FieldType.number, values: [3, 2, 4] },
        { name: '+Inf', type: FieldType.number, values: [1, 0, 1] },
      ],
    });
    const { defaultEvents, axisEvents, seriesEvents } = await renderHistogram([frame]);
    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  it('rotates long bucket labels with X tick rotation -45', async () => {
    // Start times in ms, one bucket for each hour. The date unit gives long x labels.
    const hours = [0, 0.5, 1, 1.2, 2, 2.2, 2.4, 3, 4, 4.2, 5, 6, 6.2, 7, 8, 9];
    const started = hours.map((hour) => 1783137600000 + hour * 3_600_000);
    const { defaultEvents, axisEvents, seriesEvents } = await renderHistogram(
      [values({ Started: started }, 'dateTimeAsIso')],
      { bucketSize: 3_600_000, xTickRotate: -45 }
    );
    expect(normalizeCanvasEvents([...axisEvents, ...seriesEvents])).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });
});
