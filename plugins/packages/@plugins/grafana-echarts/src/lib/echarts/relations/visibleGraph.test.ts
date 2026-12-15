import { getVisibleRelationsGraph } from 'lib/echarts/relations/visibleGraph';
import { legacyToWide } from 'lib/echarts/relations/converters/legacyToWide';

import { edgesFrame, nodesFrame, relationsContext } from 'test/relations';

const frames = legacyToWide([nodesFrame, edgesFrame]);

describe('getVisibleRelationsGraph', () => {
  // The panel reads one context many times in a render, and each read applies the hidden marks, the pinned
  // positions and the mark limit again. A read of the same context returns the result the first read built.
  test('returns the same result for the same context', () => {
    const ctx = relationsContext({ frames });

    const first = getVisibleRelationsGraph(ctx);

    expect(first.kind).toBe('data');
    expect(getVisibleRelationsGraph(ctx)).toBe(first);
  });

  // A different render has a different context, which can carry other data or other field config.
  test('reads a different context again', () => {
    const first = getVisibleRelationsGraph(relationsContext({ frames }));
    const second = getVisibleRelationsGraph(relationsContext({ frames }));

    expect(second).not.toBe(first);
    expect(second).toEqual(first);
  });
});
