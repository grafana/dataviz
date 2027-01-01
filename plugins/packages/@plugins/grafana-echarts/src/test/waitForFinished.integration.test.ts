import { configure } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { init } from 'lib/echarts/echarts';
import { waitForFinished } from 'test/panel';

const startAnimation = (duration: number, loop: boolean) => {
  const chart = init(document.createElement('div'), null, { width: 100, height: 100 }) as unknown as EChartsType;
  const zr = chart.getZr();
  zr.animation.animate({ x: 0 }, { loop }).when(duration, { x: 1 }).start();
  zr.refresh();
  zr.flush();
  return chart;
};

describe('waitForFinished', () => {
  beforeAll(() => configure({ asyncUtilTimeout: 100 }));

  it('takes a finished event that comes between the last poll and the limit', async () => {
    await expect(waitForFinished(startAnimation(70, false))).resolves.toBeUndefined();
  });

  it('fails with the unfinished work of a chart that does not finish', async () => {
    const chart = startAnimation(50, true);
    await expect(waitForFinished(chart)).rejects.toThrow('animation of 50 ms');
    chart.dispose();
  });
});
