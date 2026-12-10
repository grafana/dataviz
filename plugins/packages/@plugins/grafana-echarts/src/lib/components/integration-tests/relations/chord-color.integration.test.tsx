import {
  type FieldConfigSource,
  FieldColorModeId,
  FieldType,
  ThresholdsMode,
  toDataFrame,
  type ThresholdsConfig,
} from '@grafana/data';
import { type CanvasRenderingContext2DEvent } from 'jest-canvas-mock';

import { readCanvasLayer, SERIES_LAYER_SELECTOR } from 'test/canvas';
import { edgesFrame, nodesFrame } from 'test/relations';
import { renderRelations } from 'test/relationsCanvas';

const fixedEdgeColor = '#ff00ff';

const edgeOverride: FieldConfigSource = {
  defaults: {},
  overrides: [
    {
      matcher: { id: 'byName', options: 'e1' },
      properties: [{ id: 'color', value: { mode: 'fixed', fixedColor: fixedEdgeColor } }],
    },
  ],
};

const thresholds: ThresholdsConfig = {
  mode: ThresholdsMode.Absolute,
  steps: [
    { value: -Infinity, color: 'green' },
    { value: 40, color: 'orange' },
    { value: 70, color: 'red' },
  ],
};

const colorNodes = toDataFrame({
  name: 'nodes',
  fields: [
    { name: 'id', type: FieldType.string, values: ['a', 'b', 'c'] },
    { name: 'mainstat', type: FieldType.number, values: [10, 50, 90], config: { thresholds } },
  ],
});

const colorEdges = toDataFrame({
  name: 'edges',
  fields: [
    { name: 'id', type: FieldType.string, values: ['e1', 'e2'] },
    { name: 'source', type: FieldType.string, values: ['a', 'b'] },
    { name: 'target', type: FieldType.string, values: ['b', 'c'] },
    { name: 'mainstat', type: FieldType.number, values: [20, 80], config: { thresholds } },
  ],
});

const literalSchemes = [
  { name: 'fixed', color: { mode: FieldColorModeId.Fixed, fixedColor: 'red' } },
  { name: 'shades', color: { mode: FieldColorModeId.Shades, fixedColor: 'blue' } },
  { name: 'thresholds', color: { mode: FieldColorModeId.Thresholds } },
  { name: 'continuous', color: { mode: FieldColorModeId.ContinuousGrYlRd } },
];

const withScheme = (color: FieldConfigSource['defaults']['color']): FieldConfigSource => ({
  defaults: {},
  overrides: [
    {
      matcher: { id: 'byType', options: 'number' },
      properties: [{ id: 'color', value: color }],
    },
  ],
});

const fillColors = (events: CanvasRenderingContext2DEvent[]): string[] =>
  events.flatMap((event) => (event.type === 'fillStyle' ? [String(event.props.value)] : []));

const strokeColors = (events: CanvasRenderingContext2DEvent[]): string[] =>
  events.flatMap((event) => (event.type === 'strokeStyle' ? [String(event.props.value)] : []));

const renderFixedEdge = (beforeCapture?: Parameters<typeof renderRelations>[0]['beforeCapture']) =>
  renderRelations({
    frames: [nodesFrame, edgesFrame],
    variant: 'chord',
    fieldConfig: edgeOverride,
    beforeCapture,
  });

