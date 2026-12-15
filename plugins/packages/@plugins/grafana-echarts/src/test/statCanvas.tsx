import {
  type DataFrame,
  type FieldConfigSource,
  FieldColorModeId,
  FieldConfigProperty,
  FieldType,
  MappingType,
  type PanelProps,
  ThresholdsMode,
  toDataFrame,
} from '@grafana/data';
import { render } from '@testing-library/react';
import { STAT_FIELD_OPTIONS } from 'lib/grafana/editor/stat/standardOptions';
import { SERIES_ZLEVEL } from 'test/canvas';
import { getComponent, getSeriesCanvasEvents } from 'test/panel';
import { type PanelOptions } from 'types';

/**
 * Render harness and fixtures shared by the stat family's canvas and integration suites.
 *
 * The series is on `SERIES_ZLEVEL`, so the suites read only the draw calls of the series layer. The panel has
 * no axis, so the default layer has nothing. `getSeriesCanvasEvents` records one forced repaint.
 */
export const statCanvasOptions = (extra: Partial<PanelOptions> = {}): Partial<PanelOptions> => ({
  zLevel: { series: SERIES_ZLEVEL },
  animation: { enabled: false },
  ...extra,
});

export const renderStat = async (
  frames: DataFrame[],
  options: Partial<PanelOptions> = {},
  fieldConfig?: FieldConfigSource,
  panelProps?: Partial<PanelProps<PanelOptions>>
) => {
  const { container } = render(
    getComponent(frames, 'stat', statCanvasOptions(options), undefined, panelProps, 'stat', fieldConfig)
  );
  return getSeriesCanvasEvents(container);
};

const TIMES = [1783137094497, 1783140694497, 1783144294497, 1783147894497];

/** One series over time: the base case. The panel shows the last value, 72, and a sparkline. */
export const cpuFrame = toDataFrame({
  fields: [
    { name: 'time', type: FieldType.time, values: TIMES },
    { name: 'cpu', type: FieldType.number, values: [35, 52, 48, 72], config: { unit: 'percent' } },
  ],
});

/**
 * The base case with a value mapping for the last value, 72. The mapping is in the field config of the fixture,
 * because the test field config registry (`test/fieldConfig.ts`) does not apply `defaults.mappings`.
 */
export const mappedFrame = toDataFrame({
  fields: [
    { name: 'time', type: FieldType.time, values: TIMES },
    {
      name: 'cpu',
      type: FieldType.number,
      values: [35, 52, 48, 72],
      config: {
        mappings: [{ type: MappingType.ValueToText, options: { '72': { text: 'Critical', color: 'red', index: 0 } } }],
      },
    },
  ],
});

/**
 * The base case in the threshold color mode, with a threshold of 60. The last value, 72, is above it. The
 * thresholds are in the field config of the fixture, for the same reason as the mapping of `mappedFrame`.
 */
export const thresholdsFrame = toDataFrame({
  fields: [
    { name: 'time', type: FieldType.time, values: TIMES },
    {
      name: 'cpu',
      type: FieldType.number,
      values: [35, 52, 48, 72],
      config: {
        unit: 'percent',
        color: { mode: FieldColorModeId.Thresholds },
        thresholds: {
          mode: ThresholdsMode.Absolute,
          steps: [
            { value: -Infinity, color: 'green' },
            { value: 60, color: 'red' },
          ],
        },
      },
    },
  ],
});

/**
 * The base case as a new panel gives it: thresholds, and no color scheme in the field config. Grafana then
 * applies the Color default that the panel registers. The harness applies `palette-classic` to a field with no
 * color (`test/fieldConfig.ts`), so this fixture takes the color from the registered default of the stat panel.
 */
export const defaultColorFrame = toDataFrame({
  fields: [
    { name: 'time', type: FieldType.time, values: TIMES },
    {
      name: 'cpu',
      type: FieldType.number,
      values: [35, 52, 48, 72],
      config: {
        unit: 'percent',
        color: STAT_FIELD_OPTIONS[FieldConfigProperty.Color].defaultValue,
        thresholds: {
          mode: ThresholdsMode.Absolute,
          steps: [
            { value: -Infinity, color: 'green' },
            { value: 60, color: 'orange' },
          ],
        },
      },
    },
  ],
});

/**
 * The base case with `count` data links on the value, with the titles "Link 1", "Link 2", and so on. The links
 * are in the field config of the fixture, for the same reason as the mapping of `mappedFrame`.
 */
export const linkedFrame = (count: number) =>
  toDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: TIMES },
      {
        name: 'cpu',
        type: FieldType.number,
        values: [35, 52, 48, 72],
        config: {
          unit: 'percent',
          links: Array.from({ length: count }, (_, index) => ({
            title: `Link ${index + 1}`,
            url: `http://example.com/${index + 1}`,
          })),
        },
      },
    ],
  });

/** A table with a text field and a number field, and no time field. */
export const tableFrame = toDataFrame({
  fields: [
    { name: 'host', type: FieldType.string, values: ['web-1', 'web-2', 'db-1'] },
    { name: 'requests', type: FieldType.number, values: [120, 85, 42] },
  ],
});

/** `count` series over time, each in one field of one wide frame. */
export const seriesFrame = (count: number) =>
  toDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: TIMES },
      ...Array.from({ length: count }, (_, index) => ({
        name: `server-${index + 1}`,
        type: FieldType.number,
        values: TIMES.map((_, row) => 10 + index * 7 + row * (index % 2 === 0 ? 4 : -2)),
      })),
    ],
  });

/** A series with one row. A sparkline needs two points, so the cell has none. */
export const singlePointFrame = toDataFrame({
  fields: [
    { name: 'time', type: FieldType.time, values: [TIMES[0]] },
    { name: 'cpu', type: FieldType.number, values: [35] },
  ],
});

/** A series with a null in the middle. The sparkline has a gap there. */
export const gapFrame = toDataFrame({
  fields: [
    { name: 'time', type: FieldType.time, values: [...TIMES, TIMES[3] + 3600000, TIMES[3] + 7200000] },
    { name: 'cpu', type: FieldType.number, values: [35, 52, null, null, 48, 72] },
  ],
});

/**
 * A series with an interval of 20 minutes and no row from minute 40 to minute 140. The sparkline has a gap
 * there. All rows are in the time range of the harness panel.
 */
export const missingIntervalFrame = toDataFrame({
  fields: [
    {
      name: 'time',
      type: FieldType.time,
      values: [0, 20, 40, 140, 160, 180].map((minute) => TIMES[0] + minute * 60000),
      config: { interval: 20 * 60000 },
    },
    { name: 'cpu', type: FieldType.number, values: [35, 52, 48, 72, 40, 60] },
  ],
});

/** The rows of `cpuFrame`, not in time order. The sparkline is that of `cpuFrame`. */
export const unsortedFrame = toDataFrame({
  fields: [
    { name: 'time', type: FieldType.time, values: [TIMES[2], TIMES[0], TIMES[3], TIMES[1]] },
    { name: 'cpu', type: FieldType.number, values: [48, 35, 72, 52], config: { unit: 'percent' } },
  ],
});

/** The texts that the series layer draws, in paint order. */
export const drawnTexts = (events: Array<{ type: string; props?: Record<string, unknown> }>) =>
  events.filter((event) => event.type === 'fillText').map((event) => String(event.props?.text));
