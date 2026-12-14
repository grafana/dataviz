import * as core from 'echarts/core';
import { LabelLayout } from 'echarts/features';

import { initializeECharts } from './runtime';
import type * as runtimeModule from './runtime';

function makeRuntime() {
  const calls: string[] = [];
  const runtime = {
    ...core,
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
