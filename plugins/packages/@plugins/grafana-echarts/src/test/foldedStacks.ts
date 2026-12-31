// Converts the profiles of `pnpm run e2e:profile` (tests-profile/charts.spec.ts) to the text that Pyroscope reads.
import type { SourceMap, SourceMapping } from 'node:module';
import type { CDPSession } from '@playwright/test';

const stopProfiler = async (cdp: CDPSession) => (await cdp.send('Profiler.stop')).profile;
/** https://chromedevtools.github.io/devtools-protocol/tot/Profiler/#type-Profile */
type CpuProfile = Awaited<ReturnType<typeof stopProfiler>>;
type CallFrame = CpuProfile['nodes'][number]['callFrame'];
type LoadMap = (url: string) => Promise<SourceMap | undefined>;

/** The result of `findEntry`: empty if there is no entry. The types of Node do not have the `name`. */
type MapEntry = Partial<SourceMapping> & { name?: string };

/**
 * `render echarts/lib/chart/line/LineView.js:480`: the original name and position if the script has a source map.
 * A compiler helper such as `_object_spread` has no entry in the source map, so it gets the file and line of the code
 * before it.
 */
async function frameName({ functionName, url, lineNumber, columnNumber }: CallFrame, loadMap: LoadMap) {
  const original: MapEntry = (url && (await loadMap(url))?.findEntry(lineNumber, columnNumber)) || {};
  const name = original.name || functionName || '(anonymous)';
  const source = original.originalSource ?? url;
  if (!source) {
    return name;
  }
  // The package path without the pnpm store and the webpack prefix.
  const file = source
    .replace(/\?.*$/, '')
    .replace(/^.*\/node_modules\//, '')
    .replace(/^(webpack:\/\/[^/]*\/|https?:\/\/[^/]*\/)(\.\/)?/, '');
  // React calls itself for each component level. One frame for all of them keeps the chart code near the top.
  return file.startsWith('react-dom/') ? 'react-dom' : `${name} ${file}:${(original.originalLine ?? lineNumber) + 1}`;
}

/** The shape of https://chromedevtools.github.io/devtools-protocol/tot/HeapProfiler/#type-SamplingHeapProfileNode */
interface StackNode {
  callFrame: CallFrame;
  selfSize: number;
  children: StackNode[];
}

/** The CPU profile as a tree, with the self time in microseconds and without the idle time. */
export function cpuStacks({ nodes, samples = [], timeDeltas = [] }: CpuProfile): StackNode {
  const selfTime = new Map<number, number>();
  // A delta is the time before its sample, so the time of a sample is the next delta.
  samples.forEach((id, index) => selfTime.set(id, (selfTime.get(id) ?? 0) + Math.max(0, timeDeltas[index + 1] ?? 0)));

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const toStack = (id: number): StackNode => {
    const { callFrame, children = [] } = byId.get(id)!;
    return {
      callFrame,
      selfSize: selfTime.get(id) ?? 0,
      children: children.filter((child) => byId.get(child)!.callFrame.functionName !== '(idle)').map(toStack),
    };
  };
  return toStack(nodes[0].id);
}

/**
 * One `frame;frame;frame <self size>` line for each stack.
 * https://github.com/brendangregg/FlameGraph#2-fold-stacks
 */
export async function foldedStacks(root: StackNode, loadMap: LoadMap) {
  const lines: string[] = [];
  const visit = async ({ callFrame, selfSize, children }: StackNode, parents: string[]): Promise<void> => {
    let stack = parents;
    if (callFrame.functionName !== '(root)') {
      // `;` separates the frames.
      const name = (await frameName(callFrame, loadMap)).replace(/[;\n]/g, ' ');
      stack = name === 'react-dom' && parents.at(-1) === name ? parents : [...parents, name];
    }
    if (selfSize > 0 && stack.length > 0) {
      lines.push(`${stack.join(';')} ${selfSize}`);
    }
    for (const child of children) {
      await visit(child, stack);
    }
  };
  await visit(root, []);
  return lines.join('\n');
}
