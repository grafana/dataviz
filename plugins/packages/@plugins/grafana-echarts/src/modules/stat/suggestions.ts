import { FieldType, ReducerID, type VisualizationSuggestionsSupplier } from '@grafana/data';
import { BigValueColorMode, BigValueGraphMode } from '@grafana/schema';
import { seriesTypePath } from 'editor/constants';
import { type EChartsFieldConfig } from 'editor/types';
import { scoreStat } from 'lib/echarts/charts/fitness';
import { previewCardOptions } from 'lib/echarts/charts/suggestionCards';
import { STAT_MAX_VALUES, STAT_PREVIEW_MAX_SERIES } from 'lib/echarts/charts/suggestionLimits';
import { type PanelOptions } from 'types';

interface StatCard {
  name: string;
  options: Partial<PanelOptions>;
}

/** One cell for each number field, with its last value. */
const LAST_VALUE = { values: false, calcs: [ReducerID.lastNotNull] };
/** One cell for each row, for all fields. */
const EACH_ROW = { values: true, calcs: [], fields: '/.*/' };

const LAST_VALUE_CARDS: StatCard[] = [
  { name: 'Stat', options: { reduceOptions: LAST_VALUE } },
  {
    name: 'Stat - color background',
    options: {
      reduceOptions: LAST_VALUE,
      graphMode: BigValueGraphMode.None,
      colorMode: BigValueColorMode.Background,
    },
  },
];

const EACH_ROW_CARDS: StatCard[] = [
  { name: 'Stat - discrete values', options: { reduceOptions: EACH_ROW } },
  {
    name: 'Stat - discrete values - color background',
    options: { reduceOptions: EACH_ROW, colorMode: BigValueColorMode.Background },
  },
];

const SINGLE_STRING_CARDS: StatCard[] = [
  { name: 'Stat - single string', options: { reduceOptions: EACH_ROW, colorMode: BigValueColorMode.None } },
];

// Visualization Suggestions for the stat family. The data gates, the cards, and their options are those of core
// Stat, plus a limit of number fields for the last-value cards. The score is `scoreStat` (see charts/fitness.ts).
// https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/stat/suggestions.ts
// https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/add-suggestions-support
export const statSuggestionsSupplier: VisualizationSuggestionsSupplier<PanelOptions, EChartsFieldConfig> = (
  dataSummary
) => {
  const score = scoreStat(dataSummary);
  if (score == null) {
    return;
  }

  const hasString = dataSummary.hasFieldType(FieldType.string);
  const hasNumber = dataSummary.hasFieldType(FieldType.number);
  const smallTable = dataSummary.rowCountTotal <= STAT_MAX_VALUES;

  let cards: StatCard[] | undefined;
  if (dataSummary.fieldCount === 1 && hasString) {
    // One text field: one cell for each row.
    cards = smallTable ? SINGLE_STRING_CARDS : undefined;
  } else if (hasNumber && dataSummary.hasFieldType(FieldType.time)) {
    cards = dataSummary.frameCount <= STAT_MAX_VALUES ? LAST_VALUE_CARDS : undefined;
  } else if (hasString && hasNumber && dataSummary.frameCount === 1) {
    // A table of text and numbers: one cell for each row, unless the rows are too many to read.
    cards = smallTable ? EACH_ROW_CARDS : LAST_VALUE_CARDS;
  }

  // Each number field is one cell of a last-value card. Core has no limit of fields, but the cells of this panel
  // draw no text when the card has too many of them (see parity.md).
  if (cards === LAST_VALUE_CARDS && dataSummary.fieldCountByType(FieldType.number) > STAT_MAX_VALUES) {
    return;
  }

  return cards?.map(({ name, options }) => ({
    name,
    score,
    fieldConfig: { defaults: { unit: 'short' }, overrides: [] },
    options: { [seriesTypePath]: 'stat' as const, ...options },
    cardOptions: previewCardOptions({
      maxSeries: STAT_PREVIEW_MAX_SERIES,
      // The preview of a card with one cell for each row shows only the first row, as core.
      options: options.reduceOptions?.values ? { reduceOptions: { ...options.reduceOptions, limit: 1 } } : undefined,
    }),
  }));
};
