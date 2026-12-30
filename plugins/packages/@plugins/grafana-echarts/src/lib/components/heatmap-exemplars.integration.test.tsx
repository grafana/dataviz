import { type DataFrame, FieldType, type InterpolateFunction, toDataFrame } from '@grafana/data';
import { SortOrder, TooltipDisplayMode } from '@grafana/schema';
import { render, screen } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { EXEMPLAR_SERIES_ID } from 'lib/echarts/options/exemplarMarkers';
import { getChart, readCanvasLayer, SERIES_LAYER_SELECTOR, SERIES_ZLEVEL } from 'test/canvas';
import { cellRects, leExemplarFrame, leRowsFrame, matrixFrame } from 'test/heatmapCanvas';
import { getCanvasEvents, getComponent, theme } from 'test/panel';
import { clickAt, dispatch, renderTooltipPanel, tooltipEl, tooltipText } from 'test/tooltipPointer';
import { type PanelOptions } from 'types';

// Claims about the exemplar markers of the binned heatmap, as core Heatmap: the drawn squares, and the tooltip with
// zrender's real pointer pipeline (see `test/tooltipPointer.tsx`). The baseline is `heatmap.canvas.test.tsx`.

const exemplarTimes: number[] = leExemplarFrame.fields[0].values;

/** `leExemplarFrame` with a data link on the trace id. */
const linkedExemplars = toDataFrame({
  ...leExemplarFrame,
  fields: leExemplarFrame.fields.map((field) =>
    field.name === 'traceID'
      ? { ...field, config: { links: [{ title: 'Open trace', url: 'https://traces.example/${__value.raw}' }] } }
      : field
  ),
});

// As `templateSrv.replace` of Grafana: `__value` from the data context of the link.
const replaceVariables: InterpolateFunction = (value, scopedVars) => {
  const { field, rowIndex } = scopedVars?.__dataContext?.value ?? {};
  const raw: unknown = rowIndex === undefined ? undefined : field?.values[rowIndex];
  return value.replace('${__value.raw}', String(raw));
};

const panelOptions = (options: Partial<PanelOptions> = {}): Partial<PanelOptions> => ({
  zLevel: { series: SERIES_ZLEVEL },
  animation: { enabled: false },
  editorMode: 'advanced',
  ...options,
});

/** The pixel of the center of the marker of the exemplar at `index` of `leExemplarFrame`: the center of its row. */
const markerCenter = (chart: EChartsType, index: number): [number, number] => {
  // The `le` labels 1, 16 and +Inf are the rows 0, 2 and 3.
  const row = [0, 2, 3][index];
  const [x, y] = chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [exemplarTimes[index], row + 0.5]);
  return [x, y];
};

/** The default exemplar color of core, as the canvas gives it back. */
const CORE_COLOR = 'rgba(255, 0, 255, 0.7)';

/** The rects of the series layer that have the fill `color`, as the canvas gives it back. */
const markers = async (options: Partial<PanelOptions>, annotations: DataFrame[], color: string) => {
  const { container } = render(
    getComponent(
      [options.heatmapLayout === 'matrix' ? matrixFrame : leRowsFrame],
      'heatmap',
      panelOptions(options),
      {
        annotations,
      },
      undefined,
      'heatmap'
    )
  );
  const { seriesEvents } = await getCanvasEvents(container);
  return {
    rects: cellRects(seriesEvents).filter((rect) => rect.fillStyle === color),
    chart: getChart(container).chart!,
  };
};

const renderPanel = (options: Partial<PanelOptions> = {}, frames: DataFrame[] = [leRowsFrame]) =>
  renderTooltipPanel({
    frames,
    seriesType: 'heatmap',
    family: 'heatmap',
    annotations: [linkedExemplars],
    options: panelOptions(options),
    panelProps: { replaceVariables },
  });

describe('heatmap exemplar markers', () => {
  it('draws a square of 6 px at the center of the row of each le label, in the color of exemplars.color', async () => {
    // The canvas gives a hex color back in lower case.
    const blue = theme.visualization.getColorByName('blue').toLowerCase();
    const { rects, chart } = await markers({ exemplars: { color: 'blue' } }, [leExemplarFrame], blue);
    // The label 5 has no row, so it has no marker.
    expect(rects.map(({ x, y, width, height }) => ({ x: x + 3, y: y + 3, width, height }))).toEqual(
      [0, 1, 2].map((index) => {
        const [x, y] = markerCenter(chart, index);
        return { x: expect.closeTo(x, 6), y: expect.closeTo(y, 6), width: 6, height: 6 };
      })
    );
  });

  // Core extends a numeric Y axis to an exemplar out of its range, and the cells then fill less of the plot.
  it('keeps the Y axis of the cells with an exemplar above the buckets', async () => {
    const linear = { rowsFrame: { yBucketScale: { type: 'linear' as const } } };
    const high = toDataFrame({
      name: 'exemplar',
      fields: [
        { name: 'Time', type: FieldType.time, values: [exemplarTimes[0]] },
        { name: 'Value', type: FieldType.number, values: [1000] },
      ],
    });
    const pixelOf16 = async (annotations: DataFrame[]) =>
      (await markers(linear, annotations, CORE_COLOR)).chart.convertToPixel({ yAxisIndex: 0 }, 16);
    expect(await pixelOf16([high])).toBe(await pixelOf16([]));
  });

  it('draws the markers in the default color of core, and none in the Matrix layout', async () => {
    const { rects: binned } = await markers({}, [leExemplarFrame], CORE_COLOR);
    expect(binned).toHaveLength(3);
    const { rects } = await markers({ heatmapLayout: 'matrix' }, [leExemplarFrame], CORE_COLOR);
    expect(rects).toEqual([]);
  });
});

