import type * as core from 'echarts/core';
import type { EChartsExtension } from './initializeECharts';

type Point = [x: number, y: number];

const isLine = (layout: unknown): layout is [Point, Point, Point?] => Array.isArray(layout);

function curveToSide(line: unknown, curveness?: number): void {
  if (curveness && isLine(line)) {
    const [[x1, y1], [x2, y2], [x, y] = [(x1 + x2) / 2, (y1 + y2) / 2]] = line;
    line[2] = [x + curveness * (y2 - y1), y + curveness * (x1 - x2)];
  }
}

function install(runtime: Pick<typeof core, 'use'>): void {
  runtime.use(({ registerLayout, PRIORITY }) => {
    registerLayout(PRIORITY.VISUAL.POST_CHART_LAYOUT + 1, {
      seriesType: 'graph',
      overallReset: (ecModel) =>
        ecModel.eachSeriesByType('graph', (series) => {
          series.getData().graph?.eachEdge((edge) => {
            const curveness = edge.getModel<{ sideCurveness?: number }>().get('sideCurveness');
            curveToSide(edge.getLayout(), curveness);
          });
        }),
    });
  });
}

export const registerGraphSideCurveness: EChartsExtension = {
  id: '@grafana/graph-side-curveness',
  revision: 1,
  afterUse: install,
};
