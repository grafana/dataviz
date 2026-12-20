import * as core from 'echarts/core';
import { LabelLayout } from 'echarts/features';

import { initializeECharts } from './runtime';
import type * as runtimeModule from './runtime';

import * as edgeLabels from './runtime/edgeLabels';
import * as reveal from './runtime/reveal';

jest.mock('./runtime/edgeLabels', () => {
  const actual = jest.requireActual<typeof edgeLabels>('./runtime/edgeLabels');
  return {
    registerEdgeLabelFadeIn: jest.fn(actual.registerEdgeLabelFadeIn),
    registerEdgeLabelLayout: jest.fn(actual.registerEdgeLabelLayout),
  };
});

function makeRuntime() {
  const calls: string[] = [];
  const runtime = {
    graphic: core.graphic,
    helper: core.helper,
    registerUpdateLifecycle: jest.fn((stage: string) => {
      calls.push(stage);
    }),
    use: jest.fn((modules) => {
      expect(modules).toContain(LabelLayout);
      calls.push('LabelLayout');
    }),
  };
  return { runtime, calls };
}

describe('initializeECharts', () => {
  it('registers hooks in order once per runtime across module wrappers', () => {
    const first = makeRuntime();
    const second = makeRuntime();
    initializeECharts(first.runtime);
    jest.isolateModules(() => {
      const other = jest.requireActual<typeof runtimeModule>('./runtime');
      expect(other.initializeECharts).not.toBe(initializeECharts);
      other.initializeECharts({ ...first.runtime });
    });
    initializeECharts(second.runtime);
    const expected = [
      'series:layoutlabels',
      'LabelLayout',
      'series:layoutlabels',
      'series:afterupdate',
      'series:beforeupdate',
    ];
    expect(first.calls).toEqual(expected);
    expect(second.calls).toEqual(expected);
  });

  it('registers fade-in before LabelLayout and edge-label layout after it', () => {
    const fade = jest.mocked(edgeLabels.registerEdgeLabelFadeIn).mockClear();
    const layout = jest.mocked(edgeLabels.registerEdgeLabelLayout).mockClear();
    const { runtime } = makeRuntime();
    initializeECharts(runtime);
    const [useOrder] = runtime.use.mock.invocationCallOrder;
    expect(fade.mock.invocationCallOrder[0]).toBeLessThan(useOrder);
    expect(layout.mock.invocationCallOrder[0]).toBeGreaterThan(useOrder);
  });

  it('reveals labels indexed by another module instance', () => {
    const chart = {};
    const label = { ignore: true, markRedraw: jest.fn(), getBoundingRect: jest.fn(), getComputedTransform: jest.fn() };
    reveal.setRevealIndex(chart, new Map([[reveal.markKey(0, 'node', 1), [label]]]));
    jest.isolateModules(() => {
      const other = jest.requireActual<typeof reveal>('./runtime/reveal');
      other.revealEdgeLabelsFor(chart, { seriesIndex: 0, dataType: 'node', dataIndex: 1 });
    });
    expect(label.ignore).toBe(false);
  });

  it('rejects a second attempt after a partial registration', () => {
    const { runtime } = makeRuntime();
    runtime.use.mockImplementation(() => {
      throw new Error('registration failed');
    });
    expect(() => initializeECharts(runtime)).toThrow('registration failed');
    expect(() => initializeECharts(runtime)).toThrow('incomplete');
    expect(runtime.registerUpdateLifecycle).toHaveBeenCalledTimes(1);
  });

  it('refuses a runtime initialized by an incompatible revision', () => {
    const { runtime } = makeRuntime();
    Object.defineProperty(runtime.use, Symbol.for('@grafana/echarts-initializer'), {
      value: { revision: 2, ready: true },
    });
    expect(() => initializeECharts(runtime)).toThrow('Incompatible');
    expect(runtime.registerUpdateLifecycle).not.toHaveBeenCalled();
  });
});
