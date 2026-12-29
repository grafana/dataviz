import { type DataFrame, type FieldConfigEditorBuilder } from '@grafana/data';
import {
  cartesianXYChartCategoryName,
  pointShapeOptions,
  XY_POINT_STROKE_WIDTH_DEFAULT,
  xyShowOptions,
} from 'editor/cartesian';
import { seriesTypePath } from 'editor/constants';
import { type EChartsGraphFieldConfig } from 'editor/types';
import { framesHaveTimeField } from 'lib/echarts/converters/frames';

/**
 * True for a scatter panel with no time field, which draws on a number x axis (`isNumberXScatter`). Grafana 13.2 and
 * older give no `context`, so the panel type is not known, and the setting shows.
 * https://github.com/grafana/grafana/pull/132398
 */
function isXYChart(data: DataFrame[] | undefined, context: { options?: unknown } | undefined): boolean {
  if (framesHaveTimeField(data ?? [])) {
    return false;
  }
  const options = context?.options;
  if (typeof options !== 'object' || options === null) {
    return true;
  }
  const type = seriesTypePath in options ? options[seriesTypePath] : undefined;
  return type === 'scatter' || type === 'effectScatter';
}

/**
 * Register the Show, Point shape and Point stroke width field settings of core XY chart, for the series on the number
 * x axis. The same series read Fill opacity, Line width and Line style, which other series types register.
 * Rendered by `buildCartesianSeries` from `resolveFieldXYStyle`.
 * Core source: https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/xychart/config.ts
 * https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/add-support-for-field-config
 */
export function addCartesianXYChartFieldConfig(builder: FieldConfigEditorBuilder<EChartsGraphFieldConfig>) {
  const category = [cartesianXYChartCategoryName];
  builder
    .addRadio({
      path: 'show',
      name: 'Show',
      category,
      description: 'Points, lines or both, for a scatter on a number x axis. A line connects the points in row order.',
      defaultValue: 'points',
      settings: { options: xyShowOptions },
      showIf: (_config, data, _annotations, context) => isXYChart(data, context),
    })
    .addRadio({
      path: 'pointShape',
      name: 'Point shape',
      category,
      defaultValue: 'circle',
      settings: { options: pointShapeOptions },
      showIf: (config, data, _annotations, context) => config.show !== 'lines' && isXYChart(data, context),
    })
    .addSliderInput({
      path: 'pointStrokeWidth',
      name: 'Point stroke width',
      category,
      defaultValue: XY_POINT_STROKE_WIDTH_DEFAULT,
      settings: { min: 0, max: 10, step: 1 },
      showIf: (config, data, _annotations, context) => config.show !== 'lines' && isXYChart(data, context),
    });
}
