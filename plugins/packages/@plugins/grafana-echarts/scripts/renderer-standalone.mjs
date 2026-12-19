import { dataFrameToJSON, fieldColorModeRegistry, getColorByStringHash } from '@grafana/data';
import { cacheStore } from 'react-inlinesvg';
import icons from '../dist-renderer/icons.json';

import { render as draw } from '../dist-renderer/renderer.js';
import { createColorResolver } from '../dist-renderer-npm/colors.mjs';
import { withEnvelope } from '../dist-renderer-npm/envelope.mjs';

export { version, optionalControls } from '../dist-renderer/renderer.js';
const resolveColor = createColorResolver(fieldColorModeRegistry, getColorByStringHash);
export const render = withEnvelope(draw, dataFrameToJSON, resolveColor);

// https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/Icon/utils.ts
for (const [key, content] of Object.entries(icons)) {
  cacheStore.set(`${window.__grafana_build_path__ || 'public/build/'}img/icons/${key}.svg`, {
    content,
    status: 'loaded',
  });
}

export { fromGrafanaFieldConfig } from '../dist-renderer-npm/presentation.mjs';
