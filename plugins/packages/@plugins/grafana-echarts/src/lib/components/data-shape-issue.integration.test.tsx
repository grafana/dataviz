import { FieldType, LoadingState, toDataFrame } from '@grafana/data';
import { screen } from '@testing-library/react';
import { type SeriesType } from 'editor/types';
import { type ChartFamily } from 'lib/echarts/charts/autoSeriesType';
import React from 'react';
import { getChart } from 'test/canvas';
import { getComponent, renderWithGrafana } from 'test/panel';
import { HIERARCHY_ISSUE_MESSAGES } from 'lib/echarts/charts/hierarchyIssue';
import { STREAM_ISSUE_MESSAGES } from 'lib/echarts/charts/streamIssue';
import { BOXPLOT_ISSUE_MESSAGES } from 'lib/echarts/converters/multiValueCartesian';

// Each chart kind shows the Grafana error view, and no chart, for a frame that it cannot draw (#189).

const mockPanelDataErrorView = jest.fn((props: { message?: string }) => (
  <div data-testid="panel-data-error-view">{props.message}</div>
));

jest.mock('@grafana/runtime', () => ({
  ...jest.requireActual('@grafana/runtime'),
  PanelDataErrorView: (props: { message?: string }) => mockPanelDataErrorView(props),
}));

const stringOnly = toDataFrame({
  fields: [{ name: 'label', type: FieldType.string, values: ['a', 'b'] }],
});

const numberOnly = toDataFrame({
  fields: [
    { name: 'a', type: FieldType.number, values: [1, 2] },
    { name: 'b', type: FieldType.number, values: [3, 4] },
  ],
});

// A profile with 1,001 levels (#1152).
const deepProfile = toDataFrame({
  fields: [
    { name: 'level', type: FieldType.number, values: [...Array(1001).keys()] },
    { name: 'value', type: FieldType.number, values: Array(1001).fill(1) },
    { name: 'label', type: FieldType.string, values: Array(1001).fill('main') },
  ],
});

// Part-to-whole starts with the core pie chart text and adds the fix steps (#924).
const pieMessage = { message: expect.stringContaining('Cannot visualize data.') };

const cases: Array<[ChartFamily, SeriesType, typeof stringOnly, Record<string, unknown>]> = [
  ['cartesian', 'line', stringOnly, { message: 'Data is missing a number field' }],
  ['cartesian', 'bar', stringOnly, { message: 'Data is missing a number field' }],
  ['cartesian', 'scatter', stringOnly, { message: 'Data is missing a number field' }],
  ['heatmap', 'heatmap', stringOnly, { message: 'Data is missing a number field' }],
  ['part-to-whole', 'pie', stringOnly, pieMessage],
  ['part-to-whole', 'funnel', stringOnly, pieMessage],
  ['multivariate', 'radar', stringOnly, { message: 'Data is missing a number field' }],
  ['multivariate', 'parallel', stringOnly, { message: 'Data is missing a number field' }],
  ['hierarchy', 'treemap', stringOnly, { message: 'Data is missing a number field' }],
  ['hierarchy', 'sunburst', stringOnly, { message: 'Data is missing a number field' }],
  ['hierarchy', 'flamegraph', stringOnly, { message: 'Data is missing a number field' }],
  ['hierarchy', 'sunburst', deepProfile, { message: HIERARCHY_ISSUE_MESSAGES['sunburst-too-deep'](1001) }],
  ['stream', 'themeRiver', numberOnly, { message: STREAM_ISSUE_MESSAGES['time-field-missing'] }],
  ['cartesian', 'boxplot', stringOnly, { message: BOXPLOT_ISSUE_MESSAGES['boxplot-fields-missing']('min') }],
];

describe('data shape issue view', () => {
  beforeEach(() => mockPanelDataErrorView.mockClear());

  it.each(cases)('%s %s shows the error view and no chart', (family, seriesType, frame, needs) => {
    const { container } = renderWithGrafana(getComponent([frame], seriesType, {}, {}, {}, family));

    expect(screen.getByTestId('panel-data-error-view')).toBeInTheDocument();
    expect(mockPanelDataErrorView).toHaveBeenCalledWith(expect.objectContaining(needs));
    expect(container.querySelector('canvas')).toBeNull();
  });

  // The panel can have data in these states, and it shows the chart in place of the error view.
  it.each([LoadingState.Loading, LoadingState.Error])('draws no part of a sunburst that is too deep: %s', (state) => {
    const element = (state: LoadingState) => getComponent([deepProfile], 'sunburst', {}, { state }, {}, 'hierarchy');
    const { container, rerender } = renderWithGrafana(element(LoadingState.Done));
    expect(screen.getByTestId('panel-data-error-view')).toBeInTheDocument();

    rerender(element(state));

    expect(screen.queryByTestId('panel-data-error-view')).not.toBeInTheDocument();
    expect(getChart(container).chart?.getOption()).toMatchObject({ series: [] });
  });
});
