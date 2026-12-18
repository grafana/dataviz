import { type ChartFamily } from './autoSeriesType';

/**
 * True for a family that draws each update of a query that streams. The other families draw nothing until the
 * query is done, so a chart with a layout (relations) does not make its layout again for each part of the
 * response.
 *
 * The stat and gauge families draw each update, as core Stat and core Gauge: a live data source streams with no
 * end, and the panel shows the last value. Their cells have fixed positions, so an update changes only the
 * texts, the sparklines and the bars.
 * https://grafana.com/docs/grafana/latest/setup-grafana/set-up-grafana-live/
 */
export const drawsWhileStreaming = (family: ChartFamily): boolean => family === 'stat' || family === 'gauge';
