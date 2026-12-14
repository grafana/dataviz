// `app.mjs` and `table.mjs` import this file first. In the sandbox, a read of `window.localStorage` throws a `SecurityError`, and
// `@grafana/ui` reads it when the module of TableNG loads (`createLogger` in `components/uPlot/utils`). This is the step
// of the App in rule `renderer.112` of the viz contract 1.35.0: if the read throws, the window gets a storage in memory
// that keeps nothing. The harness option `storageShim: false` skips it, to show the failure.
// https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage#exceptions
if (JSON.parse(document.getElementById('harness-options').textContent).storageShim !== false) {
  try {
    void window.localStorage;
  } catch {
    const value = { length: 0, getItem: () => null, setItem() {}, removeItem() {}, clear() {}, key: () => null };
    Object.defineProperty(window, 'localStorage', { value });
  }
}
