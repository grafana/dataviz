import { type DataFrame } from '@grafana/data';
import {
  GAUGE_SEGMENT_COUNT_MAX,
  GAUGE_SEGMENT_COUNT_MIN,
  GAUGE_SEGMENT_SPACING_MAX,
  GAUGE_SEGMENT_SPACING_MIN,
  gaugeSegmentCountPath,
  gaugeSegmentSpacingPath,
} from 'editor/gauge';
import { isNumberField } from 'lib/grafana/narrowing';
import { findNumericTextField } from './dataShape';
import { type ChartDataIssue } from './types';

// Core gives this text when the frame has no field that the gauge can use.
// https://github.com/grafana/grafana/blob/main/public/app/features/panel/components/PanelDataErrorView.tsx
const CORE_TEXT = 'Cannot visualize data.';

/** The fix steps for each gauge data issue. */
export const GAUGE_ISSUE_MESSAGES = {
  'number-as-text': (name: string) =>
    `${CORE_TEXT} Field "${name}" has numbers as text. Add a Convert field type transformation to make it a number field.`,
  'number-field-missing': `${CORE_TEXT} Add a number field. Each number field is one gauge.`,
  'segment-count-invalid': (value: unknown) =>
    `Option "${gaugeSegmentCountPath}" is ${JSON.stringify(value)}. Use a whole number from ${GAUGE_SEGMENT_COUNT_MIN} to ${GAUGE_SEGMENT_COUNT_MAX}.`,
  'segment-spacing-invalid': (value: unknown) =>
    `Option "${gaugeSegmentSpacingPath}" is ${JSON.stringify(value)}. Use a number from ${GAUGE_SEGMENT_SPACING_MIN} to ${GAUGE_SEGMENT_SPACING_MAX}.`,
};

const hasNumberField = (frames: DataFrame[]) =>
  frames.some((frame) => frame.fields.some((field) => isNumberField(field) && field.values.length > 0));

/**
 * The data issue of the frames of a gauge panel, with the steps to fix it, else `undefined`.
 * Data plane: https://grafana.com/developers/dataplane/numeric
 */
export function getGaugeIssue(frames: DataFrame[]): ChartDataIssue | undefined {
  if (hasNumberField(frames)) {
    return undefined;
  }
  const textField = findNumericTextField(frames);
  return textField
    ? { reason: 'number-as-text', message: GAUGE_ISSUE_MESSAGES['number-as-text'](textField.name) }
    : { reason: 'number-field-missing', message: GAUGE_ISSUE_MESSAGES['number-field-missing'] };
}

const isInRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

/**
 * The issue of a segment option that has a value the editor cannot give, else `undefined`. A missing option is
 * valid and gets its default.
 */
export function getGaugeOptionIssue(options: {
  [gaugeSegmentCountPath]?: unknown;
  [gaugeSegmentSpacingPath]?: unknown;
}): ChartDataIssue | undefined {
  const count = options[gaugeSegmentCountPath];
  if (
    count !== undefined &&
    !(isInRange(count, GAUGE_SEGMENT_COUNT_MIN, GAUGE_SEGMENT_COUNT_MAX) && Number.isInteger(count))
  ) {
    return { reason: 'segment-count-invalid', message: GAUGE_ISSUE_MESSAGES['segment-count-invalid'](count) };
  }
  const spacing = options[gaugeSegmentSpacingPath];
  if (spacing !== undefined && !isInRange(spacing, GAUGE_SEGMENT_SPACING_MIN, GAUGE_SEGMENT_SPACING_MAX)) {
    return { reason: 'segment-spacing-invalid', message: GAUGE_ISSUE_MESSAGES['segment-spacing-invalid'](spacing) };
  }
  return undefined;
}
