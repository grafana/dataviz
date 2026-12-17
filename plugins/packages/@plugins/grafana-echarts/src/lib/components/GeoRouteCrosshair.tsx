import { css } from '@emotion/css';
import { colorManipulator, DataHoverClearEvent, DataHoverEvent, type EventBus } from '@grafana/data';
import { type EChartsType } from 'lib/echarts/echarts';
import { type LonLat } from 'lib/grafana/geo/gazetteer';
import { getTrackPosition, type RouteTrack } from 'lib/grafana/geo/routeTrack';
import React, { type RefObject, useEffect, useState } from 'react';

interface Props {
  /** The rows of each route layer that has a time field. */
  tracks: RouteTrack[];
  /** The live ECharts instance; `null` before mount and after dispose. */
  chartRef: RefObject<EChartsType | null>;
  eventBus: EventBus;
}

/** One crosshair: the px position on the chart and the radius of the circle. */
interface Crosshair {
  x: number;
  y: number;
  radius: number;
}

/** The core `crosshairColor` of the route layer. */
const COLOR = '#607D8B';

/**
 * The crosshair of core Geomap on each route layer: when the user hovers a time in another panel, a circle and two
 * dashed lines show the route point of that time. `DataHoverClearEvent` and new data remove it. The crosshair is a
 * point of the map, as in core: it moves with the map on a zoom or a pan.
 * Core: https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/geomap/layers/data/routeLayer.tsx
 * https://echarts.apache.org/en/api.html#echartsInstance.convertToPixel
 */
export const GeoRouteCrosshair: React.FC<Props> = ({ tracks, chartRef, eventBus }) => {
  // The crosshairs belong to the tracks of their hover: new data gives new tracks, so the old ones are not drawn.
  const [hover, setHover] = useState<{ tracks: RouteTrack[]; crosshairs: Crosshair[] }>();

  useEffect(() => {
    if (!tracks.length) {
      return;
    }
    // The route points of the hover time, in degrees.
    let points: Array<{ lonLat: LonLat; radius: number }> = [];
    const draw = () => {
      const chart = chartRef.current;
      if (!chart || chart.isDisposed()) {
        return;
      }
      const crosshairs = points.flatMap(({ lonLat, radius }) => {
        const px = chart.convertToPixel({ geoIndex: 0 }, lonLat);
        return px ? [{ x: px[0], y: px[1], radius }] : [];
      });
      setHover({ tracks, crosshairs });
    };
    const hovers = eventBus.getStream(DataHoverEvent).subscribe((event) => {
      const time: unknown = event.payload?.point?.time;
      if (typeof time !== 'number') {
        return;
      }
      points = tracks.flatMap((track) => {
        const lonLat = getTrackPosition(track, time);
        return lonLat ? [{ lonLat, radius: track.radius }] : [];
      });
      draw();
    });
    const clears = eventBus.getStream(DataHoverClearEvent).subscribe(() => {
      points = [];
      setHover(undefined);
    });
    // A zoom or a pan moves the route. ECharts sends `finished` after each draw.
    // https://echarts.apache.org/en/api.html#events.finished
    // shortcut: reads the instance one time, so a chart that `EChart` makes again (a new pixel ratio) does not
    // move the crosshair until the next hover. Pass the instance as state if that matters.
    const chart = chartRef.current;
    const follow = () => {
      if (points.length) {
        draw();
      }
    };
    chart?.on('finished', follow);
    return () => {
      hovers.unsubscribe();
      clears.unsubscribe();
      if (chart && !chart.isDisposed()) {
        chart.off('finished', follow);
      }
    };
  }, [tracks, chartRef, eventBus]);

  const crosshairs = hover?.tracks === tracks ? hover.crosshairs : [];
  if (!crosshairs.length) {
    return null;
  }
  return (
    <div className={styles.wrapper} data-testid="geo-route-crosshair">
      {crosshairs.map(({ x, y, radius }, i) => (
        <React.Fragment key={i}>
          <div className={styles.horizontal} style={{ top: y }} />
          <div className={styles.vertical} style={{ left: x }} />
          <div
            className={styles.circle}
            style={{ left: x - radius, top: y - radius, width: radius * 2, height: radius * 2 }}
          />
        </React.Fragment>
      ))}
    </div>
  );
};

// The core line style: 1 px wide, with dashes and gaps of 3 px (`lineDash: [3, 3]`).
const dashes = (direction: string) => `repeating-linear-gradient(${direction}, ${COLOR} 0 3px, transparent 3px 6px)`;

const styles = {
  wrapper: css({ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }),
  horizontal: css({ position: 'absolute', left: 0, right: 0, height: 1, background: dashes('to right') }),
  vertical: css({ position: 'absolute', top: 0, bottom: 0, width: 1, background: dashes('to bottom') }),
  // The core circle: a stroke of 1 px in the crosshair color, and a fill of the same color at the alpha 0.4.
  circle: css({
    position: 'absolute',
    boxSizing: 'border-box',
    borderRadius: '50%',
    border: `1px solid ${COLOR}`,
    background: colorManipulator.alpha(COLOR, 0.4),
  }),
};
