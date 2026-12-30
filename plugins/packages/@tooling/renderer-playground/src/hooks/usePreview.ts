import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { useTheme2 } from '@grafana/ui';
import { type RenderHandle, type RenderState, render } from '@grafana/viz-renderer/standalone';

import type { Snapshot } from '../utils/snapshot.ts';

const warmedVisualizations = new Set<string>();

export function usePreview(doc: string, data: Snapshot) {
  const chart = useRef<HTMLDivElement>(null);
  const handle = useRef<RenderHandle>(null);
  const {
    colors: { mode },
  } = useTheme2();
  const [state, setState] = useState<RenderState>();
  const request = useMemo(() => {
    try {
      const draft = JSON.parse(doc);
      if (draft?.specVersion !== 1 || !draft.panel?.type || 'data' in draft) {
        return { problem: 'Use specVersion 1 and panel.type. Edit query results in Edit or paste data.' };
      }
      return { spec: { ...draft, data, theme: mode } };
    } catch (error) {
      return { problem: error instanceof Error ? error.message : String(error) };
    }
  }, [doc, data, mode]);
  const [result, setResult] = useState<{
    request: typeof request;
    timing?: { ms: number; warmupMs?: number };
    problem?: string;
  }>();
  const current = result?.request === request ? result : undefined;
  useLayoutEffect(
    () => () => {
      handle.current?.destroy();
      handle.current = null;
    },
    []
  );
  useEffect(() => {
    const element = chart.current;
    if (!(element && request.spec)) {
      return;
    }
    const { spec } = request;
    let observer: MutationObserver | undefined;
    try {
      // onState skips consecutive ready states. The renderer writes data-viz-state on every draw.
      const { seriesType, pieType, heatmapLayout, streamChartType } = spec.panel.options ?? {};
      const key = JSON.stringify([spec.panel.type, seriesType, pieType, heatmapLayout, streamChartType]);
      let warmupMs: number | undefined;
      let start: number;
      observer = new MutationObserver(() => {
        const status = element.dataset.vizState;
        if (status === 'rendering') {
          return;
        }
        // First use can include lazy initialization. Time a fresh update after the first successful draw.
        if (status === 'ready' && !warmedVisualizations.has(key) && handle.current) {
          warmupMs = performance.now() - start;
          warmedVisualizations.add(key);
          start = performance.now();
          handle.current.update(spec);
          return;
        }
        observer?.disconnect();
        if (status === 'ready') {
          setResult({ request, timing: { ms: performance.now() - start, warmupMs } });
        }
      });
      observer.observe(element, { attributes: true, attributeFilter: ['data-viz-state'] });
      start = performance.now();
      if (handle.current) {
        handle.current.update(spec);
      } else {
        handle.current = render(element, spec, { onState: setState });
      }
    } catch (e) {
      observer?.disconnect();
      // Only the imperative renderer can report a synchronous failure for this request.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setResult({ request, problem: e instanceof Error ? e.message : String(e) });
    }
    return () => observer?.disconnect();
  }, [request]);
  return {
    chart,
    state,
    timing: current?.timing,
    problem: request.problem ?? current?.problem,
    description: request.spec?.panel.description,
  };
}
