import {
  type DataFrame,
  FieldColorModeId,
  type FieldConfig,
  type FieldConfigSource,
  FieldType,
  ThresholdsMode,
  toDataFrame,
} from '@grafana/data';
import { render } from '@testing-library/react';
import { normalizeCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { getComponent, getSeriesCanvasEvents, height, width } from 'test/panel';
import { type PanelOptions } from 'types';

// Multivariate canvas snapshots, mirroring `part-to-whole.canvas.test.tsx`.
// Both render types share the multivariate model — each number field is one
// `parallelAxis` / radar indicator, each row one polyline / polygon (colored by
// the row's palette color, or by the value of the Color by field) — so they share the render options below and
// differ only in the seriesType the panel resolves. Most cases exercise
// parallel, whose options are the richer set; the radar block at the bottom
// covers the other branch. Series are placed on SERIES_ZLEVEL, so only that
// series-layer draw call set is committed (the axes paint on the default layer);
// see `Panel.canvas.test.tsx` for the layered-capture rationale.
//
// Rendered in Advanced editor mode so the advanced options these tests exercise
// (layout, line width/opacity) are respected as-is. In Default mode
// `applyEditorModeDefaults` resets every advanced option to its default;
// `ANIMATION_ENABLED_DEFAULT` is `false`, so the animation stays off. The Default-mode
// reset itself is covered by the `applyEditorModeDefaults` unit tests.
const canvasOptions = (extra: Partial<PanelOptions> = {}): Partial<PanelOptions> => ({
  zLevel: { series: SERIES_ZLEVEL },
  animation: { enabled: false },
  editorMode: 'advanced',
  ...extra,
});

const renderChart =
  (seriesType: 'parallel' | 'radar') =>
  async (
    frames: Parameters<typeof getComponent>[0],
    options: Partial<PanelOptions> = {},
    fieldConfig?: FieldConfigSource,
    panelWidth = width
  ) => {
    const { container } = render(
      getComponent(
        frames,
        seriesType,
        canvasOptions(options),
        undefined,
        { width: panelWidth },
        'multivariate',
        fieldConfig
      )
    );
    return getSeriesCanvasEvents(container);
  };
const renderParallel = renderChart('parallel');
const renderRadar = renderChart('radar');

// The frame with a From thresholds scheme on its Power field: below 60 is green, from 60 is orange, from 80 is red.
// The scheme and the thresholds are on the field: `testFieldConfigRegistry` does not register thresholds.
const withPowerThresholds = (frame: DataFrame): DataFrame => {
  const config: FieldConfig = {
    color: { mode: FieldColorModeId.Thresholds },
    thresholds: {
      mode: ThresholdsMode.Absolute,
      steps: [
        { value: -Infinity, color: 'green' },
        { value: 60, color: 'orange' },
        { value: 80, color: 'red' },
      ],
    },
  };
  return { ...frame, fields: frame.fields.map((field) => (field.name === 'Power' ? { ...field, config } : field)) };
};

describe('multivariate (parallel) canvas renders', () => {
  // Each number field is one axis; each row is one polyline crossing them.
  const teamsFrame = toDataFrame({
    fields: [
      { name: 'team', type: FieldType.string, values: ['Team A', 'Team B', 'Team C'] },
      { name: 'Speed', type: FieldType.number, values: [80, 60, 70] },
      { name: 'Power', type: FieldType.number, values: [70, 90, 50] },
      { name: 'Range', type: FieldType.number, values: [60, 50, 85] },
      { name: 'Durability', type: FieldType.number, values: [90, 70, 60] },
    ],
  });

  describe('base', () => {
    // One axis per number field, one polyline per row — the default render the
    // other cases build on.
    it('one axis per number field, one polyline per row', async () => {
      const { defaultEvents, seriesEvents } = await renderParallel([teamsFrame]);

      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, {
        width,
        height,
      });
    });
  });

  describe('color by', () => {
    // Each polyline takes the threshold color of its Power value: 70 is orange, 90 is red, 50 is green.
    it('the threshold color of the Color by field on each polyline', async () => {
      const { defaultEvents, seriesEvents } = await renderParallel([withPowerThresholds(teamsFrame)], {
        colorByField: 'Power',
      });

      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, {
        width,
        height,
      });
    });
  });

  describe('smooth', () => {
    // The Default-tier "Smooth" toggle curves each polyline through its axis
    // crossings (ECharts `series.smooth`) instead of straight segments.
    it('curves the polylines through the axis crossings', async () => {
      const { defaultEvents, seriesEvents } = await renderParallel([teamsFrame], { parallelSmooth: true });

      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, {
        width,
        height,
      });
    });
  });

  describe('layout', () => {
    // Vertical layout stacks the axes top-to-bottom (ECharts `parallel.layout`),
    // so the polylines run down the panel; the default horizontal is covered above.
    it('vertical (axes top-to-bottom)', async () => {
      const { defaultEvents, seriesEvents } = await renderParallel([teamsFrame], { parallelLayout: 'vertical' });

      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, {
        width,
        height,
      });
    });
  });

  describe('line style', () => {
    // Advanced `series.lineStyle.width`: thicker polylines.
    it('line width', async () => {
      const { defaultEvents, seriesEvents } = await renderParallel([teamsFrame], { parallelLineWidth: 4 });

      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, {
        width,
        height,
      });
    });

    // Advanced `series.lineStyle.opacity` (0–100 scaled to 0–1): translucent
    // polylines to de-clutter dense bundles.
    it('line opacity', async () => {
      const { defaultEvents, seriesEvents } = await renderParallel([teamsFrame], { parallelLineOpacity: 50 });

      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, {
        width,
        height,
      });
    });
  });

  describe('color', () => {
    // A byName fixed-color override pins line 'Team B'. It names a row, so the
    // chart reads it from the `fieldConfig` by name, as pie slices do.
    it('byName fixed-color override', async () => {
      const fieldConfig: FieldConfigSource = {
        defaults: {},
        overrides: [
          {
            matcher: { id: 'byName', options: 'Team B' },
            properties: [{ id: 'color', value: { mode: 'fixed', fixedColor: 'red' } }],
          },
        ],
      };
      const { defaultEvents, seriesEvents } = await renderParallel([teamsFrame], {}, fieldConfig);

      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, {
        width,
        height,
      });
    });
  });

  // Issue #782: long axis names in a narrow panel stay inside the canvas.
  describe('narrow panel, long axis names', () => {
    const narrowWidth = 240;
    const hostsFrame = toDataFrame({
      fields: [
        { name: 'host', type: FieldType.string, values: ['web-01', 'db-01'] },
        { name: 'CPU %', type: FieldType.number, values: [62, 81] },
        { name: 'Memory %', type: FieldType.number, values: [71, 88] },
        { name: 'Disk %', type: FieldType.number, values: [34, 77] },
        { name: 'Network Mbit/s', type: FieldType.number, values: [410, 220] },
      ],
    });

    it('horizontal', async () => {
      const { defaultEvents, seriesEvents } = await renderParallel([hostsFrame], {}, undefined, narrowWidth);

      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, {
        width: narrowWidth,
        height,
      });
    });

    it('vertical', async () => {
      const { defaultEvents, seriesEvents } = await renderParallel(
        [hostsFrame],
        { parallelLayout: 'vertical' },
        undefined,
        narrowWidth
      );

      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, {
        width: narrowWidth,
        height,
      });
    });
  });

  describe('field Min and Max', () => {
    // Speed runs 0 to 75, so its lines cross lower on that axis only. Team A (80) is
    // above Max and crosses at the top end of the axis.
    it('sets the range of one axis and keeps a value above Max on the axis', async () => {
      const frame = toDataFrame({
        fields: teamsFrame.fields.map((field) =>
          field.name === 'Speed' ? { ...field, config: { min: 0, max: 75 } } : field
        ),
      });

      const { defaultEvents, seriesEvents } = await renderParallel([frame]);

      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, {
        width,
        height,
      });
    });
  });

  describe('field Reverse', () => {
    // Speed has its largest value at the bottom, so its lines cross that axis in the opposite order.
    it('reverses one axis', async () => {
      const frame = toDataFrame({
        fields: teamsFrame.fields.map((field) =>
          field.name === 'Speed' ? { ...field, config: { custom: { axisReverse: true } } } : field
        ),
      });

      const { defaultEvents, seriesEvents } = await renderParallel([frame]);

      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, {
        width,
        height,
      });
    });
  });

  describe('edge cases', () => {
    // One row → a single polyline across the axes.
    it('single line (one row)', async () => {
      const singleFrame = toDataFrame({
        fields: [
          { name: 'team', type: FieldType.string, values: ['Team A'] },
          { name: 'Speed', type: FieldType.number, values: [80] },
          { name: 'Power', type: FieldType.number, values: [70] },
          { name: 'Range', type: FieldType.number, values: [60] },
          { name: 'Durability', type: FieldType.number, values: [90] },
        ],
      });

      const { defaultEvents, seriesEvents } = await renderParallel([singleFrame]);

      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, {
        width,
        height,
      });
    });

    // A null value skips that axis on the parallel line: the line goes straight
    // from the axis before to the axis after, with no break.
    it('null gap (a missing value breaks the polyline)', async () => {
      const gapFrame = toDataFrame({
        fields: [
          { name: 'team', type: FieldType.string, values: ['Team A', 'Team B'] },
          { name: 'Speed', type: FieldType.number, values: [80, 60] },
          { name: 'Power', type: FieldType.number, values: [null, 90] },
          { name: 'Range', type: FieldType.number, values: [60, 50] },
          { name: 'Durability', type: FieldType.number, values: [90, 70] },
        ],
      });

      const { defaultEvents, seriesEvents } = await renderParallel([gapFrame]);

      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, {
        width,
        height,
      });
    });
  });
});

