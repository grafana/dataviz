// An adapter with no ECharts code, no canvas and no `plugin.json` draws through the lifecycle of the handle
// (grafana/dataviz#267).
import './setup';
import { PanelPlugin } from '@grafana/data';
import { act, waitFor } from '@testing-library/react';
import React, { useEffect } from 'react';
import { fixtureSpec } from 'test/rendererFixtures';
import { type Adapter, type AdapterProps } from './adapter';
import { createRenderer } from './handle';

/** One list item for each field, as a table has one column for each field. */
const FieldList = ({ data, onReady }: AdapterProps) => {
  // No dependency list: each commit is a complete draw.
  useEffect(onReady);
  return (
    <ul>{data.series.flatMap((frame) => frame.fields.map((field) => <li key={`${frame.refId}-${field.name}`} />))}</ul>
  );
};

const spec = fixtureSpec('smoke-stat');
const panel = spec.panel as { type: string };
// `parseSpec` accepts only the panel types of the contract, so the adapter takes the place of a panel type.
const adapters: Record<string, Adapter> = {
  [panel.type]: {
    plugin: new PanelPlugin(null),
    prepare: () => ({ notices: [{ code: 'adapter-notice', message: 'A notice of the adapter.' }] }),
    render: (props) => <FieldList {...props} />,
  },
};

describe('an adapter that is not ECharts', () => {
  it('draws through render, update and destroy', async () => {
    const el = document.createElement('div');
    el.style.width = '600px';
    el.style.height = '300px';
    document.body.appendChild(el);
    const onState = jest.fn();

    const handle = createRenderer(el, spec, { onState }, adapters);
    await waitFor(() => expect(el.getAttribute('data-viz-state')).toBe('ready'));
    expect(el.querySelectorAll('li').length).toBeGreaterThan(0);
    expect(el.querySelector('canvas')).toBeNull();
    expect(onState).toHaveBeenLastCalledWith(
      expect.objectContaining({ notices: [{ code: 'adapter-notice', message: 'A notice of the adapter.' }] })
    );

    act(() => handle.update({ ...spec, panel: { ...panel, title: 'Next title' } }));
    await waitFor(() => expect(el.getAttribute('data-viz-state')).toBe('ready'));
    expect(el.textContent).toContain('Next title');
    expect(el.querySelectorAll('li').length).toBeGreaterThan(0);
    // The adapter has no `report`.
    await expect(handle.toReport()).rejects.toThrow('toReport');

    act(() => handle.destroy());
    expect(el.childElementCount).toBe(0);
    expect(el.hasAttribute('data-viz-state')).toBe(false);
    el.remove();
  });

  // contract-rule: state.6
  it('reports render-error when render of the adapter throws, and draws again after update', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    const el = document.createElement('div');
    el.style.width = '600px';
    el.style.height = '300px';
    document.body.appendChild(el);
    const onState = jest.fn();
    // `render` throws before it gives an element, and not in a component of the element.
    let broken = true;
    const throwing: Record<string, Adapter> = {
      [panel.type]: {
        plugin: new PanelPlugin(null),
        render: (props) => {
          if (broken) {
            throw new Error('raw adapter failure');
          }
          return <FieldList {...props} />;
        },
      },
    };

    const handle = createRenderer(el, spec, { onState }, throwing);
    await waitFor(() =>
      expect(onState).toHaveBeenLastCalledWith(
        expect.objectContaining({ state: 'error', error: expect.objectContaining({ code: 'render-error' }) })
      )
    );
    expect(el.getAttribute('data-viz-error')).toBe('render-error');
    expect(el.querySelector('[role="alert"]')).not.toBeNull();
    expect(el.textContent).not.toContain('raw adapter failure');

    broken = false;
    act(() => handle.update({ ...spec, panel: { ...panel, title: 'Next title' } }));
    await waitFor(() => expect(el.getAttribute('data-viz-state')).toBe('ready'));
    expect(el.querySelectorAll('li').length).toBeGreaterThan(0);
    expect(el.querySelector('[role="alert"]')).toBeNull();

    act(() => handle.destroy());
    el.remove();
    consoleError.mockRestore();
  });
});
