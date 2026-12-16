import { DataHoverClearEvent, DataHoverEvent, EventBusSrv } from '@grafana/data';
import { act, render } from '@testing-library/react';
import { type EChartsType } from 'echarts';

import { getChart } from 'test/canvas';
import { getComponent, waitForFinished } from 'test/panel';
import { overlappingEdgesFrame, overlappingNodesFrame } from 'test/relations';
import { asPipelineWould, canvasOptions, graphNodePixel, hoverGraphNode } from 'test/relationsCanvas';
import { clickAt, dispatch, tooltipEl } from 'test/tooltipPointer';

// ZRender internals that are not in the public typings: the label of a mark, and its hover state.
interface LabelHost {
  hoverState?: number;
  getTextContent?(): { ignore?: boolean; style?: { text?: string } } | undefined;
}

/** Each label as text, its host's hover state (0 normal, 1 blur, 2 emphasis), and whether it is hidden. */
const labelStates = (chart: EChartsType) => {
  const states: string[] = [];
  chart.getZr().storage.traverse((el) => {
    const host = el as unknown as LabelHost;
    const label = host.getTextContent?.();
    if (label != null) {
      states.push(`${label.style?.text} state=${host.hoverState ?? 0} hidden=${label.ignore === true}`);
    }
  });
  return states.sort();
};

const renderGraph = async () => {
  const eventBus = new EventBusSrv();
  const { container } = render(
    getComponent(
      asPipelineWould([overlappingNodesFrame, overlappingEdgesFrame]),
      'graph',
      canvasOptions({ relationsShowEdgeValues: true }),
      undefined,
      { eventBus },
      'relations'
    )
  );
  const { chart } = getChart(container);
  await waitForFinished(chart);
  return { chart: chart!, eventBus };
};

/** The legend label of a node. */
const nodeName = (chart: EChartsType, dataIndex: number) =>
  (chart as unknown as { getModel(): { getSeriesByIndex(i: number): { getData(): { getName(i: number): string } } } })
    .getModel()
    .getSeriesByIndex(0)
    .getData()
    .getName(dataIndex);

/** The labels that are not on screen. */
const hiddenLabels = (chart: EChartsType) =>
  labelStates(chart)
    .filter((state) => state.endsWith('hidden=true'))
    .map((state) => state.split(' ')[0]);

const hoverLegendRow = async ({ chart, eventBus }: Awaited<ReturnType<typeof renderGraph>>, dataIndex: number) => {
  await act(async () => {
    eventBus.publish(new DataHoverEvent({ point: {}, dataId: nodeName(chart, dataIndex) }));
  });
  chart.getZr().flush();
};

const leaveLegend = async ({ chart, eventBus }: Awaited<ReturnType<typeof renderGraph>>) => {
  await act(async () => {
    eventBus.publish(new DataHoverClearEvent());
  });
  chart.getZr().flush();
};

describe('relations legend hover', () => {
  it('gives the node names and edge values the same state as a hover on the node, and the idle state after it', async () => {
    const hovered = await renderGraph();
    const idle = labelStates(hovered.chart);
    await hoverGraphNode(hovered.chart, 0);
    const onNode = labelStates(hovered.chart);
    // Guard against comparing two idle charts.
    expect(onNode).not.toEqual(idle);

    const legend = await renderGraph();
    const legendIdle = labelStates(legend.chart);
    await hoverLegendRow(legend, 0);

    expect(labelStates(legend.chart)).toEqual(onNode);

    // The pointer leaves the legend: the emphasis and the shown edge values go away.
    await leaveLegend(legend);

    expect(labelStates(legend.chart)).toEqual(legendIdle);
  });

  it('gives the pinned node its edge values back when the legend hover ends', async () => {
    const graph = await renderGraph();
    const idle = hiddenLabels(graph.chart);
    // Node `a` (index 0) reveals the hidden value. Node `c` (index 2) has no edge to `a`.
    const [x, y] = graphNodePixel(graph.chart, 0);
    await dispatch(graph.chart, 'mousemove', x, y);
    await clickAt(graph.chart, x, y);
    expect(tooltipEl()).not.toBeNull();
    await dispatch(graph.chart, 'mousemove', 1, 1);
    const pinned = hiddenLabels(graph.chart);
    // Guard: the pin shows a value that is hidden without it.
    expect(pinned).not.toEqual(idle);

    await hoverLegendRow(graph, 2);
    expect(hiddenLabels(graph.chart)).toEqual(idle);

    await leaveLegend(graph);
    expect(hiddenLabels(graph.chart)).toEqual(pinned);
  });
});
