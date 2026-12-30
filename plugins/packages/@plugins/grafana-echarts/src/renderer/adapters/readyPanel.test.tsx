import { render, screen } from '@testing-library/react';
import React from 'react';
import { ChartErrorBoundary } from 'lib/components/ChartErrorBoundary';
import { type AdapterProps } from '../adapter';
import { readyPanel } from './readyPanel';

const props = { width: 100 } as AdapterProps;
const Panel = () => <p>panel</p>;

it('shows Loading until the module is there, and loads it one time', async () => {
  const load = jest.fn().mockResolvedValue(Panel);
  const ReadyPanel = readyPanel(load, ({ width }) => <p>loading {width}</p>);
  const first = render(<ReadyPanel {...props} />);
  expect(screen.getByText('loading 100')).toBeInTheDocument();
  expect(await screen.findByText('panel')).toBeInTheDocument();
  first.unmount();

  render(<ReadyPanel {...props} />);
  expect(screen.getByText('panel')).toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(1);
});

it('gives a failed load to the error boundary, and loads again at the next draw', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const load = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(Panel);
  const ReadyPanel = readyPanel(load);
  const draw = (key: string) => (
    <ChartErrorBoundary resetKeys={[key]} onError={() => {}} fallback={() => <p>failed</p>}>
      <ReadyPanel {...props} />
    </ChartErrorBoundary>
  );
  const { rerender } = render(draw('first'));
  expect(await screen.findByText('failed')).toBeInTheDocument();

  rerender(draw('second'));
  expect(await screen.findByText('panel')).toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(2);
  jest.restoreAllMocks();
});
