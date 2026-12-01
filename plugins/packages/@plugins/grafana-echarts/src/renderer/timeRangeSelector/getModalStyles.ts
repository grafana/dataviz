import { css } from '@emotion/css';
import { type GrafanaTheme2 } from '@grafana/data';
export const getModalStyles = (theme: GrafanaTheme2) => ({
  modalBackdrop: css({
    position: 'fixed',
    zIndex: theme.zIndex.modalBackdrop,
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: theme.components.overlay.background,
    [theme.transitions.handleMotion('no-preference')]: {
      transition: theme.transitions.create('opacity', { duration: theme.transitions.duration.standard }),
    },
  }),
});
