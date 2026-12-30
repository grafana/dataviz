import { type StandardEditorsRegistryItem } from '@grafana/data';
import { fireEvent, render, screen } from '@testing-library/react';
import { AnnotationClusteringSwitchEditor } from 'lib/grafana/editor/cartesian/AnnotationClusteringSwitchEditor';
import React from 'react';

const renderSwitch = (value: number | undefined) => {
  const onChange = jest.fn();
  render(
    <AnnotationClusteringSwitchEditor
      id="clustering"
      value={value}
      onChange={onChange}
      item={{} as StandardEditorsRegistryItem}
      context={{ data: [] }}
    />
  );
  return { onChange, input: screen.getByRole('switch') };
};

describe('AnnotationClusteringSwitchEditor', () => {
  it.each([undefined, -1, 0])('is off for %s, and writes the core value 24 for on', (value) => {
    const { onChange, input } = renderSwitch(value);
    expect(input).not.toBeChecked();
    fireEvent.click(input);
    expect(onChange).toHaveBeenCalledWith(24);
  });

  it('is on for a value more than 0, and writes the core value -1 for off', () => {
    const { onChange, input } = renderSwitch(24);
    expect(input).toBeChecked();
    fireEvent.click(input);
    expect(onChange).toHaveBeenCalledWith(-1);
  });
});
