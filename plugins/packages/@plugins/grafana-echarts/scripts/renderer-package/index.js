import { dataFrameToJSON, fieldColorModeRegistry, getColorByStringHash } from '@grafana/data';
import { createColorResolver } from './colors.mjs';
import { withEnvelope } from './envelope.mjs';
import { render as draw } from './renderer.js';

export { version, optionalControls } from './renderer.js';
const resolveColor = createColorResolver(fieldColorModeRegistry, getColorByStringHash);
export const render = withEnvelope(draw, dataFrameToJSON, resolveColor);

export { fromGrafanaFieldConfig } from './presentation.mjs';
