import { createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { registerGeoChart } from 'lib/echarts/geo/chart';
import { getChart } from 'test/canvas';
import { coordsFrame, registerTestBasemap } from 'test/geo';
import { getComponent, height, waitForFinished, width } from 'test/panel';
import { clickAt, dispatch, tooltipText } from 'test/tooltipPointer';
import { type PanelOptions } from 'types';

const europe = { id: 'europe', zoom: 4 };
const [centerX, centerY] = [width / 2, height / 2];

const panel = (options: Partial<PanelOptions> = {}) =>
  getComponent([coordsFrame([[46, 14]])], 'map', { view: europe, ...options }, undefined, undefined, 'geo');

const renderMap = async (options?: Partial<PanelOptions>) => {
  const chart = getChart(render(panel(options)).container).chart!;
  await waitForFinished(chart);
  const readOffset = () => {
    const [x, y] = chart.convertToPixel({ geoIndex: 0 }, [18, 48]) as number[];
    return [x - centerX, y - centerY];
  };
  const [startX, startY] = readOffset();
  const expectView = (dx: number, dy: number, zoom = 1) => {
    const [x, y] = readOffset();
    expect(x).toBeCloseTo(startX * zoom + dx, 6);
    expect(y).toBeCloseTo(startY * zoom + dy, 6);
  };
  return { chart, map: screen.getByRole('application', { name: 'Navigable map' }), expectView };
};

const pressAt = (map: HTMLElement, key: string, timeStamp: number, repeat: boolean) => {
  const event = createEvent.keyDown(map, { key, repeat });
  Object.defineProperty(event, 'timeStamp', { value: timeStamp });
  fireEvent(map, event);
};

describe('geo keyboard navigation', () => {
  beforeAll(() => {
    registerGeoChart();
    registerTestBasemap();
  });

  it('takes the focus before the zoom buttons, and shows a ring above the canvas', async () => {
    const { map } = await renderMap();

    await userEvent.tab();
    expect(map).toHaveFocus();
    const ring = Array.from(document.styleSheets)
      .flatMap((sheet) => Array.from(sheet.cssRules))
      .find((rule) => rule.cssText.startsWith(`.${map.className}:focus-visible::after`));
    expect(ring?.cssText).toMatch(/position: absolute;.*border: 2px solid/);

    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Zoom in' })).toHaveFocus();
  });

  it.each([
    ['{ArrowLeft}', 128, 0],
    ['{ArrowRight}', -128, 0],
    ['{ArrowUp}', 0, 128],
    ['{ArrowDown}', 0, -128],
  ])('%s moves the map by %d, %d px', async (key, dx, dy) => {
    const { expectView } = await renderMap();

    await userEvent.tab();
    await userEvent.keyboard(key);
    expectView(dx, dy);

    await userEvent.keyboard(key);
    expectView(2 * dx, 2 * dy);
  });

  it('zooms by one level about the center with plus and minus, also with no zoom buttons', async () => {
    const { expectView } = await renderMap({
      controls: { showZoom: false, mouseWheelZoom: false },
      view: { ...europe, maxZoom: 5 },
    });

    await userEvent.tab();
    await userEvent.keyboard('+');
    expectView(0, 0, 2);
    await userEvent.keyboard('+');
    expectView(0, 0, 2);
    await userEvent.keyboard('--');
    expectView(0, 0, 0.5);
  });

  it.each([
    ['ArrowLeft', 15, 1, 0],
    ['ArrowUp', 33, 0, 1],
    ['ArrowRight', 90, -1, 0],
  ])('a held %s moves by one step in 100 ms, with a repeat each %d ms', async (key, interval, x, y) => {
    const { map, expectView } = await renderMap();

    pressAt(map, key, 1000, false);
    pressAt(map, key, 1500, true);
    expectView(256 * x, 256 * y);

    for (let i = 1; i <= 10; i++) {
      pressAt(map, key, 1500 + i * interval, true);
    }
    const distance = 256 + 12.8 * interval;
    expectView(distance * x, distance * y);
  });

  it('zooms by one level in 100 ms with a held key', async () => {
    const { map, expectView } = await renderMap();

    pressAt(map, '-', 1000, false);
    pressAt(map, '-', 1500, true);
    for (let i = 1; i <= 4; i++) {
      pressAt(map, '-', 1500 + i * 25, true);
    }
    expectView(0, 0, 1 / 8);
  });

  it('does nothing when the map does not have the focus', async () => {
    const { expectView } = await renderMap();

    await userEvent.keyboard('{ArrowRight}{ArrowDown}+-+');
    await userEvent.tab();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Zoom in' })).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}{ArrowDown}+-+');
    expectView(0, 0);
  });

  it('takes only its own keys from the browser', async () => {
    const { map, expectView } = await renderMap();

    const others = [
      { key: 'Tab' },
      { key: 'PageDown' },
      { key: 'ArrowRight', shiftKey: true },
      ...['ArrowRight', '-'].flatMap((key) => [
        { key, ctrlKey: true },
        { key, metaKey: true },
        { key, altKey: true },
      ]),
    ];
    others.forEach((init) => expect(fireEvent.keyDown(map, init)).toBe(true));
    expectView(0, 0);

    expect(fireEvent.keyDown(map, { key: 'ArrowRight' })).toBe(false);
    expect(fireEvent.keyDown(map, { key: '+', shiftKey: true })).toBe(false);
    expectView(-256, 0, 2);
  });

  it('closes the hover tooltip and the pinned tooltip when a key moves the map', async () => {
    const { chart, map } = await renderMap();

    await dispatch(chart, 'mousemove', centerX, centerY);
    expect(tooltipText()).toContain('lat46');
    fireEvent.keyDown(map, { key: 'ArrowRight' });
    await waitFor(() => expect(tooltipText()).toBe(''));

    await dispatch(chart, 'mousemove', centerX - 128, centerY);
    await clickAt(chart, centerX - 128, centerY);
    expect(tooltipText()).toContain('lat46');
    fireEvent.keyDown(map, { key: 'ArrowLeft' });
    await waitFor(() => expect(tooltipText()).toBe(''));
  });

  it('is only for the map of a panel, not for a preview or another chart', () => {
    render(panel({ isPreview: true }));
    render(getComponent([coordsFrame([[46, 14]])], 'gauge', undefined, undefined, undefined, 'gauge'));

    expect(screen.queryByRole('application')).toBeNull();
  });
});
