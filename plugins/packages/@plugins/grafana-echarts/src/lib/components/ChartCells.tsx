import { css, cx } from '@emotion/css';
import { type GrafanaTheme2 } from '@grafana/data';
import { useStyles2 } from '@grafana/ui';
import { type ChartCell } from 'lib/echarts/charts/types';
import React, { useMemo, useState } from 'react';
import { DataLinksMenu } from './DataLinksMenu';
import { type DataLinksMenuState } from './hooks/useDataLinkClicks';

interface Props {
  cells: ChartCell[];
}

/**
 * One DOM element above each cell of the canvas, as the `DataLinksContextMenu` and the `BigValue` of core: an
 * `<a>` for a value with one data link, a menu button for more, and a plain element for none. Each has the
 * browser tooltip of the cell. The browser gives the keyboard focus, Enter and Space, and the tooltip. The element paints nothing
 * but its focus ring, and its text is for a screen reader. The parent element must have a CSS position.
 * https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/DataLinks/DataLinksContextMenu.tsx
 * https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/BigValue/BigValue.tsx
 */
export const ChartCells: React.FC<Props> = ({ cells }) => {
  const styles = useStyles2(getStyles);
  const [menu, setMenu] = useState<DataLinksMenuState | null>(null);
  // A render for the menu state does not make the links of each cell again.
  const cellLinks = useMemo(() => cells.map((cell) => cell.getLinks()), [cells]);

  return (
    <>
      {cells.map((cell, index) => {
        const links = cellLinks[index];
        const style = { left: cell.x, top: cell.y, width: cell.width, height: cell.height };
        const text = <span className={styles.text}>{cell.text}</span>;
        if (links.length === 1) {
          const [link] = links;
          return (
            <a
              key={index}
              className={styles.cell}
              style={style}
              href={link.href}
              target={link.target}
              // Core has the tooltip of the cell in the link, and the browser shows the inner one.
              title={cell.tooltip ?? link.title}
              onClick={link.onClick}
            >
              {text}
            </a>
          );
        }
        if (links.length > 1) {
          return (
            <button
              key={index}
              type="button"
              aria-haspopup="menu"
              title={cell.tooltip}
              className={cx(styles.cell, styles.menuButton)}
              style={style}
              onClick={(event) => {
                // A click from the keyboard has no pointer position (`detail` is 0): the menu opens at the cell.
                // The pointer position is the one of the `WithContextMenu` of core.
                const box = event.currentTarget.getBoundingClientRect();
                const position =
                  event.detail === 0
                    ? { x: box.left, y: box.top }
                    : { x: event.pageX, y: event.pageY - window.scrollY };
                setMenu({ ...position, links });
              }}
            >
              {text}
            </button>
          );
        }
        return (
          <div key={index} className={styles.cell} style={style} title={cell.tooltip}>
            {text}
          </div>
        );
      })}
      {menu != null && <DataLinksMenu menu={menu} onClose={() => setMenu(null)} />}
    </>
  );
};

const getStyles = (theme: GrafanaTheme2) => ({
  cell: css({
    position: 'absolute',
    borderRadius: theme.shape.radius.default,
    // The ring is in the cell, because the panel cuts what is out of the chart.
    '&:focus-visible': { outline: `2px solid ${theme.colors.primary.main}`, outlineOffset: '-2px' },
  }),
  menuButton: css({ cursor: 'context-menu', background: 'none', border: 'none', padding: 0 }),
  // The text is in the accessibility tree and is not painted.
  // https://developer.mozilla.org/en-US/docs/Web/CSS/clip-path
  text: css({
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
  }),
});
