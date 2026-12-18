// Public mark settings and the native paths that implement them. The schema
// generator and both renderer entries use the same mapping.
const points = { size: 'pointSize' };
export const marks = {
  bar: {
    bar: {
      width: 'barWidth',
      groupWidth: 'groupWidth',
      radius: 'barRadius',
      includeZero: 'barsIncludeZero',
      fillOpacity: 'barFillOpacity',
      borderWidth: 'lineWidth',
      alignment: 'custom.barAlignment',
    },
  },
  histogram: { bar: { width: 'barWidth', fillOpacity: 'barFillOpacity', borderWidth: 'custom.lineWidth' } },
  gauge: { bar: { width: 'barWidthFactor' } },
  line: {
    line: {
      width: 'lineWidth',
      fillOpacity: 'fillOpacity',
      style: 'custom.lineStyle',
      interpolation: 'custom.lineInterpolation',
      spanNulls: 'custom.spanNulls',
    },
    point: { ...points, show: 'performance.showPoints' },
  },
  scatter: { point: points },
  effectScatter: { point: points },
  radar: { line: { width: 'radarLineWidth' }, point: { size: 'radarSymbolSize' } },
  parallel: { line: { width: 'parallelLineWidth', opacity: 'parallelLineOpacity', smooth: 'parallelSmooth' } },
  bubble: { point: { maxSize: 'streamBubbleMaxSize' } },
};

export function lowerSettings(vizType, groups, fieldConfig) {
  const options = {};
  const custom = {};
  const styles = marks[vizType];
  for (const [group, values] of Object.entries(groups ?? {})) {
    if (!styles?.[group]) {
      Object.assign(options, values);
    }
  }
  // Apply marks after panel settings so sibling paths such as performance.downsampling survive.
  for (const [group, paths] of Object.entries(styles ?? {})) {
    for (const [key, value] of Object.entries(groups?.[group] ?? {})) {
      const [root, child] = paths[key].split('.');
      if (root === 'custom') {
        custom[child] = value;
      } else if (child) {
        options[root] = { ...options[root], [child]: value };
      } else {
        options[root] = root === 'barWidthFactor' ? value / 100 : value;
      }
    }
  }
  if (Object.keys(custom).length) {
    fieldConfig = { overrides: [], ...fieldConfig, defaults: { ...fieldConfig?.defaults, custom } };
  }
  return { options, fieldConfig };
}
