import { type PanelOptionsEditorBuilder } from '@grafana/data';
import { t } from '@grafana/i18n';
import {
  GAUGE_SEGMENT_COUNT_DEFAULT,
  GAUGE_SEGMENT_COUNT_MAX,
  GAUGE_SEGMENT_COUNT_MIN,
  GAUGE_SEGMENT_SPACING_DEFAULT,
  GAUGE_SEGMENT_SPACING_MAX,
  GAUGE_SEGMENT_SPACING_MIN,
  gaugeCategoryName,
  gaugeSegmentCountPath,
  gaugeSegmentSpacingPath,
} from 'editor/gauge';
import { type PanelOptions } from 'types';

/**
 * The "Segments" and "Segment spacing" sliders, as core Gauge. The spacing shows only for more than one segment.
 * `getGaugeSegmentStops` reads the values.
 */
export function addGaugeSegmentOptions(builder: PanelOptionsEditorBuilder<PanelOptions>) {
  builder
    .addSliderInput({
      path: gaugeSegmentCountPath,
      name: t('gauge.segments.count-name', 'Segments'),
      category: [gaugeCategoryName],
      defaultValue: GAUGE_SEGMENT_COUNT_DEFAULT,
      settings: { min: GAUGE_SEGMENT_COUNT_MIN, max: GAUGE_SEGMENT_COUNT_MAX, step: 1 },
    })
    .addSliderInput({
      path: gaugeSegmentSpacingPath,
      name: t('gauge.segments.spacing-name', 'Segment spacing'),
      category: [gaugeCategoryName],
      defaultValue: GAUGE_SEGMENT_SPACING_DEFAULT,
      showIf: (options) => (options[gaugeSegmentCountPath] ?? GAUGE_SEGMENT_COUNT_DEFAULT) > 1,
      settings: { min: GAUGE_SEGMENT_SPACING_MIN, max: GAUGE_SEGMENT_SPACING_MAX, step: 0.01 },
    });
}
