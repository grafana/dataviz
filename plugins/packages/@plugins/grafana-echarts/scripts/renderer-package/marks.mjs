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
  grid: 'custom.axisGridShow',
  colorMode: 'custom.axisColorMode',
  border: 'custom.axisBorderShow',
};
const cartesian = {
  'axes.x': { tickRotation: 'xTickRotate', tickSpacing: 'xTickLabelSpacing' },
  'axes.y': valueAxis,
  'scales.y': {
    type: 'custom.scaleDistribution.type',
    base: 'custom.scaleDistribution.log',
    centerZero: 'custom.axisCenteredZero',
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
    base: 'rowsFrame.yBucketScale.log',
  },
  'scales.color': { placement: 'heatmapColorScale.placement' },
};
for (const type of ['line', 'bar', 'scatter', 'effectScatter', 'candlestick', 'boxplot']) {
  marks[type] = { ...marks[type], ...cartesian };
}
// Histogram bucket bounds determine the scale and the count axis starts at zero.
Object.assign(marks.histogram, {
  'axes.x': { tickRotation: 'xTickRotate' },
  'axes.y': valueAxis,
  'scales.y': { softMax: 'custom.axisSoftMax' },
});
marks.heatmap = heatmap;
marks.matrix = { 'scales.color': heatmap['scales.color'] };

// Catalog paths shared by several families can have different public parents.
// Keep these aliases at the catalog boundary so the renderer only sees native names.
export const optionPaths = {
  bucketCount: 'histogram.bucketCount',
  bucketSize: 'histogram.bucketSize',
  bucketOffset: 'histogram.bucketOffset',
  combine: 'histogram.combine',
  colWidth: 'timeline.columnWidth',
  boxplotShowMean: 'boxplot.showMean',
  radarShape: 'radar.shape',
  radarFillArea: 'radar.fillArea',
  radarSplitNumber: 'radar.splitNumber',
  hierarchyLevels: 'hierarchy.levels',
  hierarchyLeafDepth: 'hierarchy.leafDepth',
  funnelAlign: 'funnel.alignment',
  funnelGap: 'funnel.gap',
  funnelMinSize: 'funnel.minSize',
  funnelMaxSize: 'funnel.maxSize',
  funnelLabelPosition: 'funnel.labels.position',
  heatmapLayout: 'heatmap.layout',
  heatmapColorScheme: 'heatmap.color.scheme',
  streamLayerSource: 'stream.layerSource',
  streamShowLabels: 'stream.showLabels',
  streamBoundaryGap: 'stream.boundaryGap',
  streamFillOpacity: 'stream.fillOpacity',
  streamBorderWidth: 'stream.borderWidth',
  streamEmphasisFocus: 'stream.emphasisFocus',
  labelPosition: 'pie.labels.position',
  labelFontSize: 'pie.labels.fontSize',
  labelOverflow: 'pie.labels.overflow',
  minShowLabelAngle: 'pie.labels.minAngle',
  avoidLabelOverlap: 'pie.labels.avoidOverlap',
  labelColor: 'pie.labels.color',
  labelTextShadow: 'pie.labels.textShadow',
  labelTextStroke: 'pie.labels.textStroke',
  sliceBorderWidth: 'pie.border.width',
  sliceBorderRadius: 'pie.border.radius',
  relationsNodeSize: 'node.size',
  relationsShowNodeLabels: 'node.showLabels',
  relationsShowNodeValues: 'node.showValues',
  relationsHideOverlappingLabels: 'node.labels.avoidOverlap',
  relationsLabelOverflow: 'node.labels.overflow',
  relationsLabelWidth: 'node.labels.width',
  relationsEdgeArrows: 'edge.arrows',
  relationsEdgeLength: 'edge.length',
  relationsShowEdgeValues: 'edge.showValues',
  relationsLinkColor: 'edge.color',
  relationsCurveness: 'edge.curvature',
  relationsGravity: 'force.gravity',
  relationsRepulsion: 'force.repulsion',
  relationsZoom: 'relations.zoom',
  relationsPan: 'relations.pan',
  relationsFocusAdjacency: 'relations.focusAdjacency',
  relationsDraggable: 'relations.draggable',
  relationsSankeyNodeAlign: 'node.alignment',
  relationsSankeyNodeWidth: 'node.width',
  relationsSankeyNodeGap: 'node.gap',
  relationsSankeyCurveness: 'edge.curvature',
  relationsSankeyLinkOpacity: 'edge.opacity',
  relationsSankeyLayoutIterations: 'sankey.layoutIterations',
  relationsChordLinkOpacity: 'edge.opacity',
  relationsChordStartAngle: 'chord.startAngle',
  relationsChordClockwise: 'chord.clockwise',
  relationsChordPadAngle: 'chord.padAngle',
  relationsChordMinAngle: 'chord.minAngle',
};
