import { usePanelContext } from '@grafana/ui';
import { type ChartNotice } from 'lib/echarts/charts/types';
import { useEffect, useRef } from 'react';

/** The part of Grafana's `PanelNotice` that the chart sends. The API is `@alpha`. */
export interface PanelNotice {
  id: string;
  severity: 'error' | 'warning' | 'info';
  text: string;
}

/** The part of Grafana's `PanelNoticeSource` that the chart uses. */
export interface PanelNoticeSource {
  set(items: readonly PanelNotice[]): void;
  dispose(): void;
}

/** The part of Grafana's `PanelNotices` that the chart uses. */
export interface PanelNotices {
  createSource(): PanelNoticeSource;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isPanelNotices(value: unknown): value is PanelNotices {
  return isObject(value) && 'createSource' in value && typeof value.createSource === 'function';
}

/** Convert chart notices to panel notices with stable ids. Identical notices get different ids. */
export function toPanelNotices(notices: readonly ChartNotice[]): PanelNotice[] {
  const occurrences = new Map<string, number>();
  return notices.map((notice) => {
    const key = `${notice.severity}:${notice.text}`;
    const occurrence = occurrences.get(key) ?? 0;
    occurrences.set(key, occurrence + 1);
    return {
      id: `echarts:${key}:${occurrence}`,
      severity: notice.severity,
      text: notice.text,
    };
  });
}

/**
 * Send the chart notices to the Grafana panel header when the host has the
 * `PanelContext.notices` API. Returns that API, or `undefined` when the host has no
 * API and `ChartNotices` is the fallback.
 *
 * The installed `@grafana/ui` 13.3 has no types for this API, so the local types above
 * describe the part of it that the chart uses. The API is `@alpha`, so this hook checks
 * that `createSource` is a function before it calls it.
 * https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/panel/PanelNotices.ts
 */
export function usePanelNotices(notices: readonly ChartNotice[]): PanelNotices | undefined {
  const context: unknown = usePanelContext();
  const rawNotices = isObject(context) ? context.notices : undefined;
  const hostNotices = isPanelNotices(rawNotices) ? rawNotices : undefined;
  const sourceRef = useRef<PanelNoticeSource | undefined>(undefined);

  useEffect(() => {
    if (hostNotices === undefined) {
      return undefined;
    }
    const source = hostNotices.createSource();
    sourceRef.current = source;
    return () => {
      sourceRef.current = undefined;
      source.dispose();
    };
  }, [hostNotices]);

  useEffect(() => {
    sourceRef.current?.set(toPanelNotices(notices));
  }, [hostNotices, notices]);

  return hostNotices;
}
