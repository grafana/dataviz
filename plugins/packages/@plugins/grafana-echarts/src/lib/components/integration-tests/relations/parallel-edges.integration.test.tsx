import { FieldType, toDataFrame } from '@grafana/data';
import { render } from '@testing-library/react';

import { getChart } from 'test/canvas';
import { getComponent, getSeriesCanvasEvents, height, width } from 'test/panel';
import { seedMathRandom } from 'test/random';
import { asPipelineWould, canvasOptions, labelPositions } from 'test/relationsCanvas';

const edges = toDataFrame({
  name: 'edges',
  fields: [
    { name: 'id', type: FieldType.string, values: ['e1', 'e2', 'e3', 'e4', 'e5'] },
    { name: 'source', type: FieldType.string, values: ['a', 'a', 'a', 'c', 'c'] },
    { name: 'target', type: FieldType.string, values: ['b', 'c', 'c', 'a', 'd'] },
    { name: 'mainstat', type: FieldType.number, values: [1, 22, 5, 7, 3] },
  ],
});

describe('relations parallel edges', () => {
  it.each([
    ['force', 0.2],
    ['none', 0.2],
    ['circular', 0.2],
    ['circular', undefined],
  ] as const)(
    'stay side by side in a %s layout with Link curveness %s, through a resize and a zoom',
    async (relationsLayout, relationsCurveness) => {
      seedMathRandom();
      const options = canvasOptions({
        relationsLayout,
        relationsCurveness,
        relationsShowEdgeValues: true,
        relationsHideOverlappingLabels: false,
      });
      const panel = (scale: number) => {
        const size = { width: width * scale, height: height * scale };
        return getComponent(asPipelineWould([edges]), 'graph', options, undefined, size, 'relations');
      };
      const { container, rerender } = render(panel(1));
      const expectSideBySide = async () => {
        const labels = labelPositions((await getSeriesCanvasEvents(container)).seriesEvents);
        const at = (text: string) => labels.find((label) => label.text === text) ?? { x: NaN, y: NaN };
        const [a, c, first, second] = ['a', 'c', '22', '5'].map(at);
        const [x, y, dx, dy] = [c.x - a.x, c.y - a.y, second.x - first.x, second.y - first.y];
        expect((dx * x + dy * y) / (x ** 2 + y ** 2)).toBeCloseTo(0, 1);
        expect((dx * y - dy * x) / (x ** 2 + y ** 2)).toBeCloseTo(0.15, 1);
      };
      await expectSideBySide();

      rerender(panel(1.5));
      await expectSideBySide();

      const zoom = { type: 'graphRoam', seriesIndex: 0, zoom: 1.4, originX: 0, originY: 0 };
      getChart(container).chart!.dispatchAction(zoom);
      await expectSideBySide();
    }
  );
});
