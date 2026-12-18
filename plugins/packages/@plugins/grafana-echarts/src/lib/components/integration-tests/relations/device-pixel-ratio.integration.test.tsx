import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { getInstanceByDom } from 'lib/echarts/echarts';
import { readLiveForcePositions } from 'lib/echarts/relations/options/forcePositions';
import { readLiveRelationsView } from 'lib/echarts/relations/options/view';
import { getChart } from 'test/canvas';
import { height, width } from 'test/panel';
import { edgesFrame, nodesFrame } from 'test/relations';
import { renderRelations } from 'test/relationsCanvas';

describe('a change of the device pixel ratio (a browser zoom)', () => {
  const original = window.devicePixelRatio;
  afterEach(() => {
    window.devicePixelRatio = original;
    jest.restoreAllMocks();
  });

  /** Render a force graph at ratio 1, and return a function that changes the ratio to 2. */
  const renderForce = async () => {
    const listeners: Array<() => void> = [];
    jest.spyOn(window, 'matchMedia').mockImplementation(
      () =>
        ({
          addEventListener: (_: string, listener: () => void) => listeners.push(listener),
          removeEventListener: jest.fn(),
        }) as unknown as MediaQueryList
    );
    window.devicePixelRatio = 1;
    const { container } = await renderRelations({
      frames: [nodesFrame, edgesFrame],
      options: { relationsLayout: 'force', relationsZoom: true },
    });
    // The instance with the chart type of this package, which the `readLive` functions take.
    const liveChart = () => getInstanceByDom(getChart(container).chartInstanceDom)!;
    const widthBefore = container.querySelector('canvas')?.width ?? NaN;
    const doubleRatio = async () => {
      const before = liveChart();
      window.devicePixelRatio = 2;
      act(() => listeners.forEach((listener) => listener()));
      expect(liveChart()).not.toBe(before);
      // The new instance makes its canvas at its first paint.
      await waitFor(() => expect(container.querySelector('canvas')?.width).toBe(widthBefore * 2));
    };
    return { liveChart, doubleRatio };
  };

  it('draws the canvas at the new ratio, and keeps the positions of a force graph', async () => {
    const { liveChart, doubleRatio } = await renderForce();
    const positionsBefore = [...readLiveForcePositions(liveChart())];
    expect(positionsBefore.length).toBeGreaterThan(0);

    await doubleRatio();

    const positionsAfter = new Map(readLiveForcePositions(liveChart()));
    for (const [id, [x, y]] of positionsBefore) {
      expect(positionsAfter.get(id)?.[0]).toBeCloseTo(x, 3);
      expect(positionsAfter.get(id)?.[1]).toBeCloseTo(y, 3);
    }
  });

  it('keeps the start view of a graph after a zoom and then a reset', async () => {
    const { liveChart, doubleRatio } = await renderForce();
    liveChart().dispatchAction({
      type: 'graphRoam',
      seriesIndex: 0,
      zoom: 2,
      originX: width / 2,
      originY: height / 2,
    });
    expect(readLiveRelationsView(liveChart())?.zoom).toBeCloseTo(2);
    fireEvent.click(screen.getByLabelText('Reset zoom'));
    expect(readLiveRelationsView(liveChart())?.zoom).toBe(1);

    await doubleRatio();

    expect(readLiveRelationsView(liveChart())?.zoom).toBe(1);
  });
});
