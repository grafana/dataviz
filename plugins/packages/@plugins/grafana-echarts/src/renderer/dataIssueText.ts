import { t } from '@grafana/i18n';
import { type PanelDataErrorViewProps } from '@grafana/runtime';

/**
 * The text of the error view that a panel shows for a data issue. A data issue of a chart module gives a message.
 * Without a message, Grafana gives its own text. The panel sets only `needsStringField` without a message.
 * https://github.com/grafana/grafana/blob/main/public/app/features/panel/components/PanelDataErrorView.tsx
 */
export function dataIssueText(props: PanelDataErrorViewProps): string {
  if (props.message) {
    return props.message;
  }
  if (props.needsStringField) {
    return t('renderer.data-issue.needs-string-field', 'Data is missing a string field');
  }
  return t('renderer.data-issue.cannot-visualize', 'Cannot visualize data');
}