describe('relations chord edge color', () => {
  it('draws a gradient between the ribbon endpoints', async () => {
    const gradientCalls = async (relationsLinkColor: 'source' | 'gradient') => {
      const { seriesEvents } = await renderRelations({
        frames: [nodesFrame, edgesFrame],
        variant: 'chord',
        options: { relationsLinkColor },
      });
      return seriesEvents.filter((event) => event.type === 'createLinearGradient').length;
    };

    expect(await gradientCalls('gradient')).toBeGreaterThan(0);
    expect(await gradientCalls('source')).toBe(0);
  });

  it.each([
    { name: 'no ribbon', hover: false },
    // ECharts paints a ribbon with emphasis from a copy of the gradient.
    { name: 'one ribbon', hover: true },
  ])('draws each gradient along its ribbon after a resize while $name has emphasis', async ({ hover }) => {
    type RibbonLayout = Record<'s1' | 's2' | 't1' | 't2', number[]>;
    const axes: number[][] = [];
    const expected: number[][] = [];
    await renderRelations({
      frames: [nodesFrame, edgesFrame],
      variant: 'chord',
      options: { relationsLinkColor: 'gradient' },
      // Read the paint of one resize. The repaint of the capture helper is a second render, which hides the defect.
      beforeCapture: (chart) => {
        if (hover) {
          chart.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: 0, dataType: 'edge' });
        }
        chart.getZr().flush();
        const paintedBefore = readCanvasLayer(chart.getDom(), SERIES_LAYER_SELECTOR).length;
        chart.resize({ width: 200, height: 150 });
        chart.getZr().flush();
        for (const event of readCanvasLayer(chart.getDom(), SERIES_LAYER_SELECTOR).slice(paintedBefore)) {
          if (event.type === 'createLinearGradient') {
            axes.push(Object.values(event.props));
          }
        }
        const edgeData = (
          chart as unknown as {
            getModel(): {
              getSeriesByIndex(index: number): {
                getEdgeData(): { count(): number; getItemLayout(index: number): RibbonLayout };
              };
            };
          }
        )
          .getModel()
          .getSeriesByIndex(0)
          .getEdgeData();
        for (let index = 0; index < edgeData.count(); index++) {
          const { s1, s2, t1, t2 } = edgeData.getItemLayout(index);
          expected.push([(s1[0] + s2[0]) / 2, (s1[1] + s2[1]) / 2, (t1[0] + t2[0]) / 2, (t1[1] + t2[1]) / 2]);
        }
      },
    });

    expect(axes).toHaveLength(expected.length);
    // A ribbon with emphasis paints last, so compare the axes in a fixed order.
    const byStart = (a: number[], b: number[]) => a[0] - b[0];
    expect(axes.sort(byStart).flat()).toEqual(
      expected
        .sort(byStart)
        .flat()
        .map((value) => expect.closeTo(value))
    );
  });

  it.each(['source', 'target'] as const)(
    'does not touch the states of a %s ribbon during a resize',
    async (relationsLinkColor) => {
      const clearStates = jest.fn();
      await renderRelations({
        frames: [nodesFrame, edgesFrame],
        variant: 'chord',
        options: { relationsLinkColor },
        beforeCapture: (chart) => {
          chart.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: 0, dataType: 'edge' });
          const ribbon = (
            chart as unknown as {
              getModel(): {
                getSeriesByIndex(index: number): {
                  getEdgeData(): { getItemGraphicEl(index: number): { clearStates(noAnimation?: boolean): void } };
                };
              };
            }
          )
            .getModel()
            .getSeriesByIndex(0)
            .getEdgeData()
            .getItemGraphicEl(0);
          const original = ribbon.clearStates.bind(ribbon);
          ribbon.clearStates = (noAnimation) => {
            clearStates(noAnimation);
            original(noAnimation);
          };
          chart.resize({ width: 200, height: 150 });
        },
      });

      // ECharts calls `clearStates` with no argument. Only the gradient correction passes `true`.
      expect(clearStates).toHaveBeenCalled();
      expect(clearStates).not.toHaveBeenCalledWith(true);
    }
  );

  it.each(literalSchemes)('fills every edge color from the $name scheme', async ({ color }) => {
    const { seriesEvents } = await renderRelations({
      frames: [colorNodes, colorEdges],
      variant: 'chord',
      fieldConfig: withScheme(color),
    });

    const edgeColors = strokeColors(seriesEvents);
    expect(edgeColors.length).toBeGreaterThan(0);
    expect(fillColors(seriesEvents)).toEqual(expect.arrayContaining(edgeColors));
  });

  it('fills a ribbon with its fixed field color', async () => {
    const { seriesEvents } = await renderFixedEdge();

    expect(fillColors(seriesEvents)).toContain(fixedEdgeColor);
  });

  it('keeps the fixed fill while the ribbon has emphasis', async () => {
    const { seriesEvents } = await renderFixedEdge((chart) =>
      chart.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: 0, dataType: 'edge' })
    );

    expect(fillColors(seriesEvents)).toContain(fixedEdgeColor);
  });

  it('keeps the fixed fill while another ribbon has emphasis', async () => {
    const { seriesEvents } = await renderFixedEdge((chart) =>
      chart.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: 3, dataType: 'edge' })
    );

    expect(fillColors(seriesEvents)).toContain(fixedEdgeColor);
  });
});
