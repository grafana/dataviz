import { css, cx } from '@emotion/css';
import { type GrafanaTheme2, textUtil } from '@grafana/data';
import { useStyles2 } from '@grafana/ui';
import { type AnnotationTooltipContent } from 'lib/echarts/tooltip/types';
import React from 'react';
import { AnnotationAlertState } from './AnnotationAlertState';

interface Props extends Pick<AnnotationTooltipContent, 'alertState' | 'avatarUrl'> {
  /** The time of the annotation, or the time range of a region or a cluster. */
  time: string;
  /** The number of an annotation in the tooltip of a cluster, from 1. */
  index?: number;
  /** The number of annotations of a cluster, at the right of its time range. */
  count?: string;
  /** The edit and delete buttons. */
  children?: React.ReactNode;
}

/**
 * The header of the tooltip of an annotation marker, as core's `AnnotationTooltipHeader` in Grafana 13.3: the
 * avatar, the alert state, and the time in the monospace font at the regular weight, with a line under them. A
 * cluster has its count at the right of the time range. Each annotation of a cluster has its number at the start.
 * https://github.com/grafana/grafana/blob/v13.3.0/public/app/plugins/panel/timeseries/plugins/annotations/AnnotationTooltipHeader.tsx
 */
export const AnnotationTooltipHeader: React.FC<Props> = ({ time, index, count, alertState, avatarUrl, children }) => {
  const styles = useStyles2(getStyles);
  return (
    <div className={cx(styles.header, count != null && styles.cluster)}>
      {index != null && <span className={styles.index}>{index}</span>}
      {avatarUrl && <img className={styles.avatar} alt="Annotation avatar" src={textUtil.sanitizeUrl(avatarUrl)} />}
      {alertState && <AnnotationAlertState state={alertState} />}
      <span className={styles.time}>{time}</span>
      {count != null && <span className={styles.count}>{count}</span>}
      {children}
    </div>
  );
};

// Core styles (`header`, `meta`, `clusterIndex`, `timeRange`, `clusterCount`, `clusterWrapper`).
const getStyles = (theme: GrafanaTheme2) => ({
  header: css({
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing(1),
    padding: theme.spacing(0.5, 1),
    fontSize: theme.typography.fontSize,
    color: theme.colors.text.primary,
    whiteSpace: 'nowrap',
    borderBottom: `1px solid ${theme.colors.border.weak}`,
  }),
  // The header of a cluster stays above its list of annotations, which scrolls. The close button of a pinned
  // tooltip must stay above this header (`closeButton` in `EChartsTooltip`).
  cluster: css({ position: 'relative', zIndex: 1, boxShadow: theme.shadows.z1 }),
  index: css({ fontWeight: theme.typography.fontWeightBold }),
  avatar: css({ width: theme.spacing(4), height: theme.spacing(4), borderRadius: theme.shape.radius.circle }),
  time: css({ flexGrow: 1, fontFamily: theme.typography.fontFamilyMonospace }),
  count: css({ fontSize: theme.typography.bodySmall.fontSize }),
});
