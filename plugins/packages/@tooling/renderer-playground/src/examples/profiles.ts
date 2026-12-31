import type { Example } from './catalog.ts';
import { labels, numbers } from './columns.ts';

// The files that tests-profile/charts.spec.ts of grafana-echarts writes. build.ts lists them. The node tests have no list.
declare const PROFILES: string[];

export interface Recording {
  commit: string;
  date: string;
  level: number[];
  label: string[];
  value: number[];
  self: number[];
}

const pluginFrame = /^(.+) ((?:lib|modules|editor)\/\S+):(\d+)$/;
// The compiler adds these functions. The source does not have them, so their label has the file and line of other code.
const compilerHelper =
  /_(?:object_spread(?:_props)?|object_without_properties|define_property|set_prototype_of|wrap_reg_exp)$/;

/**
 * The CPU time of each function of the plugin, without its callees, and its source at the recorded commit. A compiler
 * helper has no source.
 */
export function pluginFunctions({ commit, level, label, self }: Recording) {
  const source = `https://github.com/grafana/dataviz/blob/${commit}/plugins/packages/@plugins/grafana-echarts/src/`;
  const functions = new Map<string, { name: string; time: number; href?: string }>();
  // The helper at each level of the current stack.
  const helpers: Array<string | undefined> = [];
  for (const [row, text] of label.entries()) {
    const [, name, file, line] = pluginFrame.exec(text) ?? [];
    let helper = name && compilerHelper.test(name) ? name : undefined;
    if (name === '(anonymous)') {
      // A callback in a helper.
      helper = helpers[level[row] - 1];
    }
    helpers[level[row]] = helper;
    if (name) {
      const key = helper ?? text;
      const item = functions.get(key) ?? { name: key, time: 0, href: helper ? undefined : `${source}${file}#L${line}` };
      item.time += self[row];
      functions.set(key, item);
    }
  }
  return [...functions.values()].sort((a, b) => b.time - a.time);
}

export const profiles = (typeof PROFILES === 'undefined' ? [] : PROFILES).map((file) => {
  const example: Example = {
    group: 'Chart profiles',
    label: file.replace('.json', ''),
    description: 'CPU time of 10 refreshes in Grafana',
    kind: 'flamegraph',
    options: { legend: { showLegend: false } },
    async load() {
      if (!example.recording) {
        const response = await fetch(`./profiles/${file}`);
        if (!response.ok) {
          throw new Error(`${file}: ${response.status}`);
        }
        example.recording = await response.json();
      }
    },
    columns() {
      const { level, label, value, self } = example.recording!;
      const time = { unit: 'µs' };
      return [
        numbers('level', level),
        labels('label', label),
        { ...numbers('value', value), config: time },
        { ...numbers('self', self), config: time },
      ];
    },
  };
  return example;
});
