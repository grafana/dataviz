import { t } from '@grafana/i18n';
import { ToolbarButton } from '@grafana/ui';
import React from 'react';

export interface TableViewOptions {
  /** The Renderer shows the table, not the chart. */
  on: boolean;
  onChange: (on: boolean) => void;
}

/**
 * Shows the frames of the viz spec as a table in place of the chart, and the chart again. On a narrow screen,
 * `ToolbarButton` hides its text, so the name is also the `aria-label` and the tooltip.
 * Spike: https://github.com/grafana/dataviz/issues/670
 * https://developers.grafana.com/ui/latest/index.html?path=/docs/navigation-toolbarbutton--docs
 */
export const TableViewButton = ({ on, onChange }: TableViewOptions) => {
  const label = t('renderer.table-view', 'Table view');
  return (
    <ToolbarButton
      icon="table"
      variant={on ? 'active' : 'canvas'}
      aria-label={label}
      aria-pressed={on}
      tooltip={label}
      onClick={() => onChange(!on)}
    >
      {label}
    </ToolbarButton>
  );
};
