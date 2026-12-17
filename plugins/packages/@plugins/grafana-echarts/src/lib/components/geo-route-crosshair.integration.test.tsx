import { createDataFrame, DataHoverClearEvent, DataHoverEvent, EventBusSrv, FieldType } from '@grafana/data';
import { act, screen, waitFor } from '@testing-library/react';
import { registerGeoChart } from 'lib/echarts/geo/chart';
import { registerTestBasemap } from 'test/geo';
import { waitForFinished } from 'test/panel';
import { renderTooltipPanel } from 'test/tooltipPointer';
import { type PanelOptions } from 'types';

// The crosshair of the core route layer, drawn by the real panel over the real chart: a hover of a time in another
// panel publishes `DataHoverEvent` on the dashboard event bus.
// Core: https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/geomap/layers/data/routeLayer.tsx

const rome: [number, number] = [12.4964, 41.9028];

/** A route from Berlin to Rome with one time for each point. */
const routeFrame = createDataFrame({
  fields: [
    { name: 'time', type: FieldType.time, values: [1000, 2000] },
    { name: 'lat', type: FieldType.number, values: [52.52, rome[1]] },
    { name: 'lon', type: FieldType.number, values: [13.405, rome[0]] },
  ],
});

const options = {
  view: { id: 'europe', zoom: 4 },
  layers: [{ type: 'route', name: 'Route', location: { mode: 'auto' } }],
  tooltip: { mode: 'details' },
  legend: { showLegend: false },
} as unknown as Partial<PanelOptions>;

const renderRoute = (eventBus: EventBusSrv) =>
  renderTooltipPanel({ frames: [routeFrame], seriesType: 'map', family: 'geo', options, panelProps: { eventBus } });

const circle = async () => (await screen.findByTestId('geo-route-crosshair')).children[2];

describe('Geo route crosshair', () => {
  beforeAll(() => {
    registerGeoChart();
    registerTestBasemap();
  });

  it('draws the crosshair at the route point of the hover time, and removes it when the hover ends', async () => {
    const bus = new EventBusSrv();
    const chart = await renderRoute(bus);
    const [x, y] = chart.convertToPixel({ geoIndex: 0 }, rome) as number[];

    act(() => bus.publish(new DataHoverEvent({ point: { time: 1900 } })));
    // A layer with no saved style has the default line width 2, so the radius is 5.
    expect(await circle()).toHaveStyle({ left: `${x - 5}px`, top: `${y - 5}px`, width: '10px' });

    act(() => bus.publish(new DataHoverClearEvent()));
    await waitFor(() => expect(screen.queryByTestId('geo-route-crosshair')).toBeNull());
  });

  it('keeps the crosshair on its route point after a zoom', async () => {
    const bus = new EventBusSrv();
    const chart = await renderRoute(bus);
    const before = chart.convertToPixel({ geoIndex: 0 }, rome) as number[];
    act(() => bus.publish(new DataHoverEvent({ point: { time: 2000 } })));
    await circle();

    // https://echarts.apache.org/en/api.html#action.geo.geoRoam
    act(() => chart.dispatchAction({ type: 'geoRoam', geoIndex: 0, zoom: 2, originX: 0, originY: 0 }));
    await waitForFinished(chart);
    const [x, y] = chart.convertToPixel({ geoIndex: 0 }, rome) as number[];

    expect(Math.abs(x - before[0])).toBeGreaterThan(10);
    await waitFor(async () => expect(await circle()).toHaveStyle({ left: `${x - 5}px`, top: `${y - 5}px` }));
  });
});
