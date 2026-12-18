// The notices of the Renderer (`state.7` to `state.11`): first the notices that the Renderer raises, then the
// notices of the viz spec.
import { type Notice } from '@grafana/viz-contract/renderer-api';
import { type ChartNotices } from 'lib/components/ChartNotices';
import { type ComponentProps } from 'react';
import { noticeMessage } from './messages';
import { orderedResults } from './results';
import { isUnitId } from './units';
import { type VizSpec } from './vizSpec';

/** The notices that the Renderer raises for each panel, in the order of `notices.json`. */
export function rendererNotices(spec: VizSpec): Notice[] {
  const notices: Notice[] = [];

  // `query-failed`: one notice for each entry with an error, when another entry has no error. When each entry has
  // an error, the state is `all-queries-failed` and there are no notices.
  const results = orderedResults(spec.panel.targetRefIds, spec.data.results);
  const failed = results.filter(([, result]) => result.error !== undefined);
  if (failed.length > 0 && failed.length < results.length) {
    for (const [refId, result] of failed) {
      notices.push({
        code: 'query-failed',
        message: noticeMessage('query-failed', { refId, error: result.error ?? '' }),
      });
    }
  }

  const unit = spec.panel.fieldConfig.defaults.unit;
  if (typeof unit === 'string' && unit !== '' && !isUnitId(unit)) {
    notices.push({ code: 'unit-unknown', message: noticeMessage('unit-unknown', { unit }) });
  }

  return notices;
}

/**
 * The notices that the chart shows: the notices of the Renderer and of the adapter, then the notices of the viz spec
 * (`state.7`).
 */
export const allNotices = (spec: VizSpec, adapterNotices: Notice[]): Notice[] => [
  ...rendererNotices(spec),
  ...adapterNotices,
  ...spec.notices,
];

/** The notice codes that show as a warning. The other codes (`unit-unknown`, the notices of the App) are info. */
const WARNING_CODES = new Set(['query-failed', 'series-truncated', 'geo-map-tiles', 'geo-offline-file']);

/** The notices as the badge of `ChartNotices` shows them. */
export const toChartNotices = (notices: Notice[]): ComponentProps<typeof ChartNotices>['notices'] =>
  notices.map((notice) => ({ severity: WARNING_CODES.has(notice.code) ? 'warning' : 'info', text: notice.message }));
