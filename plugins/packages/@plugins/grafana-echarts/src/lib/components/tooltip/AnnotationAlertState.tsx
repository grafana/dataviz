import { type GrafanaTheme2 } from '@grafana/data';
import { t } from '@grafana/i18n';
import { useTheme2 } from '@grafana/ui';
import React from 'react';

const core = { ns: 'grafana' };

interface Props {
  state: string;
}

export const AnnotationAlertState: React.FC<Props> = ({ state }) => {
  const { colors, typography } = useTheme2();
  const { label, color } = getStateDisplay(state, colors);
  return <i style={{ color, fontWeight: typography.fontWeightMedium }}>{label}</i>;
};

function getStateDisplay(
  state: string,
  { error, success, text, warning }: GrafanaTheme2['colors']
): { label: string; color?: string } {
  switch (state.toLowerCase().replaceAll('_', '').split(' ')[0]) {
    case 'ok':
    case 'normal':
      return { label: t('alerting.get-state-display-model.text.ok', 'OK', core), color: success.text };
    case 'alerting':
      return { label: t('alerting.get-state-display-model.text.alerting', 'ALERTING', core), color: error.text };
    case 'error':
      return { label: t('alerting.get-state-display-model.text.error', 'ERROR', core), color: error.text };
    case 'nodata':
      return { label: t('alerting.get-state-display-model.text.no-data', 'NO DATA', core), color: warning.text };
    case 'pending':
      return { label: t('alerting.get-state-display-model.text.pending', 'PENDING', core), color: warning.text };
    case 'recovering':
      return { label: t('alerting.get-state-display-model.text.recovering', 'RECOVERING', core), color: warning.text };
    case 'paused':
      return { label: t('alerting.get-state-display-model.text.paused', 'PAUSED', core), color: text.secondary };
    case 'firing':
      return { label: t('alerting.get-state-display-model.text.firing', 'FIRING', core) };
    case 'inactive':
      return { label: t('alerting.get-state-display-model.text.inactive', 'INACTIVE', core) };
    default:
      return { label: t('alerting.get-state-display-model.text.unknown', 'UNKNOWN', core) };
  }
}
