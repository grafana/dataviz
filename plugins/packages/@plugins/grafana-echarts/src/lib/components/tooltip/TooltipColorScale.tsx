import { css } from '@emotion/css';
import { type GrafanaTheme2 } from '@grafana/data';
import { useStyles2 } from '@grafana/ui';
import { type TooltipColorScaleContent } from 'lib/echarts/tooltip/types';
import React from 'react';

const TooltipColorScaleComponent: React.FC<TooltipColorScaleContent> = ({ gradient, min, max, position }) => {
  const styles = useStyles2(getStyles);
  return (
    <div className={styles.wrapper} data-testid="tooltip-color-scale" aria-hidden="true">
      <div className={styles.scale} style={{ background: gradient }}>
        {position != null && <div className={styles.marker} style={{ left: `${position * 100}%` }} />}
      </div>
      <div className={styles.labels}>
        <span>{min}</span>
        <span>{max}</span>
      </div>
    </div>
  );
};

const getStyles = (theme: GrafanaTheme2) => ({
  wrapper: css({ padding: theme.spacing(1, 0), fontSize: 11 }),
  scale: css({ position: 'relative', height: 9, borderRadius: theme.shape.radius.default }),
  marker: css({
    position: 'absolute',
    top: '50%',
    width: 13,
    height: 13,
    transform: 'translate(-50%, -50%)',
    border: `2px solid ${theme.colors.text.primary}`,
    borderRadius: theme.shape.radius.default,
  }),
  labels: css({ display: 'flex', justifyContent: 'space-between', color: theme.colors.text.disabled }),
});

export const TooltipColorScale = React.memo(TooltipColorScaleComponent);