describe('heatmap exemplar tooltip', () => {
  it.each([TooltipDisplayMode.Single, TooltipDisplayMode.Multi])(
    'shows the time and the fields of the hovered exemplar in the %s mode, as core',
    async (mode) => {
      const chart = await renderPanel({ tooltip: { mode, sort: SortOrder.None } });
      await dispatch(chart, 'mousemove', ...markerCenter(chart, 1));
      // The header is "Exemplar" and the time. The value field has the name of the frame.
      expect(tooltipText()).toContain('Exemplar2026-07-04 05:11:34');
      expect(tooltipText()).toContain('exemplar9le16traceIDb2');
      expect(tooltipText()).not.toContain('Bucket');
      // The link is in the footer also before a click, as core.
      expect(screen.getByText('Open trace')).toBeInTheDocument();
      // Core Heatmap keeps the tooltip at the cursor, and click-through until a pin.
      expect(tooltipEl()?.style.pointerEvents).toBe('none');
    }
  );

  it('pins the tooltip on a click, with the data link of the exemplar', async () => {
    const chart = await renderPanel();
    const [x, y] = markerCenter(chart, 1);
    await dispatch(chart, 'mousemove', x, y);
    await clickAt(chart, x, y);
    // A move off the marker keeps a pinned tooltip.
    await dispatch(chart, 'mousemove', x + 60, y + 60);
    expect(tooltipEl()?.querySelector('[aria-label="Close"]')).not.toBeNull();
    expect(screen.getByRole('menuitem', { name: /Open trace/ })).toHaveAttribute('href', 'https://traces.example/b2');
  });

  // A hover of a cell lifts the cell over the elements of its series level. The marker must stay over it.
  it('shows the exemplar tooltip on a marker that the pointer reaches from its cell', async () => {
    const chart = await renderPanel();
    const [x, y] = markerCenter(chart, 1);
    await dispatch(chart, 'mousemove', x, y + 20);
    expect(tooltipText()).toContain('Bucket');
    await dispatch(chart, 'mousemove', x, y);
    expect(tooltipText()).toContain('Exemplar2026-07-04 05:11:34');
  });

  it('draws the hover box of core on a hovered marker', async () => {
    const chart = await renderPanel();
    const [x, y] = markerCenter(chart, 1);
    // The rects of 5 px of the last paint of the series layer, with the fill and the stroke they were drawn with.
    const hoverBoxes = () => {
      chart.getZr().flush();
      const events = readCanvasLayer(document.body, SERIES_LAYER_SELECTOR);
      const paint = events.slice(events.map((event) => event.type).lastIndexOf('clearRect'));
      const style = { fillStyle: '', strokeStyle: '' };
      return paint.flatMap((event) => {
        if (event.type === 'fillStyle' || event.type === 'strokeStyle') {
          style[event.type] = event.props.value;
        }
        const rect = event.type === 'rect' ? event.props : undefined;
        return rect?.width === 5 ? [{ x: rect.x, y: rect.y, ...style }] : [];
      });
    };
    expect(hoverBoxes()).toEqual([]);
    await dispatch(chart, 'mousemove', x, y);
    expect(hoverBoxes()).toEqual([
      {
        x: expect.closeTo(x - 2.5, 6),
        y: expect.closeTo(y - 2.5, 6),
        fillStyle: 'rgba(255, 255, 255, 0.3)',
        strokeStyle: '#ffffff',
      },
    ]);
  });

  it('shows the cell tooltip on a cell after a marker hover', async () => {
    const chart = await renderPanel();
    const [x, y] = markerCenter(chart, 1);
    await dispatch(chart, 'mousemove', x, y);
    expect(tooltipText()).toContain('Exemplar');
    // 20 px under the marker: the same cell, and no marker.
    await dispatch(chart, 'mousemove', x, y + 20);
    expect(tooltipText()).toContain('Bucket');
    expect(tooltipText()).not.toContain('Exemplar');
  });

  // With a cartesian overlay, the All mode is an axis tooltip that lists the overlay series. The item tooltip of a
  // marker comes first.
  it('shows the exemplar tooltip on a marker over the axis tooltip of a cartesian overlay', async () => {
    const overlay = toDataFrame({
      fields: [
        leRowsFrame.fields[0],
        { name: 'rate', type: FieldType.number, values: [1, 2, 3], config: { custom: { seriesType: 'line' } } },
      ],
    });
    const chart = await renderPanel({ tooltip: { mode: TooltipDisplayMode.Multi, sort: SortOrder.None } }, [
      leRowsFrame,
      overlay,
    ]);
    const [x, y] = markerCenter(chart, 1);
    await dispatch(chart, 'mousemove', x, y);
    expect(tooltipText()).toContain('Exemplar2026-07-04 05:11:34');
    await dispatch(chart, 'mousemove', x, y + 20);
    expect(tooltipText()).toContain('rate');
    expect(tooltipText()).not.toContain('Exemplar');
  });

  it('shows no tooltip on a marker in the Hidden mode, as core', async () => {
    const chart = await renderPanel({ tooltip: { mode: TooltipDisplayMode.None, sort: SortOrder.None } });
    // The marker draws.
    const series = chart.getOption().series as Array<{ id?: string; data?: unknown[] }>;
    expect(series.find((entry) => entry.id === EXEMPLAR_SERIES_ID)?.data).toHaveLength(3);
    await dispatch(chart, 'mousemove', ...markerCenter(chart, 1));
    expect(tooltipEl()).toBeNull();
  });
});
