import { type VizAnnotations } from '@grafana/schema';
import { render } from '@testing-library/react';
import {
  annotationFrame,
  CUT_TEXT,
  FULL_TEXT,
  HIDDEN_TEXT,
  REGION_TITLE,
  seriesFrame,
} from 'test/annotationTextFixture';
import { SERIES_ZLEVEL } from 'test/canvas';
import { getCanvasEvents, getComponent } from 'test/panel';

// Claims about the "Show text" annotation option: the text that the chart draws on the series
// layer, through the panel options and the real ECharts render. The baseline is
// `annotation-text.canvas.test.tsx`.

/** The text of each `fillText` call on the series layer. */
const drawnTexts = async (showAnnotationText?: boolean, annotations?: VizAnnotations) => {
  const { container } = render(
    getComponent(
      [seriesFrame],
      'line',
      {
        zLevel: { series: SERIES_ZLEVEL },
        animation: { enabled: false },
        editorMode: 'advanced',
        showAnnotationText,
        annotations,
      },
      { annotations: [annotationFrame] }
    )
  );
  const { seriesEvents } = await getCanvasEvents(container);
  return seriesEvents.filter((event) => event.type === 'fillText').map((event) => String(event.props.text));
};

describe('cartesian annotation text', () => {
  it('draws no annotation text by default', async () => {
    expect(await drawnTexts()).toEqual([]);
  });

  it('draws no annotation text with multi-row annotations, with or without lines', async () => {
    expect(await drawnTexts(true, { multiLane: true })).toEqual([]);
    expect(await drawnTexts(true, { multiLane: true, lines: { width: 2 }, regions: { opacity: 0.1 } })).toEqual([]);
  });

  it('draws the full text, and the title of an annotation with no text', async () => {
    const texts = await drawnTexts(true);
    expect(texts).toContain(FULL_TEXT);
    expect(texts).toContain(REGION_TITLE);
  });

  it('cuts a text at the next annotation, with no HTML tags', async () => {
    const texts = await drawnTexts(true);
    const cut = texts.find((text) => text.startsWith('V'));
    expect(cut).toMatch(/^V[^<>]*\.\.\.$/);
    expect(CUT_TEXT.startsWith(cut!.slice(0, -3))).toBe(true);
    expect(cut!.length).toBeLessThan(CUT_TEXT.length);
  });

  it('draws no text when the next annotation is too near', async () => {
    const texts = await drawnTexts(true);
    expect(texts).toHaveLength(3);
    expect(texts).not.toContain(HIDDEN_TEXT);
  });
});
