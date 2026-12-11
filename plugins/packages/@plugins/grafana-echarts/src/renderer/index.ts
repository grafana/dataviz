// The Renderer of the viz contract: an ES module that draws a viz spec into an element (`renderer.1`).
// The contract is the `@grafana/viz-contract` package. The API shape is its `renderer-api.d.ts`.
import { type OptionalControl, type RenderHandle, type RenderOptions } from '@grafana/viz-contract/renderer-api';
import { ADAPTERS, TABLE_VIEW } from './adapters';
import { createRenderer } from './handle';
import { SUPPORTED_SPEC_VERSIONS } from './parseSpec';
import { LOG_PREFIX } from './log';

declare const __RENDERER_VERSION__: string;

/**
 * The semver of the Renderer: the package version, set at build time by webpack DefinePlugin from
 * `src/renderer/version.txt`.
 */
export const version: string = __RENDERER_VERSION__;

/** The viz spec versions that the Renderer supports (`delivery.2`, `delivery.3`). */
export const specVersions: readonly number[] = SUPPORTED_SPEC_VERSIONS;

/** The renderer omits all optional time controls (`renderer.71`). */
export const optionalControls: readonly OptionalControl[] = [];

/**
 * Draws `spec` into `el` and returns at once (`renderer.2`). A spec that is not correct gives the error state, and
 * `render` does not throw for it. It throws only if `el` is not an `HTMLElement` (`renderer.3`).
 */
export function render(el: HTMLElement, spec: unknown, options?: RenderOptions): RenderHandle {
  if (!(el instanceof HTMLElement)) {
    throw new TypeError(`${LOG_PREFIX} render needs an HTMLElement`);
  }
  return createRenderer(el, spec, options, ADAPTERS, TABLE_VIEW);
}
