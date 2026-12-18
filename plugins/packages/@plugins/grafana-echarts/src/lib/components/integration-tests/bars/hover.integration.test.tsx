import { SortOrder, TooltipDisplayMode } from '@grafana/schema';
import { screen } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { readLayeredCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { CROSSHAIR_COLOR } from 'lib/echarts/tooltip/option';
import { type BarCanvasEvent, categoryFrame, fills, timeFrame } from 'test/barCanvas';
import { dispatch, renderTooltipPanel, tooltipText } from 'test/tooltipPointer';
import { type PanelOptions } from 'types';

// Hover and legend options on category bars (core Bar chart): the All tooltip
// lists every series at the hovered category, "Hide in area" drops a series from
// the tooltip or the legend, and "Highlight full area on hover" draws a band over
// the category. Driven through zrender's real pointer pipeline (see
// `test/tooltipPointer.tsx`), so ECharts' own hit-testing runs.

const frame = (hideB: object = {}) =>
  categoryFrame([
    { name: 'Alpha', values: [10, 20, 30, 40] },
    { name: 'Bravo', values: [30, 20, 10, 40], config: { custom: { hideFrom: { viz: false, ...hideB } } } },
  ]);

const renderPanel = (options: Partial<PanelOptions>, hideB: object = {}) =>
  renderTooltipPanel({
    frames: [frame(hideB)],
    seriesType: 'bar',
    family: 'cartesian',
    options: {
      zLevel: { series: SERIES_ZLEVEL },
      animation: { enabled: false },
      editorMode: 'advanced',
      showValues: 'never',
      ...options,
    },
  });

/** Hover the middle of a bar of the first series, read off the laid-out bar rather than guessed. */
const hoverBar = async (chart: EChartsType, dataIndex: number) => {
  // `getModel` is not part of the public typings; see `markPoint` in `test/tooltipPointer.tsx`.
  const model = (chart as unknown as { getModel: () => { getSeriesByIndex: (i: number) => SeriesModel } }).getModel();
  const { x, y, width, height } = model.getSeriesByIndex(0).getData().getItemLayout(dataIndex);
  await dispatch(chart, 'mousemove', x + width / 2, y + height / 2);
};
const hoverFirstBar = (chart: EChartsType) => hoverBar(chart, 0);

interface SeriesModel {
  getData: () => { getItemLayout: (i: number) => { x: number; y: number; width: number; height: number } };
}

interface Point {
  x: number;
  y: number;
}

/** The end points of each line that the layer strokes with the crosshair color. */
const crosshairLines = (events: BarCanvasEvent[]): Point[][] => {
  const lines: Point[][] = [];
  let crosshair = false;
  for (const event of events) {
    if (event.type === 'strokeStyle') {
      crosshair = event.props.value === CROSSHAIR_COLOR;
    } else if (event.type === 'stroke' && crosshair) {
      // The canvas mock records the path of each stroke.
      const path = event.props.path as BarCanvasEvent[];
      lines.push(
        path.filter(({ type }) => type === 'moveTo' || type === 'lineTo').map(({ props }) => props as unknown as Point)
      );
    }
  }
  return lines;
};

describe('bar hover and legend', () => {
  it('lists every series at the hovered category in the All tooltip', async () => {
    const chart = await renderPanel({ tooltip: { mode: TooltipDisplayMode.Multi, sort: SortOrder.None } });
    await hoverFirstBar(chart);
    expect(tooltipText()).toContain('Alpha');
    expect(tooltipText()).toContain('Bravo');
  });

  // Core "Bar alignment" (#122): a bar that is not at the center of its time keeps its row in the All tooltip.
  it.each([
    ['a Before bar and an After bar', [-1, 1], {}],
    ['a Before bar and a line', [-1, 0], { custom: { seriesType: 'line' } }],
  ])('lists %s at the hovered time in the All tooltip', async (_, alignments, second) => {
    const frame = timeFrame('First', [1, 2, 3], [10, 20, 30]);
    frame.fields[1].config = { custom: { barAlignment: alignments[0] } };
    frame.fields.push({
      ...frame.fields[1],
      name: 'Second',
      values: [12, 18, 22],
      config: { custom: { barAlignment: alignments[1] }, ...second },
    });
    const chart = await renderTooltipPanel({
      frames: [frame],
      seriesType: 'bar',
      family: 'cartesian',
      options: {
        zLevel: { series: SERIES_ZLEVEL },
        animation: { enabled: false },
        editorMode: 'advanced',
        showValues: 'never',
        // A wide bar: its middle is far from its time.
        barWidth: 70,
        tooltip: { mode: TooltipDisplayMode.Multi, sort: SortOrder.None },
      },
    });
    // The middle of the second bar of First. Each row is the value of that time, not of the time before.
    await hoverBar(chart, 1);
    expect(tooltipText()).toContain('First20');
    expect(tooltipText()).toContain('Second18');
    // The time axis draws no cursor line when it has no series: the hidden axes draw the one line at the time.
    const [timeAxis] = chart.getOption().xAxis as Array<{ axisPointer?: { show?: unknown } }>;
    expect(timeAxis.axisPointer?.show === false).toBe(alignments.every((alignment) => alignment !== 0));
  });

  // The crosshair is the only mark that `tooltip.mode` draws on the canvas.
  const crosshairAfterHover = async (mode: TooltipDisplayMode) => {
    const frame = timeFrame('First', [1, 2, 3], [10, 20, 30]);
    const chart = await renderTooltipPanel({
      frames: [frame],
      seriesType: 'bar',
      family: 'cartesian',
      options: {
        zLevel: { series: SERIES_ZLEVEL },
        animation: { enabled: false },
        editorMode: 'advanced',
        showValues: 'never',
        tooltip: { mode, sort: SortOrder.None },
      },
    });
    await hoverBar(chart, 1);
    chart.getZr().flush();
    return {
      lines: crosshairLines(readLayeredCanvasEvents(chart.getDom()).defaultEvents as BarCanvasEvent[]),
      // https://echarts.apache.org/en/api.html#echartsInstance.convertToPixel
      x: chart.convertToPixel({ xAxisIndex: 0 }, frame.fields[0].values[1]),
    };
  };

  it.each([TooltipDisplayMode.Single, TooltipDisplayMode.Multi])(
    'strokes the vertical crosshair line at the hovered time with the tooltip mode %s',
    async (mode) => {
      const { lines, x } = await crosshairAfterHover(mode);
      const vertical = lines.filter(([from, to]) => from.x === to.x);
      expect(vertical).toHaveLength(1);
      // ZRender moves a 1 px line to the middle of a pixel.
      expect(Math.abs(vertical[0][0].x - x)).toBeLessThanOrEqual(1);
    }
  );

  it('strokes no crosshair line with the tooltip mode Hidden', async () => {
    expect((await crosshairAfterHover(TooltipDisplayMode.None)).lines).toEqual([]);
  });

  it('lists only the hovered bar in the Single tooltip', async () => {
    const chart = await renderPanel({ tooltip: { mode: TooltipDisplayMode.Single, sort: SortOrder.None } });
    await hoverFirstBar(chart);
    expect(tooltipText()).toContain('Alpha');
    expect(tooltipText()).not.toContain('Bravo');
  });

  it('drops a series from the tooltip with "Hide in area: Tooltip"', async () => {
    const chart = await renderPanel(
      { tooltip: { mode: TooltipDisplayMode.Multi, sort: SortOrder.None } },
      { tooltip: true }
    );
    await hoverFirstBar(chart);
    expect(tooltipText()).toContain('Alpha');
    expect(tooltipText()).not.toContain('Bravo');
  });

  it('drops a series from the legend with "Hide in area: Legend", and still draws it', async () => {
    const chart = await renderPanel({}, { legend: true });
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.queryByText('Bravo')).not.toBeInTheDocument();
    expect(chart.getOption().series).toHaveLength(2);
  });

  it('draws a band over the hovered category with "Highlight full area on hover"', async () => {
    const gridFills = async (fullHighlight: boolean) => {
      const chart = await renderPanel({
        tooltip: { mode: TooltipDisplayMode.Single, sort: SortOrder.None },
        fullHighlight,
      });
      await hoverFirstBar(chart);
      chart.getZr().flush();
      return fills(readLayeredCanvasEvents(chart.getDom()).defaultEvents as BarCanvasEvent[]);
    };
    const plain = await gridFills(false);
    const band = [...(await gridFills(true))].filter((fill) => !plain.has(fill));
    // One translucent band fill, which the plain chart never paints.
    expect(band).toHaveLength(1);
    expect(band[0]).toMatch(/^rgba\(.*, 0\.2\)$/);
  });
});
