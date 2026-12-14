import { css } from '@emotion/css';
import { type GrafanaTheme2 } from '@grafana/data';
import { IconButton, useStyles2 } from '@grafana/ui';
import React from 'react';

interface Props {
  onClick: () => void;
}

export const ResetZoomButton: React.FC<Props> = ({ onClick }) => {
  const styles = useStyles2(getStyles);
  return (
    <div className={styles.wrapper}>
      <IconButton name="compress-arrows" size="sm" tooltip="Reset zoom" onClick={onClick} />
    </div>
  );
};

const getStyles = (theme: GrafanaTheme2) => ({
  wrapper: css({
    position: 'absolute',
    bottom: theme.spacing(1),
    right: theme.spacing(2),
    zIndex: 1,
    display: 'flex',
    padding: theme.spacing(0.5, 0, 0.5, 0.5),
    background: theme.colors.background.primary,
    border: `1px solid ${theme.colors.border.medium}`,
    borderRadius: theme.shape.radius.default,
  }),
});
