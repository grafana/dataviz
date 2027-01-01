import type SeriesData from 'echarts/types/src/data/SeriesData';
import type SeriesModel from 'echarts/types/src/model/Series';
import { type EChartsType } from 'lib/echarts/echarts';

type LiveSeries = SeriesModel & { getLayerSeries?: () => Array<{ name: string }> };

interface SeriesModelHost {
  getModel(): { getSeries(): LiveSeries[] } | undefined;
}

/** A mark as the `highlight` action takes it. https://echarts.apache.org/en/api.html#action.highlight */
interface MarkTarget {
  seriesIndex?: number;
  dataIndex?: number;
  dataType?: string;
}

/** A mark by its series and its data item, and not by their indices: new data can move both. */
export interface MarkId {
  seriesId: string;
  dataId: string;
  dataType?: string;
}

/** The series of the live chart. The ids are only in the model of ECharts, which has no public API. */
export function getSeries(chart: EChartsType): LiveSeries[] {
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- the model of ECharts has no public type
  return (chart as unknown as SeriesModelHost).getModel()?.getSeries() ?? [];
}

export function getSampledData(series?: LiveSeries): SeriesData | undefined {
  if (series?.subType !== 'line') {
    return undefined;
  }
  const data = series.getData();
  return data.count() < series.getRawData().count() ? data : undefined;
}

function findSampledRow(series: LiveSeries, id: string, row: number): number {
  const data = getSampledData(series);
  const raw = series.getRawData();
  if (data == null || raw.getId(raw.indexOfRawIndex(row)) !== id) {
    return -1;
  }
  const rows = Array.from({ length: data.count() }, (_, index) => data.getRawIndex(index));
  return rows.reduce((nearest, drawn) => (Math.abs(drawn - row) < Math.abs(nearest - row) ? drawn : nearest), -1);
}

/**
 * The marks of a series. `dataIndex` of an action is the index in the data before a filter, but for a theme river it
 * is the index of the layer.
 * https://github.com/apache/echarts/blob/master/src/chart/themeRiver/ThemeRiverView.ts
 */
function getMarks(series: LiveSeries, dataType: string | undefined) {
  const layers = series.getLayerSeries?.();
  if (layers) {
    return {
      idOf: (dataIndex: number) => layers[dataIndex]?.name,
      find: (id: string) => layers.findIndex(({ name }) => name === id),
    };
  }
  const data = series.getData(dataType === 'node' || dataType === 'edge' ? dataType : undefined);
  return {
    idOf: (dataIndex: number) => {
      const index = data?.indexOfRawIndex(dataIndex) ?? -1;
      return index < 0 ? undefined : data.getId(index);
    },
    find: (id: string) => {
      for (let index = 0; index < (data?.count() ?? 0); index++) {
        if (data.getId(index) === id) {
          return data.getRawIndex(index);
        }
      }
      return -1;
    },
  };
}

export function highlightMark(chart: EChartsType, { seriesIndex, dataIndex, dataType }: MarkTarget): void {
  chart.dispatchAction({ type: 'highlight', seriesIndex, dataIndex, dataType });
  const data = getSeries(chart)
    .find((series) => series.seriesIndex === seriesIndex)
    ?.getData();
  const marker = data?.getItemGraphicEl(data.indexOfRawIndex(dataIndex ?? -1));
  if (marker && '__temp' in marker) {
    marker.silent = true;
  }
}

export function readMarkId(chart: EChartsType, { seriesIndex, dataIndex, dataType }: MarkTarget): MarkId | undefined {
  const series = getSeries(chart).find((model) => model.seriesIndex === seriesIndex);
  const dataId = series == null || dataIndex == null ? undefined : getMarks(series, dataType).idOf(dataIndex);
  return series == null || dataId == null ? undefined : { seriesId: series.id, dataId, dataType };
}

/** Find the mark in the live chart. `lastIndex` is the index that it had before, which most often is still correct. */
export function findMark(chart: EChartsType, { seriesId, dataId, dataType }: MarkId, lastIndex: number) {
  const series = getSeries(chart).find(({ id }) => id === seriesId);
  if (series == null) {
    return undefined;
  }
  const marks = getMarks(series, dataType);
  const found = marks.idOf(lastIndex) === dataId ? lastIndex : marks.find(dataId);
  const dataIndex = found < 0 ? findSampledRow(series, dataId, lastIndex) : found;
  return dataIndex < 0 ? undefined : { seriesIndex: series.seriesIndex, dataIndex };
}
