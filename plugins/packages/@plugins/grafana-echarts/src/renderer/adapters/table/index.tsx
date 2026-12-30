// The Table view of the Renderer: the frames of a viz spec in `TableNG` of `@grafana/table`, for each panel type.
// Spike: https://github.com/grafana/dataviz/issues/670
// `../../setup` must be the first import: `useFieldConfig` reads the standard registries.
import '../../setup';
import { PanelPlugin } from '@grafana/data';
import { LoadingBar } from '@grafana/ui';
import React from 'react';
import { type Adapter } from '../../adapter';
import { readyPanel } from '../readyPanel';

// `TableNG` loads at the first Table view, so a chart does not load it.
// https://developers.grafana.com/ui/latest/index.html?path=/docs/information-loadingbar--docs
const TableView = readyPanel(async () => (await import('./TableView')).TableView, LoadingBar);

export const TABLE_VIEW: Adapter = {
  // The standard field options (unit, decimals, value mappings, thresholds) apply to the cells. The plugin has no
  // options of the Table panel: those come with the panel of #666.
  // https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/add-panel-options
  plugin: new PanelPlugin(null).useFieldConfig(),
  render: (props) => <TableView {...props} />,
};
