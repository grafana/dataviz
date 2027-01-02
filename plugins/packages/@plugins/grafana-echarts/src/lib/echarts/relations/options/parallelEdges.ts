import { type GraphSeriesOption } from 'echarts';
import { type RelationsLinkItem } from 'lib/echarts/relations/tooltip/types';

const MAX_STEP = 0.3;
const MAX_SPREAD = 1.2;
const names = new Intl.Collator('en', { numeric: true });
const directionKey = (source: string, target: string) => `${source}\u0000${target}`;

export function separateParallelEdges(
  links: RelationsLinkItem[],
  layout: GraphSeriesOption['layout'],
  curveness = 0
): RelationsLinkItem[] {
  const isCircular = layout === 'circular';
  const base = isCircular ? 0 : curveness;
  const directions = new Map<string, RelationsLinkItem[]>();
  for (const link of links) {
    if (link.source !== link.target && link.lineStyle?.curveness === undefined) {
      const key = directionKey(link.source, link.target);
      directions.set(key, [...(directions.get(key) ?? []), link]);
    }
  }
  directions.forEach((edges) => edges.sort((a, b) => names.compare(a.markId ?? '', b.markId ?? '')));

  return links.map((link) => {
    const edges = directions.get(directionKey(link.source, link.target)) ?? [];
    const opposite = directions.get(directionKey(link.target, link.source))?.length ?? 0;
    const index = edges.indexOf(link);
    const others = edges.length + opposite - 1;
    if (index === -1 || others === 0) {
      return link;
    }
    const step = Math.min(MAX_STEP, MAX_SPREAD / others);
    const shift = opposite > 0 ? Math.max(0, base - step / 2) : base;
    const curve = shift + (index + (opposite - edges.length + 1) / 2) * step;
    return isCircular
      ? { ...link, sideCurveness: curve }
      : { ...link, lineStyle: { ...link.lineStyle, curveness: curve } };
  });
}
