/**
 * The space around the chart of a family that draws to the edge of its canvas, in px. It is the padding of a panel
 * in Grafana: `theme.spacing.gridSize * theme.components.panel.padding`, 8 × 1. The other families keep their own
 * space inside the canvas (the ECharts `grid`), so they get none.
 * https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/PanelChrome/PanelChrome.tsx
 */
const CHART_PADDING_PX: Record<string, number> = { gauge: 8 };

/** The space around the chart of `family`, in px. */
export const chartPadding = (family: string): number => CHART_PADDING_PX[family] ?? 0;
