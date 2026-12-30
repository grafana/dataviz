import { FieldType, toDataFrame } from '@grafana/data';
import { render } from '@testing-library/react';
import { type SeriesType } from 'editor/types';
import { getChart } from 'test/canvas';
import { getComponent, waitForFinished } from 'test/panel';
import { clickAt, dispatch } from 'test/tooltipPointer';
import { tileBox } from 'test/treemap';

// A profile can have more levels than the call stack of the browser, and ECharts walks the tree with functions that
// call themselves for each level (#1152).

/** The root `total` has the branch `level 1` > `level 2` > ... and a branch `io` > `read` next to it. */
const profile = (levels: number) => {
  const deep = Array.from({ length: levels - 1 }, (_, index) => index + 1);
  return toDataFrame({
    fields: [
      { name: 'level', type: FieldType.number, values: [0, ...deep, 1, 2] },
      { name: 'value', type: FieldType.number, values: [100, ...deep.map(() => 60), 40, 40] },
      {
        name: 'label',
        type: FieldType.string,
        values: ['total', ...deep.map((level) => `level ${level}`), 'io', 'read'],
      },
    ],
  });
};

const draw = async (levels: number, type: SeriesType) => {
  const { container } = render(
    getComponent([profile(levels)], type, { animation: { enabled: false } }, {}, {}, 'hierarchy')
  );
  const chart = getChart(container).chart!;
  await waitForFinished(chart);
  return chart;
};

describe('a profile with more levels than the call stack', () => {
  it('draws the first levels as a treemap, and a click on a parent shows the levels below it', async () => {
    const chart = await draw(2500, 'treemap');
    expect(tileBox(chart, '▶ level 4')).toBeDefined();

    const header = tileBox(chart, 'level 3')!;
    await dispatch(chart, 'mousemove', header.x + header.width / 2, header.y + 5);
    await clickAt(chart, header.x + header.width / 2, header.y + 5);
    await waitForFinished(chart);

    expect(tileBox(chart, '▶ level 8')).toBeDefined();
    expect(tileBox(chart, 'io')).toBeUndefined();
  });

  it('drills down into a branch next to the deep one', async () => {
    const chart = await draw(2500, 'treemap');
    const header = tileBox(chart, 'io')!;
    await dispatch(chart, 'mousemove', header.x + header.width / 2, header.y + 5);
    await clickAt(chart, header.x + header.width / 2, header.y + 5);
    await waitForFinished(chart);

    expect(tileBox(chart, 'read')).toBeDefined();
    expect(tileBox(chart, 'level 1')).toBeUndefined();
    expect(tileBox(chart, 'All')).toBeDefined();
  });

  it('draws each node of a sunburst with 1,000 levels', async () => {
    const chart = await draw(1000, 'sunburst');
    const arcs = chart
      .getZr()
      .storage.getDisplayList(true)
      .filter(({ type }) => type === 'sector');
    expect(arcs).toHaveLength(1002);
  });
});
