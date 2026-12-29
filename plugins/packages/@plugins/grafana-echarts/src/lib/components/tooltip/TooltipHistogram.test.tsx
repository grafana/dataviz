import { render } from '@testing-library/react';
import React from 'react';
import { TooltipHistogram } from './TooltipHistogram';

const paths = (counts: number[], active: number) => {
  const { container } = render(<TooltipHistogram counts={counts} active={active} />);
  return Array.from(container.querySelectorAll('path'), (path) => path.getAttribute('d'));
};

describe('TooltipHistogram', () => {
  it('draws a bar for each count, as high as its part of the highest count, and the hovered bar on its own', () => {
    expect(paths([4, 0, 8, 2], 2)).toEqual(['M0 64v-32h65v32zM198 64v-16h65v16z', 'M132 64v-64h65v64z']);
  });

  it('keeps a low count visible next to a high count', () => {
    expect(paths([100000, 1], 1)).toEqual(['M0 64v-64h131v64z', 'M132 64v-1h131v1z']);
  });

  it('draws each bar at least 1 px wide with more buckets than pixels', () => {
    const [, active] = paths(
      Array.from({ length: 528 }, () => 1),
      100
    );
    expect(active).toBe('M50 64v-64h1v64z');
  });

  it('draws no bar for a column with no counts', () => {
    expect(paths([0, 0], 0)).toEqual(['', '']);
  });
});
