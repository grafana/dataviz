import { type DataFrame, FieldType } from '@grafana/data';
import { Pagination } from '@grafana/ui';
import { TIMELINE_VALUE_FIELD_TYPES } from 'lib/grafana/timeline/prepareTimeline';
import React, { useMemo, useState } from 'react';
import { useMeasure } from 'react-use';

/**
 * One frame for each field that the timeline can draw, with the time fields of its frame. Core's
 * `makeFramePerSeries`, which core applies after its data prep drops the other fields. Thus no page is empty.
 */
function makeFramePerSeries(frames: DataFrame[]): DataFrame[] {
  return frames.flatMap((frame) => {
    const timeFields = frame.fields.filter((field) => field.type === FieldType.time);
    return timeFields.length === 0
      ? []
      : frame.fields
          .filter((field) => TIMELINE_VALUE_FIELD_TYPES.includes(field.type))
          .map((field) => ({ ...frame, fields: [...timeFields, field] }));
  });
}

/**
 * Pages of the timeline lanes ("Page size"), as core's `usePagination`: the frames of the
 * selected page, the page buttons, and the height that the buttons take from the chart.
 * With no `perPage`, the frames go through with no change and there are no buttons.
 * https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/state-timeline/hooks.tsx
 * https://developers.grafana.com/ui/latest/index.html?path=/docs/navigation-pagination--docs
 */
export function usePagination(frames: DataFrame[], perPage?: number) {
  const [page, setPage] = useState(1);
  const [ref, { height, width }] = useMeasure<HTMLDivElement>();
  // Saved JSON can hold a value that the editor does not permit.
  const size = perPage != null && perPage >= 1 ? Math.floor(perPage) : undefined;

  const lanes = useMemo(() => (size == null ? frames : makeFramePerSeries(frames)), [frames, size]);
  const pages = size == null ? 1 : Math.ceil(lanes.length / size);
  // The data or `perPage` can change and leave `page` after the last page.
  const current = Math.max(1, Math.min(page, pages));
  const paged = useMemo(
    () => (size == null ? lanes : lanes.slice((current - 1) * size, current * size)),
    [lanes, size, current]
  );

  // With no lane (no time field, or no field that the timeline can draw), the frames go through with no
  // change, so the data prep gives the same data issue as with no page size.
  if (size == null || lanes.length === 0) {
    return { frames, element: undefined, height: 0 };
  }

  const element = (
    <div ref={ref} style={{ display: 'flex', justifyContent: 'center', width: '100%', paddingTop: 8 }}>
      <Pagination
        currentPage={current}
        numberOfPages={pages}
        hideWhenSinglePage
        showSmallVersion={width < 550}
        onNavigate={setPage}
      />
    </div>
  );
  return { frames: paged, element, height };
}
