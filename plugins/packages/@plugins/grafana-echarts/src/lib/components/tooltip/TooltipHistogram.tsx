import { css } from '@emotion/css';
import { type GrafanaTheme2 } from '@grafana/data';
import { useStyles2 } from '@grafana/ui';
import { type HeatmapColumn } from 'lib/echarts/converters/heatmapColumn';
import React from 'react';

const WIDTH = 264;
const HEIGHT = 64;

const TooltipHistogramComponent: React.FC<HeatmapColumn> = ({ counts, active }) => {
  const styles = useStyles2(getStyles);
  const max = counts.reduce((a, b) => Math.max(a, b), 0);
  const slot = WIDTH / counts.length;
  const width = Math.max(1, slot - 1);
  const bars = counts.map((count, i) => {
    const height = Math.max(1, Math.round((HEIGHT * count) / max));
    return count > 0 ? `M${i * slot} ${HEIGHT}v${-height}h${width}v${height}z` : '';
  });
  return (
    <div className={styles.wrapper} data-testid="tooltip-histogram" aria-hidden="true">
      <svg className={styles.histogram} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none">
        <path className={styles.bars} d={bars.filter((_, i) => i !== active).join('')} />
        <path className={styles.active} d={bars[active]} />
      </svg>
    </div>
  );
};

const getStyles = (theme: GrafanaTheme2) => ({
  wrapper: css({ padding: theme.spacing(1, 0) }),
  histogram: css({ display: 'block', width: WIDTH, maxWidth: '100%', height: HEIGHT }),
  bars: css({ fill: '#2E3036' }),
  active: css({ fill: '#5794F2' }),
});

export const TooltipHistogram = React.memo(TooltipHistogramComponent);
