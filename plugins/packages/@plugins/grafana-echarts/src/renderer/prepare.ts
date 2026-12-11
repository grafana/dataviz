// From the input of `render` to what the Renderer shows: an error, the no-data view, or the chart. It never throws
// (`renderer.3`).
import { type GrafanaTheme2, type TimeRange } from '@grafana/data';
import { type Notice, type RenderError } from '@grafana/viz-contract/renderer-api';
import { type Adapter } from './adapter';
import { hasNoRows } from './computeState';
import { LOG_PREFIX } from './log';
import { errorMessage } from './messages';
import { allNotices } from './notices';
import { isObject, parseSpec } from './parseSpec';
import { panelType } from './registry';
import { toTimeRange } from './toPanelData';
import { preparePanel, type SpecPanelProps, themeOf } from './toPanelProps';

export type Prepared = {
  theme: GrafanaTheme2;
  /** `data.range` of the viz spec. None with `invalid-spec` and `unsupported-spec-version` (`renderer.80`). */
  timeRange?: TimeRange;
  timeZone: string;
  /** `panel.title` of the viz spec (`renderer.88`). A viz spec that is not correct has none. */
  title?: string;
} & (
  | { kind: 'error'; error: RenderError }
  | { kind: 'no-data'; notices: Notice[]; noValue?: string }
  | { kind: 'chart'; props: SpecPanelProps; notices: Notice[]; panelName: string; adapter: Adapter }
);

/**
 * `adapters` has one adapter for each panel type. `session` and `redraw` go to the adapter (`PrepareInput`). `view`
 * draws the viz spec in place of the adapter of its panel type, as the Table view does.
 */
export function prepare(
  input: unknown,
  adapters: Record<string, Adapter>,
  session?: object,
  redraw?: () => void,
  view?: Adapter
): Prepared {
  const parsed = parseSpec(input);
  if (!parsed.ok) {
    // `renderer.3`: the error also goes to the console. A spec that is not correct can still name its theme.
    console.error(LOG_PREFIX, parsed.error.message);
    const theme = themeOf(isObject(input) && input.theme === 'light' ? 'light' : 'dark');
    return {
      kind: 'error',
      error: parsed.error,
      theme,
      timeRange: parsed.time && toTimeRange(parsed.time.range),
      timeZone: parsed.time?.timeZone ?? 'browser',
    };
  }
  const { spec } = parsed;
  const base = {
    theme: themeOf(spec.theme),
    timeRange: toTimeRange(spec.data.range),
    timeZone: spec.timeZone,
    title: spec.panel.title,
  };
  // `state.6`: `<panelName>` is the `name` of the panel row.
  const panelName = panelType(spec.panel.type)?.name ?? spec.panel.type;
  try {
    const adapter = view ?? adapters[spec.panel.type];
    const panel = preparePanel(spec, adapter, session, redraw);
    const { props } = panel;
    const notices = allNotices(spec, panel.notices);
    if (hasNoRows(props.data.series)) {
      return { ...base, kind: 'no-data', notices, noValue: props.fieldConfig.defaults.noValue };
    }
    return { ...base, kind: 'chart', props, notices, panelName, adapter };
  } catch (error) {
    // `state.6`: the raw message goes to the console only.
    console.error(LOG_PREFIX, error);
    return {
      ...base,
      kind: 'error',
      error: { code: 'render-error', message: errorMessage('render-error', { panelName }) },
    };
  }
}