// The family's other render type, over the same frames. Radar's web size is a
// percentage of the canvas rather than a layout box (see `getRadarComponent`),
// so the polygon vertices in this snapshot are what pins the radius down —
// there is no axis-layer geometry to assert against.
// The `highlight` action is what a hover and a legend hover dispatch. The other rows draw dimmed.
describe('multivariate row highlight canvas renders', () => {
  const teamsFrame = toDataFrame({
    fields: [
      { name: 'team', type: FieldType.string, values: ['Team A', 'Team B', 'Team C'] },
      { name: 'Speed', type: FieldType.number, values: [80, 60, 70] },
      { name: 'Power', type: FieldType.number, values: [70, 90, 50] },
      { name: 'Range', type: FieldType.number, values: [60, 50, 85] },
    ],
  });

  it.each(['radar', 'parallel'] as const)('a highlighted %s row, the other rows dimmed', async (seriesType) => {
    const { container } = render(
      getComponent([teamsFrame], seriesType, canvasOptions(), undefined, undefined, 'multivariate')
    );
    const { defaultEvents, seriesEvents } = await getSeriesCanvasEvents(container, (chart) =>
      chart.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: 1 })
    );

    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });
});

describe('multivariate (radar) canvas renders', () => {
  const teamsFrame = toDataFrame({
    fields: [
      { name: 'team', type: FieldType.string, values: ['Team A', 'Team B'] },
      { name: 'Speed', type: FieldType.number, values: [80, 60] },
      { name: 'Power', type: FieldType.number, values: [70, 90] },
      { name: 'Range', type: FieldType.number, values: [60, 50] },
      { name: 'Durability', type: FieldType.number, values: [90, 70] },
    ],
  });

  it('one polygon per row, filling the canvas', async () => {
    const { container } = render(
      getComponent([teamsFrame], 'radar', canvasOptions(), undefined, undefined, 'multivariate', undefined)
    );
    const { defaultEvents, seriesEvents } = await getSeriesCanvasEvents(container);

    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  // Each polygon takes the threshold color of its Power value: 70 is orange, 90 is red.
  it('the threshold color of the Color by field on each polygon', async () => {
    const { defaultEvents, seriesEvents } = await renderRadar([withPowerThresholds(teamsFrame)], {
      colorByField: 'Power',
    });

    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  // The web and the indicator names paint on the default layer, while the polygons
  // are on SERIES_ZLEVEL. Render without the split, as a dashboard does, so one
  // baseline commits the themed web. The series baselines above still pin the
  // polygon geometry.
  it('themes the web on the default layer', async () => {
    const { container } = render(
      getComponent(
        [teamsFrame],
        'radar',
        canvasOptions({ zLevel: undefined }),
        undefined,
        undefined,
        'multivariate',
        undefined
      )
    );
    const { defaultEvents } = await getSeriesCanvasEvents(container);

    expect(normalizeCanvasEvents(defaultEvents)).toMatchCanvasSnapshot([], {
      width,
      height,
    });
  });

  // Speed runs 70 to 160, so its vertices are near the center on that axis only.
  // Team B (60) is below Min and draws at the center, not on the opposite side.
  it('field Min and Max set the range of one axis and keep a value below Min at the center', async () => {
    const frame = toDataFrame({
      fields: teamsFrame.fields.map((field) =>
        field.name === 'Speed' ? { ...field, config: { min: 70, max: 160 } } : field
      ),
    });
    const { container } = render(
      getComponent([frame], 'radar', canvasOptions(), undefined, undefined, 'multivariate', undefined)
    );
    const { defaultEvents, seriesEvents } = await getSeriesCanvasEvents(container);

    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, {
      width,
      height,
    });
  });

  // The web and the indicator names paint on the default layer. A test of an option that
  // changes them renders without the layer split, so the baseline has the full chart.
  const fullChart: Partial<PanelOptions> = { zLevel: undefined };

  describe('options', () => {
    it('fill area', async () => {
      const { defaultEvents, seriesEvents } = await renderRadar([teamsFrame], { radarFillArea: true });

      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
    });

    it('shape Circle', async () => {
      const { defaultEvents } = await renderRadar([teamsFrame], { ...fullChart, radarShape: 'circle' });

      expect(normalizeCanvasEvents(defaultEvents)).toMatchCanvasSnapshot([], { width, height });
    });

    it('line width', async () => {
      const { defaultEvents, seriesEvents } = await renderRadar([teamsFrame], { radarLineWidth: 4 });

      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
    });

    it('symbol size', async () => {
      const { defaultEvents, seriesEvents } = await renderRadar([teamsFrame], { radarSymbolSize: 12 });

      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
    });

    it('rings', async () => {
      const { defaultEvents } = await renderRadar([teamsFrame], { ...fullChart, radarSplitNumber: 3 });

      expect(normalizeCanvasEvents(defaultEvents)).toMatchCanvasSnapshot([], { width, height });
    });

    // Eight axes, each with the unit of its own field: the densest radar that must stay readable.
    it('tick labels', async () => {
      const units = ['percent', 'ms', 'bytes', 'short', 'percent', 'ms', 'bytes', 'short'];
      const frame = toDataFrame({
        fields: [
          { name: 'team', type: FieldType.string, values: ['Team A', 'Team B'] },
          ...units.map((unit, index) => ({
            name: `Axis ${index + 1}`,
            type: FieldType.number,
            values: [40 + index * 5, 80 - index * 5],
            config: { unit, min: 0, max: 100 },
          })),
        ],
      });
      const { defaultEvents } = await renderRadar([frame], { ...fullChart, radarTickLabels: true });

      expect(normalizeCanvasEvents(defaultEvents)).toMatchCanvasSnapshot([], { width, height });
    });
  });

  // The byName override names a row, as in the parallel suite.
  it('byName fixed-color override', async () => {
    const fieldConfig: FieldConfigSource = {
      defaults: {},
      overrides: [
        {
          matcher: { id: 'byName', options: 'Team B' },
          properties: [{ id: 'color', value: { mode: 'fixed', fixedColor: 'red' } }],
        },
      ],
    };
    const { defaultEvents, seriesEvents } = await renderRadar([teamsFrame], {}, fieldConfig);

    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });

  // Issue #904: the radar cuts the long names at the edge of the canvas at this width.
  it('narrow panel, long axis names', async () => {
    const narrowWidth = 240;
    const hostsFrame = toDataFrame({
      fields: [
        { name: 'host', type: FieldType.string, values: ['web-01', 'db-01'] },
        { name: 'CPU %', type: FieldType.number, values: [62, 81] },
        { name: 'Memory %', type: FieldType.number, values: [71, 88] },
        { name: 'Disk %', type: FieldType.number, values: [34, 77] },
        { name: 'Network Mbit/s', type: FieldType.number, values: [410, 220] },
      ],
    });
    const { defaultEvents } = await renderRadar([hostsFrame], fullChart, undefined, narrowWidth);

    expect(normalizeCanvasEvents(defaultEvents)).toMatchCanvasSnapshot([], { width: narrowWidth, height });
  });

  describe('edge cases', () => {
    it('single polygon (one row)', async () => {
      const singleFrame = toDataFrame({
        fields: teamsFrame.fields.map((field) => ({ ...field, values: field.values.slice(0, 1) })),
      });
      const { defaultEvents, seriesEvents } = await renderRadar([singleFrame]);

      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
    });

    // Issue #920: ECharts draws the vertex of a null value at the center of the web, not a gap.
    it('null value (the vertex is at the center)', async () => {
      const gapFrame = toDataFrame({
        fields: teamsFrame.fields.map((field) => (field.name === 'Power' ? { ...field, values: [null, 90] } : field)),
      });
      const { defaultEvents, seriesEvents } = await renderRadar([gapFrame]);

      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
    });
  });
});
