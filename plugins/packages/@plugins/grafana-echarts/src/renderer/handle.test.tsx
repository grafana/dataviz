import { type PanelErrorSignal } from 'lib/components/panelErrorContext';
import { act } from '@testing-library/react';
import { useEffect, useLayoutEffect } from 'react';
import { fixtureSpec } from 'test/rendererFixtures';
import { render } from './index';
import { type Prepared } from './prepare';

/** The props that the handle gives to the view, so that a test can give the signals of a chart. */
let view: {
  prepared: Prepared;
  onCommit: (prepared: Prepared) => void;
  onPanelError: PanelErrorSignal;
  onReady: () => void;
};

/** A view that commits its spec, and gives a panel error signal of `null` when it unmounts, as `DataIssueView` does. */
jest.mock('./RendererView', () => ({
  RendererView: (props: typeof view) => {
    view = props;
    useLayoutEffect(() => props.onCommit(props.prepared), [props]);
    useEffect(() => () => props.onPanelError(null), [props]);
    return null;
  },
}));

describe('RenderHandle', () => {
  // contract-rule: renderer.5
  it('does not call onState on destroy after a chart drew and then got a panel error', async () => {
    const onState = jest.fn();
    const el = document.createElement('div');
    let destroy = () => {};
    act(() => {
      const handle = render(el, fixtureSpec('smoke-timeseries'), { onState });
      destroy = () => handle.destroy();
    });
    view.onReady();
    view.onPanelError('Two fields have the name v.');
    await Promise.resolve();
    expect(onState.mock.calls.map(([state]) => state.state)).toEqual(['ready', 'error']);

    act(() => destroy());
    await Promise.resolve();
    expect(onState).toHaveBeenCalledTimes(2);
    expect(el.hasAttribute('data-viz-state')).toBe(false);
  });
});
