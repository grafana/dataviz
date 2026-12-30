import chartTypes from '@grafana/viz-contract/registry/chart-types.json';

/**
 * The chart row of the panel: the row of the panel type whose options the panel has, else the first row. `options`
 * are the options of the viz spec, or the options that the Renderer draws.
 */
export function chartName(panelType: unknown, options: Record<string, unknown>): string {
  const rows = chartTypes.charts.filter((row) => row.panel === panelType);
  const matches = (row: (typeof rows)[number]) =>
    Object.entries(row.options ?? {}).every(
      ([key, value]) =>
        options[key] === value ||
        // The Renderer draws the `histogram` switch as the `histogram` series type (`histogramOption.ts`).
        (key === 'histogram' && options.seriesType === 'histogram')
    );
  return (rows.find(matches) ?? rows[0])?.name ?? '';
}
