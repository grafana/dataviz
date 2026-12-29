export { registerChordFill } from './chordFill.ts';
export { registerEdgeLabels } from './edgeLabels.ts';
export { registerAxisEndLabels } from './endLabels.ts';
export { HEATMAP_CELLS_SHAPE, type HeatmapCellRects, registerHeatmapCellsShape } from './heatmapCellsShape.ts';
export {
  getPlotGradient,
  getScaleGradient,
  getScaleGradientStops,
  type PlotGradient,
  registerLinePlotGradients,
  type ScaleGradient,
  type SchemeGradient,
} from './plotGradient.ts';
export { type FocusedMark, revealEdgeLabelsFor, revealEdgeLabelsForLegend } from './reveal.ts';
