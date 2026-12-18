import type { RenderHandle as ContractHandle, RenderOptions } from './renderer.js';

export * from './renderer.js';

/** Experimental input. The spec format will change in a future version. */
export interface RendererInput {
  apiVersion: 'visualization.grafana.app/v0alpha1';
  kind: 'Visualization';
  metadata?: Record<string, unknown>;
  spec: unknown;
}

export interface RenderHandle extends Omit<ContractHandle, 'update'> {
  update(input: RendererInput): void;
}

export declare function render(element: HTMLElement, input: RendererInput, options?: RenderOptions): RenderHandle;
