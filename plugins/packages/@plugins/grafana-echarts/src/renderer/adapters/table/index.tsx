// The Table view of the Renderer: the frames of a viz spec in `TableNG` of `@grafana/table`, for each panel type.
// Spike: https://github.com/grafana/dataviz/issues/670
// `../../setup` must be the first import: `useFieldConfig` reads the standard registries.
import '../../setup';
import { PanelPlugin } from '@grafana/data';
import React from 'react';
import { type Adapter } from '../../adapter';
import { TableView } from './TableView';

export const TABLE_VIEW: Adapter = {
  // The standard field options (unit, decimals, value mappings, thresholds) apply to the cells. The plugin has no
  // options of the Table panel: those come with the panel of #666.
  // https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/add-panel-options
  plugin: new PanelPlugin(null).useFieldConfig(),
  render: (props) => <TableView {...props} />,
};
