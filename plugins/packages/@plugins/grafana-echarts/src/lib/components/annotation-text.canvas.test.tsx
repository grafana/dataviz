import { type DataFrame } from '@grafana/data';
import { render } from '@testing-library/react';
import { type SeriesType } from 'editor/types';
import { annotationFrame, candleAnnotationFrame, ohlcFrame, seriesFrame } from 'test/annotationTextFixture';
import { normalizeCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { getCanvasEvents, getComponent, height, width } from 'test/panel';

// Canvas baselines of the "Show text" annotation option: the text of each annotation at the top
// of the plot. The text draws with the markers on the series layer, so that layer is the baseline
// and the default layer (the grid, the lines and the band) is context.
// The claims are in `annotation-text.integration.test.tsx`.

const renderEvents = async (frame: DataFrame, seriesType: SeriesType, annotations: DataFrame) => {
  const { container } = render(
    getComponent(
      [frame],
      seriesType,
      {
        zLevel: { series: SERIES_ZLEVEL },
        animation: { enabled: false },
        editorMode: 'advanced',
        showAnnotationText: true,
      },
      { annotations: [annotations] }
    )
  );
  return getCanvasEvents(container);
};

describe('cartesian annotation text', () => {
  it('draws a cut text, no text where there is no space, a full text and the title of a region', async () => {
    const { defaultEvents, seriesEvents } = await renderEvents(seriesFrame, 'line', annotationFrame);
    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });

  it('draws the text at the nearest candles of a candlestick', async () => {
    const { defaultEvents, seriesEvents } = await renderEvents(ohlcFrame, 'candlestick', candleAnnotationFrame);
    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });
});
