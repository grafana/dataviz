// `app.mjs` and `table.mjs` import this file first, as the App defines the property of `renderer.112`. In the sandbox,
// a read of `window.localStorage` throws a `SecurityError`, and `@grafana/ui` reads it when the module of TableNG loads
// (`createLogger` in `components/uPlot/utils`). This gives the window a storage that keeps nothing. The harness option
// `storageShim: false` skips it, to show the failure.
// https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage#exceptions
if (JSON.parse(document.getElementById('harness-options').textContent).storageShim !== false) {
  try {
    void window.localStorage;
  } catch {
    const value = { length: 0, getItem: () => null, setItem() {}, removeItem() {}, clear() {}, key: () => null };
    Object.defineProperty(window, 'localStorage', { value });
  }
}
