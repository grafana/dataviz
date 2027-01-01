import { FieldType, toDataFrame } from '@grafana/data';
import { GAUGE_ISSUE_MESSAGES, getGaugeIssue, getGaugeOptionIssue } from './gaugeIssue';

const frame = (type: FieldType, values: unknown[]) => toDataFrame({ fields: [{ name: 'load', type, values }] });

describe('getGaugeIssue', () => {
  it('gives no issue for a number field with a value', () => {
    expect(getGaugeIssue([frame(FieldType.number, [1])])).toBeUndefined();
  });

  it('tells the user to convert a text field that has numbers', () => {
    expect(getGaugeIssue([frame(FieldType.string, ['12.5', '7'])])).toEqual({
      reason: 'number-as-text',
      message: GAUGE_ISSUE_MESSAGES['number-as-text']('load'),
    });
  });

  it.each([
    ['a text field with no numbers', [frame(FieldType.string, ['a', 'b'])]],
    ['a number field with no value', [frame(FieldType.number, [])]],
    ['no frame', []],
  ])('tells the user to add a number field for %s', (_, frames) => {
    expect(getGaugeIssue(frames)).toEqual({
      reason: 'number-field-missing',
      message: GAUGE_ISSUE_MESSAGES['number-field-missing'],
    });
  });
});

describe('getGaugeOptionIssue', () => {
  it('gives no issue for missing segment options', () => {
    expect(getGaugeOptionIssue({})).toBeUndefined();
  });

  it.each([1, 10, 100])('gives no issue for %s segments', (segmentCount) => {
    expect(getGaugeOptionIssue({ segmentCount })).toBeUndefined();
  });

  it.each([0, 101, 2.5, NaN, '10', null])(
    'names the option and the permitted values for %p segments',
    (segmentCount) => {
      expect(getGaugeOptionIssue({ segmentCount })).toEqual({
        reason: 'segment-count-invalid',
        message: GAUGE_ISSUE_MESSAGES['segment-count-invalid'](segmentCount),
      });
    }
  );

  it.each([0, 0.3, 1])('gives no issue for a spacing of %s', (segmentSpacing) => {
    expect(getGaugeOptionIssue({ segmentSpacing })).toBeUndefined();
  });

  it.each([-0.1, 1.5, Infinity, '0.3'])(
    'names the option and the permitted values for a spacing of %p',
    (segmentSpacing) => {
      expect(getGaugeOptionIssue({ segmentSpacing })).toEqual({
        reason: 'segment-spacing-invalid',
        message: GAUGE_ISSUE_MESSAGES['segment-spacing-invalid'](segmentSpacing),
      });
    }
  );

  it('gives the message with the option path and the range', () => {
    expect(GAUGE_ISSUE_MESSAGES['segment-count-invalid'](0)).toBe(
      'Option "segmentCount" is 0. Use a whole number from 1 to 100.'
    );
  });
});
