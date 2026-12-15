import { type ECElementEvent } from 'echarts/core';
import { applyTreemapBreadcrumb, treemapDrillDownNodeId, treemapRootNodeId } from './treemapDrillDown';

const event = (seriesType: string, data: unknown) => ({ seriesType, data }) as unknown as ECElementEvent;

describe('treemapDrillDownNodeId', () => {
  it('returns the id of a treemap parent node', () => {
    expect(treemapDrillDownNodeId(event('treemap', { id: '["a"]', children: [{ name: 'b' }] }))).toBe('["a"]');
  });

  it('returns undefined for a leaf, another series type or no event', () => {
    expect(treemapDrillDownNodeId(event('treemap', { id: '["a"]' }))).toBeUndefined();
    expect(treemapDrillDownNodeId(event('treemap', { id: '["a"]', children: [] }))).toBeUndefined();
    expect(treemapDrillDownNodeId(event('sunburst', { id: '["a"]', children: [{ name: 'b' }] }))).toBeUndefined();
    expect(treemapDrillDownNodeId(undefined)).toBeUndefined();
  });
});

describe('treemapRootNodeId', () => {
  it('reads a header click, a breadcrumb click, and nothing else', () => {
    expect(treemapRootNodeId({ targetNodeId: 'a' })).toBe('a');
    expect(treemapRootNodeId({ targetNode: { getId: () => 'b' } })).toBe('b');
    expect(treemapRootNodeId({ targetNode: { hostTree: {}, parentNode: {}, getId: () => 'c' } })).toBe('c');
    expect(treemapRootNodeId({ targetNode: { hostTree: {}, getId: () => 'All' } })).toBeUndefined();
    expect(treemapRootNodeId({})).toBeUndefined();
    expect(treemapRootNodeId(null)).toBeUndefined();
  });
});

describe('applyTreemapBreadcrumb', () => {
  const data = [
    { id: '["a"]', name: 'a', children: [{ id: '["a","b"]', name: 'b' }] },
    { id: '["c"]', name: 'c' },
  ];

  it('shows the breadcrumb only for a root id in the data and keeps its style', () => {
    const option = {
      series: [{ type: 'treemap', data, breadcrumb: { show: false, itemStyle: { color: 'gray' } } }, { type: 'line' }],
    };

    applyTreemapBreadcrumb(option, '["a","b"]');
    expect(option.series[0].breadcrumb).toEqual({ show: true, itemStyle: { color: 'gray' } });
    expect(option.series[1]).toEqual({ type: 'line' });

    applyTreemapBreadcrumb(option, '["missing"]');
    expect(option.series[0].breadcrumb).toEqual({ show: false, itemStyle: { color: 'gray' } });

    applyTreemapBreadcrumb(option);
    expect(option.series[0].breadcrumb).toEqual({ show: false, itemStyle: { color: 'gray' } });
  });
});
