import { type LinkModel } from '@grafana/data';
import { fireEvent, render, screen } from '@testing-library/react';
import { type ChartCell } from 'lib/echarts/charts/types';
import React from 'react';
import { ChartCells } from './ChartCells';

const link = (title: string): LinkModel => ({ title, href: `/${title}`, target: '_self', origin: {} });

describe('ChartCells', () => {
  it('makes the links of each cell one time, and not again when the menu opens and closes', () => {
    const getLinks = jest.fn(() => [link('one'), link('two')]);
    const cells: ChartCell[] = [{ x: 0, y: 0, width: 100, height: 50, text: 'cpu: 72%', getLinks }];
    render(<ChartCells cells={cells} />);
    fireEvent.click(screen.getByRole('button', { name: 'cpu: 72%' }));
    expect(screen.getByText('Data links')).toBeDefined();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(getLinks).toHaveBeenCalledTimes(1);
  });
});
