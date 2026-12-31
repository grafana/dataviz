import { createRoot } from 'react-dom/client';
import { cacheStore } from 'react-inlinesvg';

import icons from '@grafana/viz-renderer/artifacts/icons.json';

import { Playground } from './components/Playground.tsx';
import { cases } from './examples/catalog.ts';
import { readView } from './utils/links.ts';

declare const CONTROL_ICONS: Record<string, string>;

// The editor and standalone renderer have separate Grafana UI icon caches.
for (const [key, content] of Object.entries({ ...icons, ...CONTROL_ICONS })) {
  cacheStore.set(`public/build/img/icons/${key}.svg`, { content, status: 'loaded' });
}

// Load before the first canvas measurement.
await Promise.allSettled([400, 500, 600].map((weight) => document.fonts.load(`${weight} 14px Inter`)));
const root = createRoot(document.getElementById('root')!);
let navigation = 0;
async function openView() {
  const id = ++navigation;
  try {
    const initial = await readView(new URL(location.href));
    await cases[initial.idx].load?.();
    if (id !== navigation) {
      return;
    }
    root.render(<Playground key={id} initial={initial} />);
  } catch {
    if (id !== navigation) {
      return;
    }
    root.render(
      <p role="alert">
        Could not open this playground link. <a href={location.pathname}>Open the default scenario</a>
      </p>
    );
  }
}
await openView();
window.addEventListener('hashchange', openView);
window.addEventListener('pagehide', (e) => {
  if (!e.persisted) {
    root.unmount();
  }
});
