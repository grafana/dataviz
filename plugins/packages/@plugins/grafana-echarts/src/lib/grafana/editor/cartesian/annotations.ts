import { type DataFrame, DataTopic, type PanelOptionsEditorBuilder } from '@grafana/data';
import { AnnotationLinesSwitchEditor } from 'lib/grafana/editor/cartesian/AnnotationLinesSwitchEditor';
import { TimeZoneEditor } from 'lib/grafana/editor/cartesian/TimeZoneEditor';
import { type PanelOptions } from 'types';
import { type ShowIfContext, showIfAnnotationOption } from './series-types';

// The core "Annotations" options of Time series and Candlestick, with the same paths, names and `showIf`.
// Core reference: `addAnnotationOptions` in public/app/features/panel/options/builder/annotations.ts.
// The core "Enable annotation clustering" switch (`annotations.clustering`) is not here: the chart does not
// cluster markers yet. The fallback map keeps its value (`compat/timeseries.json`).
// https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/custom-panel-option-editors

const category = ['Annotations'];

const annotationFrames = (annotations: DataFrame[] | undefined) =>
  (annotations ?? []).filter((frame) => frame.meta?.dataTopic === DataTopic.Annotations);

/** Register the core "Time zone" option of Time series. Boxplot and histogram have no time axis. */
export function addCartesianTimeZoneOption(builder: PanelOptionsEditorBuilder<PanelOptions>) {
  builder.addCustomEditor({
    id: 'timezone',
    path: 'timezone',
    category: ['Axis'],
    name: 'Time zone',
    description: 'The time zone of the time axis and the tooltip. Default is the dashboard time zone.',
    editor: TimeZoneEditor,
    defaultValue: undefined,
    showIf: showIfAnnotationOption,
  });
}

/**
 * Register the core annotation options. Rendered by `readAnnotationDisplay`. `showIfChart` is false for a
 * chart that draws no annotations: by default boxplot and histogram, which have no time axis.
 */
export function addCartesianAnnotationOptions(
  builder: PanelOptionsEditorBuilder<PanelOptions>,
  showIfChart: typeof showIfAnnotationOption = showIfAnnotationOption
) {
  builder.addBooleanSwitch({
    path: 'annotations.multiLane',
    category,
    name: 'Enable multi-row annotations',
    description: 'Breaks each annotation frame into a separate row in the visualization',
    showIf: (options, data, annotations, context?: ShowIfContext) =>
      showIfChart(options, data, annotations, context) &&
      annotationFrames(annotations).filter((frame) => frame.length > 0).length > 1,
  });

  builder.addCustomEditor({
    id: 'canvasSwitchEditor',
    path: 'annotations',
    category,
    name: 'Hide lines and areas',
    description: 'Hides annotation indicator lines and shaded regions',
    editor: AnnotationLinesSwitchEditor,
    defaultValue: undefined,
    showIf: (options, data, annotations, context?: ShowIfContext) =>
      showIfChart(options, data, annotations, context) && annotationFrames(annotations).length > 0,
  });

  // Not a core option. Rendered by `buildAnnotationMarkerSeries`. Multi-row annotations draw no text.
  builder.addBooleanSwitch({
    path: 'showAnnotationText',
    category,
    name: 'Show text',
    description: 'Shows the text of each annotation at the top of the chart',
    defaultValue: false,
    showIf: (options, data, annotations, context?: ShowIfContext) =>
      showIfAnnotationOption(options, data, annotations, context) &&
      annotationFrames(annotations).length > 0 &&
      options.annotations?.multiLane !== true,
  });
}
