import { css } from '@emotion/css';
import { type GrafanaTheme2 } from '@grafana/data';
import { t } from '@grafana/i18n';
import { useStyles2 } from '@grafana/ui';
import { type EChartsType } from 'lib/echarts/echarts';
import { type HTMLAttributes, type KeyboardEvent, useRef } from 'react';

const PAN_PX = 128;
const ZOOM_FACTOR = 2;
const STEP_MS = 100;

const PAN_KEYS: Record<string, { dx: number; dy: number }> = {
  ArrowLeft: { dx: PAN_PX, dy: 0 },
  ArrowRight: { dx: -PAN_PX, dy: 0 },
  ArrowUp: { dx: 0, dy: PAN_PX },
  ArrowDown: { dx: 0, dy: -PAN_PX },
};
const ZOOM_KEYS: Record<string, number> = { '+': ZOOM_FACTOR, '-': 1 / ZOOM_FACTOR };

export function useGeoKeyboard(
  chart: EChartsType | null,
  enabled: boolean,
  dismissTooltip: () => void
): HTMLAttributes<HTMLDivElement> | undefined {
  const styles = useStyles2(getStyles);
  const lastStepRef = useRef(0);

  if (!enabled) {
    return undefined;
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const pan = event.shiftKey ? undefined : PAN_KEYS[event.key];
    const zoom = ZOOM_KEYS[event.key];
    if (!chart || event.altKey || event.ctrlKey || event.metaKey || (!pan && !zoom)) {
      return;
    }
    event.preventDefault();
    const share = event.repeat ? Math.min((event.timeStamp - lastStepRef.current) / STEP_MS, 1) : 1;
    lastStepRef.current = event.timeStamp;
    dismissTooltip();
    chart.dispatchAction({
      type: 'geoRoam',
      geoIndex: 0,
      ...(pan
        ? { dx: pan.dx * share, dy: pan.dy * share }
        : { zoom: zoom ** share, originX: chart.getWidth() / 2, originY: chart.getHeight() / 2 }),
    });
  };

  return {
    className: styles.map,
    onKeyDown,
    tabIndex: 0,
    role: 'application',
    'aria-label': t('geomap.geomap-panel.aria-label-map', 'Navigable map', { ns: 'grafana' }),
  };
}

const getStyles = (theme: GrafanaTheme2) => ({
  map: css({
    position: 'relative',
    '&:focus-visible': {
      outline: 'none',
      '&::after': {
        content: '""',
        position: 'absolute',
        inset: 0,
        border: `2px solid ${theme.colors.primary.main}`,
        pointerEvents: 'none',
      },
    },
  }),
});
