import { act, waitFor } from '@testing-library/react';
import { getInstanceByDom } from 'lib/echarts/echarts';
import { readLiveForcePositions } from 'lib/echarts/relations/options/forcePositions';
import { getChart } from 'test/canvas';
import { edgesFrame, nodesFrame } from 'test/relations';
import { renderRelations } from 'test/relationsCanvas';

describe('a change of the device pixel ratio (a browser zoom)', () => {
  const original = window.devicePixelRatio;
  afterEach(() => {
    window.devicePixelRatio = original;
    jest.restoreAllMocks();
  });

  it('draws the canvas at the new ratio, and keeps the positions of a force graph', async () => {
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
      options: { relationsLayout: 'force' },
    });
    // The instance with the chart type of this package, which `readLiveForcePositions` takes.
    const liveChart = () => getInstanceByDom(getChart(container).chartInstanceDom)!;
    const before = liveChart();
    const widthBefore = container.querySelector('canvas')?.width ?? NaN;
    const positionsBefore = [...readLiveForcePositions(before)];
    expect(positionsBefore.length).toBeGreaterThan(0);

    window.devicePixelRatio = 2;
    act(() => listeners.forEach((listener) => listener()));

    expect(liveChart()).not.toBe(before);
    // The new instance makes its canvas at its first paint.
    await waitFor(() => expect(container.querySelector('canvas')?.width).toBe(widthBefore * 2));
    const positionsAfter = new Map(readLiveForcePositions(liveChart()));
    for (const [id, [x, y]] of positionsBefore) {
      expect(positionsAfter.get(id)?.[0]).toBeCloseTo(x, 3);
      expect(positionsAfter.get(id)?.[1]).toBeCloseTo(y, 3);
    }
  });
});
