import { graphic, helper, registerUpdateLifecycle, use } from 'echarts/core';

import { initializeECharts } from './runtime';

initializeECharts({ graphic, helper, registerUpdateLifecycle, use });

// `init` creates a chart instance bound to a DOM node. This module is imported
// statically by Panel.tsx, which is itself React.lazy-loaded (see
// lib/components/LazyPanel), so the registered ECharts bundle becomes a shared
// async chunk across the nested panels rather than being duplicated into each
// panel's entry.
export { init } from 'echarts/core';
export type { EChartsType } from 'echarts/core';

// Recovers the instance bound to a DOM node by `init`. Used by tests to gate on
// instance lifecycle events (e.g. 'finished') without threading the instance out
// of Panel. https://echarts.apache.org/en/api.html#echarts.getInstanceByDom
export { getInstanceByDom } from 'echarts/core';
