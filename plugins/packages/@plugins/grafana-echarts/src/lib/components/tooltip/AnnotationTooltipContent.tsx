import { css, cx } from '@emotion/css';
import { type GrafanaTheme2, textUtil } from '@grafana/data';
import { Stack, Tag, useStyles2 } from '@grafana/ui';
import { type AnnotationTooltipContent as Content } from 'lib/echarts/tooltip/types';
import React from 'react';
import { AnnotationTooltipHeader } from './AnnotationTooltipHeader';

interface Props {
  annotation: Content;
  /** The edit and delete buttons of an annotation of a cluster, for its header. */
  actions?: (annotation: Content) => React.ReactNode;
  /** The data links of an annotation of a cluster, under its content. */
  links?: (annotation: Content) => React.ReactNode;
}

/**
 * The body of the tooltip of an annotation marker, as core's `AnnotationTooltipBody`: the title
 * and the text as sanitized HTML, the alert text, and the tags as `Tag`, with a color for each tag name. The
 * `AnnotationTooltipHeader` above it shows the time, and the edit and delete buttons (`EChartsTooltip`).
 * A cluster shows each of its annotations with a header (its number, its time and its buttons) and a
 * body, as core's `AnnotationTooltipCluster`, and then the data links of that annotation. Core shows
 * only the links of the first row of the frame for a cluster.
 * https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/timeseries/plugins/annotations/AnnotationTooltipBody.tsx
 * https://github.com/grafana/grafana/blob/v13.3.0/public/app/plugins/panel/timeseries/plugins/annotations/AnnotationTooltipCluster.tsx
 * https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/text/sanitize.ts
 * https://developers.grafana.com/ui/latest/index.html?path=/docs/information-tag--docs
 */
export const AnnotationTooltipContent: React.FC<Props> = ({
  annotation: { title, text, alertText, tags, cluster },
  actions,
  links,
}) => {
  const styles = useStyles2(getStyles);
  if (cluster) {
    return (
      <div className={styles.cluster}>
        {cluster.map((member, index) => (
          // The annotations of a cluster are a fixed list, so the index is a stable key.
          <div className={cx(styles.member, index % 2 === 0 && styles.zebra)} key={index}>
            <AnnotationTooltipHeader
              time={member.time ?? ''}
              index={index + 1}
              alertState={member.alertState}
              avatarUrl={member.avatarUrl}
            >
              {actions?.(member)}
            </AnnotationTooltipHeader>
            <AnnotationTooltipContent annotation={member} />
            {links?.(member)}
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className={styles.body}>
      {title && <div dangerouslySetInnerHTML={{ __html: textUtil.sanitize(title) }} />}
      {text && <div className={styles.text} dangerouslySetInnerHTML={{ __html: textUtil.sanitize(text) }} />}
      {alertText}
      {tags.length > 0 && (
        <Stack gap={0.5} wrap={true}>
          {tags.map((tag, index) => (
            // The tags are a fixed list, so the index is a stable key.
            <Tag name={tag} key={index} />
          ))}
        </Stack>
      )}
    </div>
  );
};

// Core styles (AnnotationMarker `annoBox`, AnnotationTooltipBody, AnnotationTooltipCluster).
const getStyles = (theme: GrafanaTheme2) => ({
  body: css({
    minWidth: 300,
    whiteSpace: 'initial',
    padding: theme.spacing(1),
    fontSize: theme.typography.bodySmall.fontSize,
    color: theme.colors.text.secondary,
    a: { color: theme.colors.text.link },
  }),
  text: css({ paddingBottom: theme.spacing(1) }),
  // Core `AnnotationTooltipCluster`: a 260 px scroll area, with a line after each annotation.
  cluster: css({ maxHeight: 260, overflowY: 'auto' }),
  member: css({ borderBottom: `1px solid ${theme.colors.border.medium}` }),
  // Core `zebra`: the first annotation, and each second one after it.
  zebra: css({ backgroundColor: theme.colors.background.primary }),
});
