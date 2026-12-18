import { type PanelOptionsEditorBuilder } from '@grafana/data';
import {
  barWidthPath,
  CARTESIAN_BAR_WIDTH_DEFAULT,
  CARTESIAN_GROUP_WIDTH,
  cartesianBarChartCategoryName,
  groupWidthPath,
} from 'editor/cartesian';
import { type PanelOptions } from 'types';
import { showIfBarOption } from './series-types';

/**
 * Register the Default-tier cartesian "Bar width" input (percentage of the category
 * band; ECharts `series.barWidth`). Only affects `bar` series; empty uses
 * ECharts' auto width. Rendered by `getBarWidth`.
 */
export function addCartesianBarWidthOptions(builder: PanelOptionsEditorBuilder<PanelOptions>) {
  builder.addNumberInput({
    category: [cartesianBarChartCategoryName],
    path: barWidthPath,
    name: 'Bar width',
    description: 'Bar width as a percentage of the category band (bar series). Empty uses auto width.',
    defaultValue: CARTESIAN_BAR_WIDTH_DEFAULT,
    settings: { min: 1, max: 100, integer: true },
    showIf: showIfBarOption,
  });
  // Core Bar chart "Group width". Rendered by `getBarGaps`.
  builder.addSliderInput({
    category: [cartesianBarChartCategoryName],
    path: groupWidthPath,
    name: 'Group width',
    description: 'Share of a category that a group of two or more bars fills.',
    defaultValue: CARTESIAN_GROUP_WIDTH,
    settings: { min: 0, max: 1, step: 0.01 },
    showIf: showIfBarOption,
  });
}
