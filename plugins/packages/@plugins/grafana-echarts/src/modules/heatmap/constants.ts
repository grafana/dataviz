import { type SelectableValue } from '@grafana/data';

import { CORE_HEATMAP_SCHEMES, isCoreHeatmapScheme } from 'lib/echarts/options/constants';
import { type HeatmapColorScheme, type HeatmapLayout } from 'lib/echarts/options/types';

/** The gradients, then the schemes of core Heatmap. A saved panel has a gradient, so the gradients stay. */
export const heatmapColorSchemeOptions: Array<SelectableValue<HeatmapColorScheme>> = [
  { value: 'spectral', label: 'Spectral (gradient)' },
  { value: 'turbo', label: 'Turbo (gradient)' },
  { value: 'blues', label: 'Blues (gradient)' },
  { value: 'magma', label: 'Magma (gradient)' },
  ...Object.keys(CORE_HEATMAP_SCHEMES)
    .filter(isCoreHeatmapScheme)
    .map((name) => ({ value: name, label: name })),
];

export const heatmapLayoutOptions: Array<SelectableValue<HeatmapLayout>> = [
  { value: 'binned', label: 'Binned' },
  { value: 'matrix', label: 'Matrix' },
];
