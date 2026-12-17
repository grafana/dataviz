import { FieldType, toDataFrame } from '@grafana/data';
import { buildAnnotationTooltipModel } from 'lib/echarts/tooltip/annotation';

describe('buildAnnotationTooltipModel', () => {
  it('shows the time of a point in the full date format, with the title, text and tags', () => {
    const model = buildAnnotationTooltipModel(
      { time: 1783139000000, color: 'red', title: 'Deploy', text: 'v1.2', tags: ['release'] },
      'utc'
    );
    expect(model).toEqual({
      header: { label: '', value: '2026-07-04 04:23:20' },
      rows: [],
      annotation: { title: 'Deploy', text: 'v1.2', tags: ['release'] },
    });
  });

  it('shows the time range of a region, and no tags when the event has none', () => {
    const model = buildAnnotationTooltipModel({ time: 1783139000000, timeEnd: 1783142600000, color: 'red' }, 'utc');
    expect(model.header.value).toBe('2026-07-04 04:23:20 - 2026-07-04 05:23:20');
    expect(model.annotation).toEqual({ tags: [] });
  });

  it('gives the id, the dashboard and the times of a saved annotation, for edit and delete', () => {
    const model = buildAnnotationTooltipModel({ time: 100, color: 'red', id: '7', dashboardUID: 'dash' }, 'utc');
    expect(model.annotation?.saved).toEqual({ id: '7', dashboardUID: 'dash', from: 100, to: 100 });
  });

  it('gives a source for each field with data links, at the row of the event', () => {
    const field = toDataFrame({ fields: [{ name: 'title', type: FieldType.string, values: ['a', 'b'] }] }).fields[0];
    const model = buildAnnotationTooltipModel(
      { time: 0, color: 'red', links: { fields: [field], rowIndex: 1 } },
      'utc'
    );
    expect(model.annotation?.sources).toEqual([{ field, rowIndex: 1 }]);
  });
});

describe('buildAnnotationTooltipModel for a cluster', () => {
  it('has the time range in the header, and each annotation with its time and its own edit and delete data', () => {
    const model = buildAnnotationTooltipModel(
      {
        time: 1783139000000,
        timeEnd: 1783142600000,
        color: 'red',
        cluster: [
          { time: 1783139000000, color: 'red', title: 'Deploy', tags: ['release'], id: '7', dashboardUID: 'dash' },
          { time: 1783142600000, color: 'blue', text: 'v1.3' },
        ],
      },
      'utc'
    );
    expect(model).toEqual({
      header: { label: '', value: '2026-07-04 04:23:20 - 2026-07-04 05:23:20' },
      rows: [],
      annotation: {
        tags: [],
        cluster: [
          {
            time: '2026-07-04 04:23:20',
            title: 'Deploy',
            text: undefined,
            tags: ['release'],
            // The annotation that Grafana saved keeps its id, for its own "Edit" and "Delete" buttons.
            saved: { id: '7', dashboardUID: 'dash', from: 1783139000000, to: 1783139000000 },
          },
          { time: '2026-07-04 05:23:20', title: undefined, text: 'v1.3', tags: [] },
        ],
      },
    });
  });
});
