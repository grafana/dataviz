import { AxisPointerComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import { LabelLayout } from 'echarts/features';
import { CanvasRenderer } from 'echarts/renderers';
import type { EChartsExtension, EChartsModules } from './initializeECharts.ts';
import { registerEdgeLabels } from './edgeLabels.ts';

// The fade-in hook must precede LabelLayout, even if a relations panel loads last.
export const defaultModules: EChartsModules = [
  CanvasRenderer,
  TooltipComponent,
  LegendComponent,
  AxisPointerComponent,
  LabelLayout,
];
export const defaultExtensions: readonly EChartsExtension[] = [registerEdgeLabels];
