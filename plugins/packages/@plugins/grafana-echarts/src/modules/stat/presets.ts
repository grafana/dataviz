import {
  FieldColorModeId,
  type FieldConfigSource,
  FieldType,
  type VisualizationPresetsSupplier,
  type VisualizationSuggestion,
  VizOrientation,
} from '@grafana/data';
import { BigValueColorMode, BigValueGraphMode, BigValueJustifyMode, BigValueTextMode } from '@grafana/schema';
import {
  STAT_JUSTIFY_MODE_DEFAULT,
  STAT_PERCENT_CHANGE_COLOR_MODE_DEFAULT,
  STAT_SHOW_PERCENT_CHANGE_DEFAULT,
  STAT_TEXT_MODE_DEFAULT,
  STAT_WIDE_LAYOUT_DEFAULT,
} from 'editor/stat';
import { type EChartsFieldConfig } from 'editor/types';
import { previewCardOptions } from 'lib/echarts/charts/suggestionCards';
import { STAT_PREVIEW_MAX_SERIES } from 'lib/echarts/charts/suggestionLimits';
import { type PanelOptions } from 'types';

// Presets for the stat family: the presets of core Stat, with the same names, options and data rules.
// https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/stat/presets.ts

type StatPreset = VisualizationSuggestion<PanelOptions, EChartsFieldConfig>;

const shared = previewCardOptions({ maxSeries: STAT_PREVIEW_MAX_SERIES });
const cardOptions: StatPreset['cardOptions'] = {
  ...shared,
  previewModifier: (suggestion) => {
    shared.previewModifier(suggestion);
    // With all values, each row is one cell. The card shows the same number of cells as with a calculation.
    if (suggestion.options?.reduceOptions?.values) {
      suggestion.options.reduceOptions.limit = STAT_PREVIEW_MAX_SERIES;
    }
  },
};

/** Each preset sets all the "Stat styles" options, so the result does not change with the options before it. */
const BASE_OPTIONS = {
  textMode: STAT_TEXT_MODE_DEFAULT,
  wideLayout: STAT_WIDE_LAYOUT_DEFAULT,
  justifyMode: STAT_JUSTIFY_MODE_DEFAULT,
  showPercentChange: STAT_SHOW_PERCENT_CHANGE_DEFAULT,
  percentChangeColorMode: STAT_PERCENT_CHANGE_COLOR_MODE_DEFAULT,
} satisfies Partial<PanelOptions>;

// The fixed color is the one that core gives: the color picker shows it after a change to a fixed color.
const THRESHOLDS: FieldConfigSource<Partial<EChartsFieldConfig>> = {
  defaults: { color: { mode: FieldColorModeId.Thresholds, fixedColor: '#ad46ff' } },
  overrides: [],
};

const FIXED_BLUE: FieldConfigSource<Partial<EChartsFieldConfig>> = {
  defaults: { color: { mode: FieldColorModeId.Fixed, fixedColor: 'blue' } },
  overrides: [],
};

const preset = (
  name: string,
  description: string,
  options: Partial<PanelOptions>,
  fieldConfig = THRESHOLDS
): StatPreset => ({ name, description, options: { ...BASE_OPTIONS, ...options }, fieldConfig, cardOptions });

const thresholdValue = preset('Threshold value', 'Value color from thresholds, no sparkline', {
  orientation: VizOrientation.Auto,
  colorMode: BigValueColorMode.Value,
  graphMode: BigValueGraphMode.None,
});

const thresholdValueSparkline = preset(
  'Threshold value with sparkline',
  'Value color from thresholds, area sparkline',
  {
    orientation: VizOrientation.Auto,
    colorMode: BigValueColorMode.Value,
    graphMode: BigValueGraphMode.Area,
  }
);

const thresholdBackground = preset('Threshold background', 'Background color from thresholds, no sparkline', {
  orientation: VizOrientation.Auto,
  colorMode: BigValueColorMode.Background,
  graphMode: BigValueGraphMode.None,
});

const thresholdBackgroundSparkline = preset(
  'Threshold background with sparkline',
  'Background color from thresholds, area sparkline',
  {
    orientation: VizOrientation.Auto,
    colorMode: BigValueColorMode.Background,
    graphMode: BigValueGraphMode.Area,
  }
);

const wideList = preset(
  'Wide list',
  'Horizontal, name and value, area sparkline, single color',
  {
    orientation: VizOrientation.Horizontal,
    textMode: BigValueTextMode.ValueAndName,
    colorMode: BigValueColorMode.None,
    graphMode: BigValueGraphMode.Area,
  },
  FIXED_BLUE
);

const list = preset(
  'List',
  'Compact horizontal list, centered, name and value, sparkline',
  {
    orientation: VizOrientation.Horizontal,
    textMode: BigValueTextMode.ValueAndName,
    wideLayout: false,
    colorMode: BigValueColorMode.None,
    graphMode: BigValueGraphMode.Area,
    justifyMode: BigValueJustifyMode.Center,
  },
  FIXED_BLUE
);

const horizontalThresholdValue = preset(
  'Horizontal threshold value',
  'Horizontal, value color from thresholds, no sparkline',
  {
    orientation: VizOrientation.Horizontal,
    colorMode: BigValueColorMode.Value,
    graphMode: BigValueGraphMode.None,
  }
);

const horizontalThresholdValueSparkline = preset(
  'Horizontal threshold value with sparkline',
  'Horizontal, value color from thresholds, area sparkline',
  {
    orientation: VizOrientation.Horizontal,
    colorMode: BigValueColorMode.Value,
    graphMode: BigValueGraphMode.Area,
  }
);

/** Each preset. `chart-options.json` of the Renderer lists them, because its build has no data (`delivery.39`). */
export const STAT_PRESETS = [
  thresholdValue,
  thresholdValueSparkline,
  thresholdBackground,
  thresholdBackgroundSparkline,
  wideList,
  list,
  horizontalThresholdValue,
  horizontalThresholdValueSparkline,
];

/** The number of frames from which the data has many series, as core. */
const FEW_SERIES_THRESHOLD = 5;

export const statPresetsSupplier: VisualizationPresetsSupplier<PanelOptions, EChartsFieldConfig> = ({
  dataSummary,
}) => {
  if (!dataSummary?.hasData || !dataSummary.hasFieldType(FieldType.number)) {
    return [];
  }
  if (dataSummary.frameCount === 1) {
    return [thresholdValue, thresholdValueSparkline, thresholdBackground, thresholdBackgroundSparkline, wideList, list];
  }
  if (dataSummary.frameCount < FEW_SERIES_THRESHOLD) {
    return [horizontalThresholdValue, horizontalThresholdValueSparkline, thresholdBackgroundSparkline];
  }
  return [thresholdValueSparkline, thresholdBackground, thresholdValue, thresholdBackgroundSparkline];
};
