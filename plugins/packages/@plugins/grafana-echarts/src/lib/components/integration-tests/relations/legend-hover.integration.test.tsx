import { DataHoverClearEvent, DataHoverEvent, EventBusSrv } from '@grafana/data';
import { act, render } from '@testing-library/react';
import { type EChartsType } from 'echarts';

import { getChart } from 'test/canvas';
import { getComponent, waitForFinished } from 'test/panel';
import { overlappingEdgesFrame, overlappingNodesFrame } from 'test/relations';
import { asPipelineWould, canvasOptions, hoverGraphNode } from 'test/relationsCanvas';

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

/** The legend label of the first node. */
const firstNodeName = (chart: EChartsType) =>
  (chart as unknown as { getModel(): { getSeriesByIndex(i: number): { getData(): { getName(i: number): string } } } })
    .getModel()
    .getSeriesByIndex(0)
    .getData()
    .getName(0);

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
    await act(async () => {
      legend.eventBus.publish(new DataHoverEvent({ point: {}, dataId: firstNodeName(legend.chart) }));
    });
    legend.chart.getZr().flush();

    expect(labelStates(legend.chart)).toEqual(onNode);

    // The pointer leaves the legend: the emphasis and the shown edge values go away.
    await act(async () => {
      legend.eventBus.publish(new DataHoverClearEvent());
    });
    legend.chart.getZr().flush();

    expect(labelStates(legend.chart)).toEqual(legendIdle);
  });
});
