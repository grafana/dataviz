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

const valueAxis = {
  placement: 'custom.axisPlacement',
  label: 'custom.axisLabel',
  width: 'custom.axisWidth',
  gridShow: 'custom.axisGridShow',
  colorMode: 'custom.axisColorMode',
  borderShow: 'custom.axisBorderShow',
};
const cartesian = {
  'axes.x': { tickRotate: 'xTickRotate', tickLabelSpacing: 'xTickLabelSpacing' },
  'axes.y': valueAxis,
  'scales.y': {
    type: 'custom.scaleDistribution.type',
    log: 'custom.scaleDistribution.log',
    centeredZero: 'custom.axisCenteredZero',
    softMin: 'custom.axisSoftMin',
    softMax: 'custom.axisSoftMax',
  },
};
const heatmap = {
  'axes.y': { unit: 'yAxis.unit', decimals: 'yAxis.decimals', reverse: 'yAxis.reverse' },
  'scales.y': {
    min: 'yAxis.min',
    max: 'yAxis.max',
    type: 'rowsFrame.yBucketScale.type',
    log: 'rowsFrame.yBucketScale.log',
  },
  'scales.color': { placement: 'heatmapColorScale.placement' },
};
for (const type of ['line', 'bar', 'scatter', 'effectScatter', 'candlestick', 'boxplot']) {
  marks[type] = { ...marks[type], ...cartesian };
}
// Histogram bucket bounds determine the scale and the count axis starts at zero.
Object.assign(marks.histogram, {
  'axes.x': { tickRotate: 'xTickRotate' },
  'axes.y': valueAxis,
  'scales.y': { softMax: 'custom.axisSoftMax' },
});
marks.heatmap = heatmap;
marks.matrix = { 'scales.color': heatmap['scales.color'] };

export function lowerSettings(vizType, { options: groups, axes, scales, performance }, fieldConfig) {
  const options = performance ? { performance } : {};
  const coordinates = { axes, scales };
  const custom = {};
  const styles = marks[vizType];
  for (const [group, values] of Object.entries(groups ?? {})) {
    if (!styles?.[group]) {
      Object.assign(options, values);
    }
  }
  // Apply marks after panel settings so sibling paths such as performance.downsampling survive.
  for (const [group, paths] of Object.entries(styles ?? {})) {
    const [keyName, axis] = group.split('.');
    const settings = axis ? coordinates[keyName]?.[axis] : groups?.[group];
    for (const [key, value] of Object.entries(settings ?? {})) {
      const path = paths[key].split('.');
      let target = options;
      if (path[0] === 'custom') {
        target = custom;
        path.shift();
      }
      const name = path.pop();
      for (const part of path) {
        // Panel settings may share this branch with the caller's input.
        target[part] = { ...target[part] };
        target = target[part];
      }
      target[name] = name === 'barWidthFactor' ? value / 100 : value;
    }
  }
  if (Object.keys(custom).length) {
    fieldConfig = {
      overrides: [],
      ...fieldConfig,
      defaults: { ...fieldConfig?.defaults, custom: { ...fieldConfig?.defaults?.custom, ...custom } },
    };
  }
  return { options, fieldConfig };
}
