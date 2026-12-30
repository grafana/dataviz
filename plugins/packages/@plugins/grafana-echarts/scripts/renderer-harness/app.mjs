// The test App of the Renderer sandbox test (`tests-renderer/`). Not shipped.
// It stands in for the App of mcp-grafana: `webpack.renderer-harness.config.ts` bundles it with the contract peers and
// the built Renderer (`dist-renderer/renderer.js`), as `delivery.1` says the App build adds the Renderer to `app.html`.
// The page gives the viz spec in `<script type="application/json" id="viz-spec">`, the harness options in
// `<script type="application/json" id="harness-options">`, and reads the messages.
// `delivery.8`, `renderer.112`: first define the `localStorage` property, as the App does.
import './storageShim.mjs';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { getThemeById } from '@grafana/data';
import { GlobalStyles, ThemeContext } from '@grafana/ui';
import { cacheStore } from 'react-inlinesvg';
import icons from '../../dist-renderer/icons.json';
import { optionalControls, render, specVersions, version } from '../../dist-renderer/renderer.js';

// `renderer.15`: before `render`, fill the icon cache of the `@grafana/ui` of the App from `icons.json`.
// `renderer.16`: the key is the URL that `Icon` requests. With no `window.__grafana_public_path__`, `Icon` requests
// `public/build/img/icons/<dir>/<name>.svg`.
// https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/Icon/utils.ts
for (const [key, content] of Object.entries(icons)) {
  cacheStore.set(`public/build/img/icons/${key}.svg`, { content, status: 'loaded' });
}

const post = (message) => parent.postMessage(message, '*');
// The test compares the exports of the built bundle with its manifest (`delivery.2`).
post({ type: 'module', version, specVersions, optionalControls });
const spec = JSON.parse(document.getElementById('viz-spec').textContent);
const options = JSON.parse(document.getElementById('harness-options').textContent);
// The App owns document styles, including content rendered through portals.
const stylesHost = document.createElement('div');
document.body.appendChild(stylesHost);
const stylesRoot = createRoot(stylesHost);
function applyGlobalStyles(spec) {
  if (options.globalStyles === false) {
    return;
  }
  const base = getThemeById(`visual_refresh_${spec?.theme === 'light' ? 'light' : 'dark'}`);
  const theme = { ...base, flags: { ...base.flags, visualDesignRefresh: true } };
  flushSync(() =>
    stylesRoot.render(createElement(ThemeContext.Provider, { value: theme }, createElement(GlobalStyles)))
  );
}
applyGlobalStyles(spec);

// After the first state, `idle` comes when the iframe has no work left in its queue: the effects of the first draw
// have run, and so have their requests and CSP reports.
// https://developer.mozilla.org/en-US/docs/Web/API/Window/requestIdleCallback
let drawn = false;
// An element of the App with one control, as `toolbarStart` (`renderer.81`) or `toolbarEnd` (`renderer.113`).
const appElement = (label, width) => {
  const element = document.createElement('div');
  element.dataset.testid = `app-${label}`;
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  if (width) {
    button.style.width = `${width}px`;
  }
  element.appendChild(button);
  return element;
};
const handle = render(document.getElementById('root'), spec, {
  onState: (state) => {
    post({ type: 'state', state });
    if (!drawn) {
      drawn = true;
      requestIdleCallback(() => post({ type: 'idle' }));
    }
  },
  ...(options.onRefresh === false ? {} : { onRefresh: (request) => post({ type: 'refresh', request }) }),
  ...(options.onMessage && { onMessage: (request) => post({ type: 'message', request }) }),
  ...(options.onAnnotate && { onAnnotate: (request) => post({ type: 'annotate', request }) }),
  ...(options.toolbarStart && { toolbarStart: appElement('Chart: Time series') }),
  // `toolbarEnd`: the width in px of its button.
  ...(options.toolbarEnd && { toolbarEnd: appElement('Save', options.toolbarEnd) }),
});
// The test sends `setRefreshed` or `update` to answer a refresh, `setAnnotated` to answer an annotation save, and
// `{ type: 'ping', id }` to wait until the work of an interaction is done (`pong` comes in the same way as `idle`).
addEventListener('message', (event) => {
  if (event.data?.type === 'setAnnotated') {
    handle.setAnnotated(event.data.id, event.data.ok, event.data.error);
  }
  if (event.data && event.data.type === 'setRefreshed') {
    handle.setRefreshed(event.data.id, event.data.ok, event.data.error);
  }
  if (event.data?.type === 'update') {
    applyGlobalStyles(event.data.spec);
    handle.update(event.data.spec);
  }
  // `toReport`: the chart report, or the error of the promise (`renderer.102`, `renderer.110`).
  if (event.data?.type === 'toReport') {
    const { id } = event.data;
    handle.toReport().then(
      (report) => post({ type: 'report', id, report }),
      (error) => post({ type: 'report', id, error: String(error) })
    );
    if (event.data.then === 'update') {
      handle.update(spec);
    }
    if (event.data.then === 'destroy') {
      handle.destroy();
    }
  }
  // `toImage`, and then `update` or `destroy` in the same task if the test asks for it (`renderer.94`).
  if (event.data?.type === 'toImage') {
    const { id, then } = event.data;
    handle.toImage().then(
      (image) => post({ type: 'image', id, image }),
      (error) => post({ type: 'image', id, error: String(error) })
    );
    if (then === 'update') {
      handle.update(spec);
    }
    // `update` in a later task, before the promise settles: when `toImage` waits for its image to decode.
    if (then === 'update-late') {
      const decode = Image.prototype.decode;
      Image.prototype.decode = function () {
        Image.prototype.decode = decode;
        handle.update(spec);
        return decode.call(this);
      };
    }
    if (then === 'destroy') {
      handle.destroy();
    }
  }
  if (event.data?.type === 'ping') {
    // The timeout: after some clicks, Chromium gives the iframe no idle period until the next input.
    requestIdleCallback(() => post({ type: 'pong', id: event.data.id }), { timeout: 1000 });
  }
});

// Let the document capture test mount additional charts with the same module.
window.renderChart = render;
