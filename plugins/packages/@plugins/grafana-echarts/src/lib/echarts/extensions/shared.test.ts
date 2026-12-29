import * as core from 'echarts/core';
import { LabelLayout } from 'echarts/features';
import { initializeECharts } from './initializeECharts';
import { defaultExtensions, defaultModules } from './shared';
import * as reveal from './reveal';

function makeRuntime() {
  const calls: string[] = [];
  const runtime = {
    graphic: { ...core.graphic, registerShape: jest.fn() },
    helper: core.helper,
    registerUpdateLifecycle: jest.fn((stage: string) => {
      calls.push(stage);
    }),
    use: jest.fn(() => {
      calls.push('use');
    }),
  };
  return { runtime, calls };
}

describe('initializeECharts', () => {
  it('installs the panel hooks around LabelLayout on each independent runtime', () => {
    for (const { runtime, calls } of [makeRuntime(), makeRuntime()]) {
      initializeECharts(runtime, defaultModules, defaultExtensions);
      expect(runtime.use).toHaveBeenCalledWith(expect.arrayContaining([LabelLayout]));
      expect(calls).toEqual(['series:layoutlabels', 'use', 'series:layoutlabels']);
      expect(runtime.graphic.registerShape).not.toHaveBeenCalled();
    }
  });

  it('reveals labels indexed by another module instance', () => {
    const chart = {};
    const label = { ignore: true, markRedraw: jest.fn(), getBoundingRect: jest.fn(), getComputedTransform: jest.fn() };
    reveal.setRevealIndex(chart, new Map([[reveal.markKey(0, 'node', 1), [label]]]));
    jest.isolateModules(() => {
      const other = jest.requireActual<typeof reveal>('./reveal');
      other.revealEdgeLabelsFor(chart, { seriesIndex: 0, dataType: 'node', dataIndex: 1 });
    });
    expect(label.ignore).toBe(false);
  });
});
